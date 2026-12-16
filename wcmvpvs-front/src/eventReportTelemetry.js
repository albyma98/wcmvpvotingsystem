import { FAN_ANALYTICS_EVENTS, FAN_ANALYTICS_SCHEMA_VERSION, sanitizeFanAnalyticsMetadata } from './fanAnalytics.js';
import { matchdayAttribution } from './matchdayAttribution.js';

// Dedicated measurement for /:slug/new, queued for the internal report endpoint.
const SESSION_KEY = 'arenaboostx:report-session:v1';
const MAX_QUEUE = 120;
const BATCH_SIZE = 20;
const HEARTBEAT_MS = 15000;
const IDLE_MS = 60000;
const RETRY_MS = 3000;
const MAX_RETRY_MS = 30000;
// After ten failures in a row the server is checked every five minutes.
const LONG_RETRY_MS = 5 * 60000;
const MAX_RETRY_AFTER_MS = 10 * 60000;
const MAX_ATTEMPTS = 30;
const MAX_CLOCK_CORRECTIONS = 2;
const CLOCK_TOLERANCE_MS = 60000;
const MAX_SLEEP_MS = 30 * 24 * 3600000;
const LOSS_REASONS = ['rejected', 'clock', 'overflow', 'expired'];

function randomId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

export function reportSource(search = '') {
  const source = new URLSearchParams(search).get('source');
  return source === 'arena' || source === 'remote' ? source : 'unknown';
}

// Statuses without a response (offline, timeout, navigation) are always temporary.
function isTemporary(status) {
  return !status || status < 400 || status >= 500 || [408, 425, 429].includes(status);
}

function retryAfterMs(response, now) {
  const value = response?.headers?.get?.('retry-after') ?? response?.headers?.['retry-after'];
  if (!value) return 0;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - now;
  return delay > 0 ? Math.min(MAX_RETRY_AFTER_MS, delay) : 0;
}

function shiftClock(event, offset) {
  const shift = value => new Date(Date.parse(value) + offset).toISOString();
  const metadata = { ...event.metadata, clock_corrected: true };
  for (const key of ['started_at', 'ended_at']) if (metadata[key]) metadata[key] = shift(metadata[key]);
  return { ...event, occurred_at: shift(event.occurred_at), metadata };
}

function withLosses(event, losses = {}) {
  const metadata = { ...event.metadata };
  for (const key of LOSS_REASONS) if (losses[key]) metadata[`dropped_${key}`] = losses[key];
  return { ...event, metadata };
}

export function createReportSignalSender({ apiClient, resolveApiUrl, fetch: fetchRequest = globalThis.fetch?.bind(globalThis) }) {
  return (eventId, events, headers, { keepalive = false } = {}) => {
    const path = `/events/${eventId}/report-signals`;
    if (keepalive && typeof fetchRequest === 'function') {
      // sendBeacon cannot carry the captured device, fan session and tenant headers.
      return fetchRequest(resolveApiUrl(path), {
        method: 'POST', credentials: 'include', keepalive: true,
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ events }),
      }).then(async (response) => {
        if (response.ok) return;
        const data = await response.json?.().catch(() => undefined);
        throw Object.assign(new Error(`Report delivery failed (${response.status})`), { response: { status: response.status, headers: response.headers, data } });
      });
    }
    return apiClient.post(path, { events }, { headers: { ...headers }, timeout: 10000 });
  };
}

export function createEventReportTelemetry({ eventId, send, identity = () => ({}), context = () => ({}), mirror = () => {}, canPersistVisits = () => false, window: win = globalThis.window, document: doc = globalThis.document, now = Date.now, id = randomId, random = Math.random } = {}) {
  if (!Number.isInteger(eventId) || eventId <= 0 || typeof send !== 'function') {
    return { record() {}, start() {}, observeSponsor() {}, observeVisibility() {}, resetMirrorClock() {}, setMirrorConsent() {}, stop() {}, flush: async () => {} };
  }
  function currentContext() { try { return context() || {}; } catch { return {}; } }
  const organization = String(currentContext().organization_slug || '');
  const sessionKey = `${SESSION_KEY}:${organization}:${eventId}`;
  const entry = matchdayAttribution(win?.location?.href, doc?.referrer);
  const lossesKey = `arenaboostx:report-losses:v1:${organization}:${eventId}`;
  const visitsKey = `arenaboostx:report-visits:v1:${organization}:${eventId}`;
  let sessionId = id();
  try {
    const previous = JSON.parse(win?.sessionStorage?.getItem(sessionKey) || 'null');
    if (previous?.id && now() - previous.last < 30 * 60000 && now() >= previous.last) sessionId = previous.id;
    win?.sessionStorage?.setItem(sessionKey, JSON.stringify({ id: sessionId, last: now() }));
  } catch { /* storage is optional */ }
  let queue = [];
  let timer;
  let heartbeat;
  let pending;
  let inFlight = [];
  const keepaliveInFlight = new Set();
  let started = false;
  let stopped = false;
  let failures = 0;
  let coolingDown = false;
  let retryAfter = 0;
  let clockOffset = 0;
  let lastClock = now();
  let lastMonotonic = win?.performance?.now?.();
  const clockJumps = [];
  let groups = 0;
  let sequence = 0;
  let losses = {};
  let lastActivity = now();
  let lastTick = now();
  let wasVisible = doc?.visibilityState !== 'hidden';
  let visitStartedAt = now();
  let activeSeconds = 0;
  let visibleMs = 0;
  let visibleStartedAt = wasVisible ? now() : null;
  let leaveRecorded = false;
  let visitCount = 0;
  let persistentVisitRecorded = false;
  let externalVisitRecorded = false;
  let mirrorEnabled = true;
  let mirrorStartedAt = now();
  let mirrorActiveSeconds = 0;
  let mirrorVisibleMs = 0;
  let mirrorVisibleStartedAt = wasVisible ? now() : null;
  const sponsorObservers = new Map();
  const sponsorStorageKey = `arenaboostx:report-views:${organization}:${eventId}:${sessionId}`;
  let measuredSponsors = new Set();
  try { measuredSponsors = new Set(JSON.parse(win?.sessionStorage?.getItem(sponsorStorageKey) || '[]').slice(0, 100)); } catch { /* optional */ }

  function schedule() {
    if (stopped && failures >= 5) {
      for (const entry of queue) if (!keepaliveInFlight.has(entry.event.id)) lose(entry, 'expired');
      queue = queue.filter(entry => !entry.done);
      return;
    }
    if (!queue.length || timer || !win) return;
    const backoff = failures ? Math.min(failures > 10 ? LONG_RETRY_MS : MAX_RETRY_MS, RETRY_MS * 2 ** failures) * (1 + random() * .2) : RETRY_MS;
    timer = win.setTimeout(() => { timer = undefined; void flush(); }, Math.max(retryAfter, backoff));
  }

  // New observations and visibility changes must not shorten a wait in progress.
  function deliver() {
    if (coolingDown) schedule(); else void flush();
  }

  function readLosses() {
    try { losses = JSON.parse(win?.sessionStorage?.getItem(lossesKey) || 'null') || losses; } catch { /* memory only */ }
    return losses;
  }
  function saveLosses(value) {
    losses = value;
    try { win?.sessionStorage?.setItem(lossesKey, JSON.stringify(value)); } catch { /* memory only */ }
  }
  // Only counters survive the page: event contents and credentials are never stored.
  function lose(entry, reason) {
    if (entry.done) return;
    entry.done = true;
    const total = { ...readLosses() };
    for (const key of LOSS_REASONS) {
      const count = (total[key] || 0) + (entry.losses?.[key] || 0) + (key === reason ? 1 : 0);
      if (count) total[key] = count;
    }
    saveLosses(total);
  }
  // Counters travel on an event that was never sent, so a retry cannot lose or repeat them.
  function attachLosses(batch) {
    const carrier = batch.find(entry => !entry.sent);
    const pendingLosses = readLosses();
    if (carrier && LOSS_REASONS.some(key => pendingLosses[key])) {
      carrier.event = withLosses(carrier.event, pendingLosses);
      carrier.losses = pendingLosses;
      saveLosses({});
    }
    for (const entry of batch) entry.sent = true;
  }

  // A forward jump is also what a sleeping device looks like. It is a clock change only
  // when it explains the measured error, or when no sleep could last that long.
  function isClockChange(jump, offset) {
    return jump < 0 || jump > MAX_SLEEP_MS || Math.abs(offset + jump) < CLOCK_TOLERANCE_MS;
  }
  const significant = offset => Math.abs(offset) >= CLOCK_TOLERANCE_MS ? offset : 0;
  function observeClock() {
    const time = now();
    const monotonic = win?.performance?.now?.();
    const jump = Number.isFinite(monotonic - lastMonotonic) ? time - lastClock - (monotonic - lastMonotonic) : Math.min(0, time - lastClock);
    lastClock = time;
    lastMonotonic = monotonic;
    if (jump > -1000 && jump < CLOCK_TOLERANCE_MS) return;
    clockJumps.push(jump);
    if (clockOffset && isClockChange(jump, -clockOffset)) clockOffset = significant(clockOffset - jump);
  }
  // The server measures the current clock: add the changes made after the observation.
  function offsetFor(entry, offset) {
    return significant(clockJumps.slice(entry.epoch).filter(jump => isClockChange(jump, offset)).reduce((sum, jump) => sum + jump, offset));
  }
  function applyClock(entry, offset) {
    entry.offset = offset;
    entry.event = withLosses(offset ? shiftClock(entry.original, offset) : entry.original, entry.losses);
  }

  // A definitive refusal removes only the invalid events. The others keep their IDs.
  function refuse(batch, offsets, response) {
    if (![400, 413, 422].includes(response.status)) {
      for (const entry of batch) lose(entry, 'rejected');
      return;
    }
    const rejected = response.data?.rejected;
    const explained = Array.isArray(rejected) && rejected.length > 0 && rejected.every(item => Number.isInteger(item?.index) && item.index >= 0 && item.index < batch.length);
    if (explained) {
      const serverTime = Date.parse(response.data.server_time);
      observeClock();
      const measured = Number.isFinite(serverTime) ? serverTime - now() : 0;
      // Network latency changes every measure: one shared offset keeps the intervals exact.
      const offset = Math.abs(measured - clockOffset) < CLOCK_TOLERANCE_MS ? clockOffset : significant(measured);
      let corrected = false;
      for (const { index, reason } of rejected) {
        const entry = batch[index];
        if (entry.done || (entry.offset || 0) !== offsets[index]) continue;
        const wanted = offsetFor(entry, offset);
        const correctable = reason === 'clock' && Math.abs(wanted - offsets[index]) >= CLOCK_TOLERANCE_MS && (entry.corrections || 0) < MAX_CLOCK_CORRECTIONS;
        if (!correctable) { lose(entry, reason === 'clock' ? 'clock' : 'rejected'); continue; }
        corrected = true;
        entry.corrections = (entry.corrections || 0) + 1;
        applyClock(entry, wanted);
      }
      if (!corrected) return;
      clockOffset = offset;
      // Events still inside the accepted window have the same error: move them together.
      for (const entry of [...batch, ...inFlight, ...queue]) {
        const wanted = entry.done || entry.offset ? 0 : offsetFor(entry, offset);
        if (wanted) applyClock(entry, wanted);
      }
      return;
    }
    // Older servers do not say which event is invalid: halve the batch until it is isolated.
    if (batch.length === 1) { lose(batch[0], 'rejected'); return; }
    const middle = Math.ceil(batch.length / 2);
    const first = ++groups;
    const second = ++groups;
    batch.forEach((entry, index) => { entry.group = index < middle ? first : second; });
  }

  function takeBatch(source, newest = false) {
    const edge = newest ? source.at(-1) : source[0];
    const key = JSON.stringify(edge.credentials);
    const matches = entry => entry.group === edge.group && JSON.stringify(entry.credentials) === key;
    let size = 1;
    while (size < Math.min(BATCH_SIZE, source.length) && matches(newest ? source.at(-1 - size) : source[size])) size += 1;
    const batch = source.splice(newest ? -size : 0, size);
    attachLosses(batch);
    return { batch, events: batch.map(entry => entry.event), offsets: batch.map(entry => entry.offset || 0) };
  }

  function record(name, metadata = {}) {
    if (stopped || !FAN_ANALYTICS_EVENTS.has(name)) return;
    const snapshot = currentContext();
    const event = { id: id(), name, session_id: sessionId, occurred_at: new Date(now()).toISOString(), metadata: sanitizeFanAnalyticsMetadata({ ...snapshot, ...metadata, schema_version: FAN_ANALYTICS_SCHEMA_VERSION }) };
    // Only the external copy uses the current consent window. Internal report timing stays intact.
    const mirroredEvent = mirrorEvent(event);
    if (mirroredEvent) {
      // The external mirror must not receive credentials and must never run during retries.
      try { mirror(mirroredEvent, snapshot); } catch { /* Analytics must never interrupt the fan flow. */ }
    }
    if (name === 'page_view') {
      event.metadata.entry_channel = entry.channel;
      event.metadata.entry_qr = entry.qr;
      if (entry.arrival) event.qr_arrival = entry.arrival;
    }
    // Capture credentials at observation time: login cannot reattribute a queued guest batch.
    let credentials = {};
    try { credentials = { ...identity() }; } catch { return event; }
    observeClock();
    const queued = { event, original: event, credentials, epoch: clockJumps.length, sequence: ++sequence };
    if (clockOffset) applyClock(queued, clockOffset);
    queue.push(queued);
    if (queue.length > MAX_QUEUE) for (const dropped of queue.splice(0, queue.length - MAX_QUEUE)) lose(dropped, 'overflow');
    try { win?.sessionStorage?.setItem(sessionKey, JSON.stringify({ id: sessionId, last: now() })); } catch { /* optional */ }
    if (queue.length >= BATCH_SIZE) deliver(); else schedule();
    return event;
  }

  function mirrorOnly(name, metadata = {}) {
    const snapshot = currentContext();
    const event = { id: id(), name, session_id: sessionId, occurred_at: new Date(now()).toISOString(), metadata: sanitizeFanAnalyticsMetadata({ ...snapshot, ...metadata, schema_version: FAN_ANALYTICS_SCHEMA_VERSION }) };
    const external = mirrorEvent(event);
    if (external) { try { mirror(external, snapshot); } catch { /* optional analytics */ } }
  }

  // A new consent window is an external baseline, not a second internal page view.
  function setMirrorConsent(enabled, metadata = {}) {
    resetMirrorClock(enabled);
    if (!mirrorEnabled || !started || stopped || externalVisitRecorded) return;
    let persist = false;
    try { persist = canPersistVisits(); } catch { /* optional storage */ }
    if (persist && !persistentVisitRecorded) {
      let storage;
      try { storage = win?.localStorage; } catch { /* optional persistence */ }
      visitCount = nextVisitCount(storage);
      persistentVisitRecorded = true;
    }
    mirrorOnly('visit_started', { visit_count: visitCount, phase: 'active' });
    if (visitCount > 1) mirrorOnly('visit_returned', { visit_count: visitCount });
    mirrorOnly('page_view', metadata);
    externalVisitRecorded = true;
  }

  function resetMirrorClock(enabled = true) {
    mirrorEnabled = enabled === true;
    mirrorStartedAt = now();
    mirrorActiveSeconds = 0;
    mirrorVisibleMs = 0;
    mirrorVisibleStartedAt = mirrorEnabled && doc?.visibilityState !== 'hidden' ? now() : null;
  }
  function mirrorEvent(event) {
    if (!mirrorEnabled) return null;
    const metadata = { ...event.metadata };
    delete metadata.feedback_response_id;
    const elapsed = Math.max(0, now() - mirrorStartedAt);
    if (event.name === 'active_time') {
      const end = Date.parse(metadata.ended_at);
      const start = Math.max(Date.parse(metadata.started_at), mirrorStartedAt);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
      metadata.seconds = Math.min(15, (end - start) / 1000);
      metadata.started_at = new Date(end - metadata.seconds * 1000).toISOString();
      mirrorActiveSeconds += metadata.seconds;
    }
    for (const key of ['duration_ms', 'elapsed_ms', 'latency_ms', 'time_to_first_action_ms']) {
      if (typeof metadata[key] === 'number') metadata[key] = Math.min(metadata[key], elapsed);
    }
    if (typeof metadata.active_seconds === 'number') metadata.active_seconds = mirrorActiveSeconds;
    if (typeof metadata.visible_seconds === 'number') {
      metadata.visible_seconds = (mirrorVisibleMs + (mirrorVisibleStartedAt === null ? 0 : Math.max(0, now() - mirrorVisibleStartedAt))) / 1000;
    }
    return { ...event, metadata };
  }

  async function flush({ keepalive = false } = {}) {
    if (keepalive) {
      // Also resend a normal request already in flight: navigation may cancel it.
      // Both paths use the same IDs, so the server safely accepts either response.
      const snapshot = [...inFlight, ...queue].filter(({ event }) => !keepaliveInFlight.has(event.id));
      const requests = [];
      while (snapshot.length) {
        const { batch, events, offsets } = takeBatch(snapshot);
        const ids = new Set(events.map(event => event.id));
        for (const eventId of ids) keepaliveInFlight.add(eventId);
        requests.push(Promise.resolve().then(() => send(eventId, events, batch[0].credentials, { keepalive: true })).then(() => {
          for (const entry of batch) entry.done = true;
        }).catch((error) => {
          // After a temporary failure, observations stay queued for the normal Axios retry path.
          if (!isTemporary(error?.response?.status)) { refuse(batch, offsets, error.response); return; }
          const wait = retryAfterMs(error?.response, now() + clockOffset);
          if (!wait) return;
          retryAfter = Math.max(retryAfter, wait);
          coolingDown = true;
          if (timer) { win.clearTimeout(timer); timer = undefined; }
        }).finally(() => {
          queue = queue.filter(entry => !entry.done);
          for (const eventId of ids) keepaliveInFlight.delete(eventId);
          schedule();
        }));
      }
      return Promise.all(requests);
    }
    if (pending) return pending;
    if (timer) { win.clearTimeout(timer); timer = undefined; }
    coolingDown = false;
    retryAfter = 0;
    if (!queue.length) return;
    // After an outage, old events can look valid even with a wrong clock. The newest ones
    // reveal the error before any part of the queue is stored.
    const aged = Math.abs(now() - Date.parse(queue[0].original.occurred_at)) > CLOCK_TOLERANCE_MS;
    const { batch, events, offsets } = takeBatch(queue, aged && !clockOffset);
    inFlight = batch;
    pending = Promise.resolve().then(() => send(eventId, events, batch[0].credentials)).then(() => {
      failures = 0;
      for (const entry of batch) entry.done = true;
    }).catch((error) => {
      const response = error?.response;
      coolingDown = true;
      // A timer created while the request was pending would cut the wait short.
      if (timer) { win.clearTimeout(timer); timer = undefined; }
      if (isTemporary(response?.status)) {
        failures += 1;
        retryAfter = Math.max(retryAfter, retryAfterMs(response, now() + clockOffset));
        // Time spent offline does not use up the attempts.
        if (response || win?.navigator?.onLine !== false) {
          for (const entry of batch) {
            entry.attempts = (entry.attempts || 0) + 1;
            if (entry.attempts >= MAX_ATTEMPTS) lose(entry, 'expired');
          }
        }
      } else {
        failures = 0;
        refuse(batch, offsets, response);
      }
      queue = [...batch, ...queue].filter(entry => !entry.done).sort((a, b) => a.sequence - b.sequence);
      for (const entry of queue.splice(MAX_QUEUE)) lose(entry, 'overflow');
    }).finally(() => { pending = undefined; inFlight = []; schedule(); });
    return pending;
  }

  function online() {
    if (pending || retryAfter) return;
    if (timer) { win.clearTimeout(timer); timer = undefined; }
    failures = 0;
    coolingDown = false;
    schedule();
  }

  function tick() {
    observeClock();
    const time = now();
    const visible = doc?.visibilityState !== 'hidden';
    const end = Math.min(time, lastActivity + IDLE_MS);
    const seconds = Math.min(15, Math.max(0, end - lastTick) / 1000);
    if (wasVisible && seconds > 0) {
      activeSeconds += seconds;
      record('active_time', { seconds, started_at: new Date(end - seconds * 1000).toISOString(), ended_at: new Date(end).toISOString() });
    }
    lastTick = time;
    wasVisible = visible;
  }
  function activity() {
    if (now() - lastActivity >= IDLE_MS) tick();
    lastActivity = now();
  }
  function visibility() {
    const previouslyVisible = wasVisible;
    tick();
    updateVisibleClock();
    if (previouslyVisible !== wasVisible) record(wasVisible ? 'page_visible' : 'page_hidden', visitMetadata());
    for (const observer of sponsorObservers.values()) observer.visibility();
    if (doc?.visibilityState === 'hidden') deliver();
  }
  function start(metadata = {}) {
    if (started || stopped) return;
    started = true;
    lastTick = now(); lastActivity = now(); wasVisible = doc?.visibilityState !== 'hidden';
    visitStartedAt = now(); visibleStartedAt = wasVisible ? now() : null;
    resetMirrorClock(mirrorEnabled);
    recordVisit();
    record('page_view', metadata);
    if (entry.arrival) {
      try {
        const url = new URL(win.location.href);
        if (url.searchParams.get('abx_qr') === entry.arrival) {
          url.searchParams.delete('abx_qr');
          win.history.replaceState(win.history.state, '', url);
        }
      } catch { /* attribution remains valid if history is unavailable */ }
    }
    for (const name of ['pointerdown', 'keydown', 'touchstart', 'scroll']) win?.addEventListener(name, activity, { passive: true, capture: name === 'scroll' });
    doc?.addEventListener('visibilitychange', visibility);
    win?.addEventListener('online', online);
    win?.addEventListener('pagehide', onPageHide);
    win?.addEventListener('pageshow', onPageShow);
    heartbeat = win?.setInterval(tick, HEARTBEAT_MS);
  }
  function updateVisibleClock() {
    if (visibleStartedAt !== null) visibleMs += Math.max(0, now() - visibleStartedAt);
    visibleStartedAt = doc?.visibilityState !== 'hidden' ? now() : null;
    if (mirrorVisibleStartedAt !== null) mirrorVisibleMs += Math.max(0, now() - mirrorVisibleStartedAt);
    mirrorVisibleStartedAt = mirrorEnabled && doc?.visibilityState !== 'hidden' ? now() : null;
  }
  function visitMetadata() {
    return { duration_ms: Math.max(0, now() - visitStartedAt), active_seconds: activeSeconds, visible_seconds: visibleMs / 1000 };
  }
  function nextVisitCount(storage) {
    let count = 0;
    try {
      const previous = storage?.getItem(visitsKey);
      if (previous != null) count = Math.max(0, Math.min(1e9 - 1, Number(previous) || 0));
    } catch { /* optional */ }
    count += 1;
    try { storage?.setItem(visitsKey, String(count)); } catch { /* optional */ }
    return count;
  }
  function recordVisit() {
    let storage;
    try { storage = win?.sessionStorage; } catch { /* optional storage */ }
    persistentVisitRecorded = false;
    try { if (canPersistVisits()) { storage = win?.localStorage; persistentVisitRecorded = true; } } catch { /* same-tab fallback */ }
    visitCount = nextVisitCount(storage);
    externalVisitRecorded = persistentVisitRecorded;
    record('visit_started', { visit_count: visitCount });
    if (visitCount > 1) record('visit_returned', { visit_count: visitCount });
  }
  function recordLeave() {
    if (leaveRecorded || !started) return;
    leaveRecorded = true;
    record('page_leave', visitMetadata());
  }
  function onPageHide() {
    tick(); updateVisibleClock(); recordLeave();
    visibleStartedAt = null;
    mirrorVisibleStartedAt = null;
    wasVisible = false;
    void flush({ keepalive: true });
  }
  function onPageShow(event) {
    if (!event?.persisted || stopped) return;
    leaveRecorded = false;
    visitStartedAt = now(); visibleMs = 0; activeSeconds = 0;
    lastTick = now(); lastActivity = now(); wasVisible = doc?.visibilityState !== 'hidden';
    visibleStartedAt = wasVisible ? now() : null;
    resetMirrorClock(mirrorEnabled);
    recordVisit();
  }

  function observeSponsor(element, metadata, signalName = 'sponsor_view') {
    if (!metadata?.sponsor_id) return;
    return observeVisibility(element, signalName, metadata, { onceKey: `${signalName}:${metadata.sponsor_id}:${metadata.placement || 'home'}` });
  }
  function observeVisibility(element, signalName, metadata = {}, { onceKey } = {}) {
    if (!element || stopped || !FAN_ANALYTICS_EVENTS.has(signalName) || !win?.IntersectionObserver) return;
    const key = onceKey || `${signalName}:${metadata.cta || metadata.section || metadata.placement || 'home'}`;
    if (sponsorObservers.has(element)) return;
    let visible = false;
    let dwellTimer;
    function cancel() { if (dwellTimer) win.clearTimeout(dwellTimer); dwellTimer = undefined; }
    function check() {
      if (!visible || doc?.visibilityState === 'hidden' || element.closest?.('[inert], [aria-hidden="true"]') || measuredSponsors.has(key)) { cancel(); return; }
      if (dwellTimer) return;
      dwellTimer = win.setTimeout(() => {
        dwellTimer = undefined;
        if (!visible || doc?.visibilityState === 'hidden' || element.closest?.('[inert], [aria-hidden="true"]') || stopped || measuredSponsors.has(key)) return;
        measuredSponsors.add(key);
        try { win.sessionStorage?.setItem(sponsorStorageKey, JSON.stringify([...measuredSponsors].slice(-100))); } catch { /* optional */ }
        record(signalName, metadata);
        observer.disconnect();
      }, 1000);
    }
    const observer = new win.IntersectionObserver((entries) => {
      for (const entry of entries) if (entry.target === element) { visible = entry.isIntersecting && entry.intersectionRatio >= .5; check(); }
    }, { threshold: [0, .5, 1] });
    observer.observe(element);
    sponsorObservers.set(element, { visibility: check, stop() { cancel(); observer.disconnect(); } });
  }
  function stop() {
    if (stopped) return;
    if (started) { tick(); updateVisibleClock(); recordLeave(); }
    stopped = true;
    for (const name of ['pointerdown', 'keydown', 'touchstart', 'scroll']) win?.removeEventListener(name, activity, name === 'scroll');
    doc?.removeEventListener('visibilitychange', visibility);
    win?.removeEventListener('online', online);
    win?.removeEventListener('pagehide', onPageHide);
    win?.removeEventListener('pageshow', onPageShow);
    if (heartbeat) win.clearInterval(heartbeat);
    for (const observer of sponsorObservers.values()) observer.stop();
    sponsorObservers.clear();
    void flush({ keepalive: true });
  }
  return { record, start, observeSponsor, observeVisibility, resetMirrorClock, setMirrorConsent, stop, flush, session_id: sessionId };
}
