import test from 'node:test';
import assert from 'node:assert/strict';
import { createEventReportTelemetry, createReportSignalSender } from './eventReportTelemetry.js';

const START = 1700000000000;
const LOSS_KEYS = ['dropped_rejected', 'dropped_clock', 'dropped_overflow', 'dropped_expired'];

function httpError(status, data, headers = {}) {
  return Object.assign(new Error(`HTTP ${status}`), { response: { status, data, headers } });
}

// respond(events, attempt) throws to fail. Delivered events are stored by ID, like the server does.
function fixture(respond = () => {}, { storage = new Map(), skew = 0, onLine } = {}) {
  let time = START;
  let nextId = 0;
  const timers = new Map();
  const listeners = new Map();
  const requests = [];
  const stored = new Map();
  const navigator = { onLine };
  const state = { skew };
  const document = { visibilityState: 'visible', addEventListener: (n, c) => listeners.set(n, c), removeEventListener() {} };
  const schedule = (repeat) => (callback, ms) => {
    const key = ++nextId;
    timers.set(key, { callback, at: time + ms, repeat: repeat ? ms : 0 });
    return key;
  };
  let slept = 0;
  const window = {
    navigator,
    // Like some browsers, the monotonic clock stops while the device sleeps.
    performance: { now: () => time - START - slept },
    sessionStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    setTimeout: schedule(false), setInterval: schedule(true),
    clearTimeout: key => timers.delete(key), clearInterval: key => timers.delete(key),
    addEventListener: (n, c) => listeners.set(n, c), removeEventListener: n => listeners.delete(n),
  };
  const telemetry = createEventReportTelemetry({
    eventId: 42, window, document, now: () => time + state.skew, id: () => `signal-${++nextId}`, random: () => 0,
    identity: () => ({ 'X-Device-ID': 'guest' }),
    send: async (eventId, events, headers, options = {}) => {
      requests.push({ at: time, events: structuredClone(events), keepalive: options.keepalive === true });
      if (f.offline) throw new Error('Network Error');
      await respond(events, requests.length, { serverTime: new Date(time).toISOString(), time });
      for (const event of events) if (!stored.has(event.id)) stored.set(event.id, structuredClone(event));
      f.afterStore?.();
    },
  });
  async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
  async function advance(ms) {
    await settle();
    const until = time + ms;
    while (true) {
      const next = [...timers].filter(([, t]) => t.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      time = Math.max(time, next[1].at);
      timers.delete(next[0]);
      if (next[1].repeat) timers.set(next[0], { ...next[1], at: time + next[1].repeat });
      next[1].callback();
      await settle();
    }
    time = until;
  }
  const losses = () => Object.fromEntries(LOSS_KEYS.map(key => [key, [...stored.values()].reduce((sum, e) => sum + (e.metadata[key] || 0), 0)]).filter(([, n]) => n));
  const f = {
    telemetry, requests, stored, storage, listeners, navigator, state, advance, settle, losses,
    names: () => [...stored.values()].map(e => e.name), time: () => time, sleep(ms) { time += ms; slept += ms; },
  };
  return f;
}

// The contract of the current server: atomic 400 with the position and reason of each refusal.
function serverRejecting(isInvalid, reason = 'invalid') {
  return (events, _attempt, { serverTime }) => {
    const rejected = events.flatMap((event, index) => isInvalid(event) ? [{ index, reason }] : []);
    if (rejected.length) throw httpError(400, { message: 'Misurazione non valida.', rejected, server_time: serverTime });
  };
}
const clockServer = (events, _attempt, { serverTime, time }) => {
  const rejected = events.flatMap((event, index) => Date.parse(event.occurred_at) > time + 300000 ? [{ index, reason: 'clock' }] : []);
  if (rejected.length) throw httpError(400, { message: 'Misurazione non valida.', rejected, server_time: serverTime });
};

test('one refused event does not block the valid events around it, and IDs stay stable', async () => {
  const f = fixture(serverRejecting(e => e.name === 'vote_failed'));
  const ids = ['vote_opened', 'vote_failed', 'vote_completed'].map(name => f.telemetry.record(name).id);
  await f.advance(60000);
  assert.deepEqual(f.names(), ['vote_opened', 'vote_completed']);
  assert.deepEqual([...f.stored.keys()], [ids[0], ids[2]]);
  assert.equal(f.requests.length, 2);
  f.telemetry.record('shop_view');
  await f.advance(60000);
  assert.deepEqual(f.losses(), { dropped_rejected: 1 });
  assert.equal(f.requests.length, 3);
});

test('a 400 without details from an older server is isolated with a bounded number of paced requests', async () => {
  for (const position of [0, 7, 19]) {
    const f = fixture(events => { if (events.some(e => e.name === 'vote_failed')) throw httpError(400, { message: 'Misurazione non valida.' }); });
    for (let i = 0; i < 20; i++) f.telemetry.record(i === position ? 'vote_failed' : 'cta_clicked');
    await f.advance(20 * 60000);
    assert.equal(f.stored.size, 19, `position ${position}`);
    assert.ok(f.requests.length <= 16, `${f.requests.length} requests`);
    for (let i = 1; i < f.requests.length; i++) assert.ok(f.requests[i].at - f.requests[i - 1].at >= 3000);
  }
});

test('a batch refused in full is dropped once and later events are delivered', async () => {
  for (const status of [404, 403, 410]) {
    let closed = true;
    const f = fixture(() => { if (closed) throw httpError(status); });
    f.telemetry.record('page_view');
    f.telemetry.record('vote_opened');
    await f.advance(120000);
    assert.equal(f.requests.length, 1);
    closed = false;
    f.telemetry.record('shop_view');
    await f.advance(60000);
    assert.deepEqual(f.names(), ['shop_view']);
    assert.deepEqual(f.losses(), { dropped_rejected: 2 });
  }
});

test('a fast device clock is corrected from the server time without losing events or changing IDs', async () => {
  const f = fixture(clockServer, { skew: 2 * 3600000 });
  const view = f.telemetry.record('page_view');
  f.telemetry.record('active_time', { seconds: 10, started_at: new Date(START + 2 * 3600000 - 10000).toISOString(), ended_at: new Date(START + 2 * 3600000).toISOString() });
  await f.advance(30000);
  assert.equal(f.requests.length, 2);
  assert.ok(Math.abs(Date.parse(f.stored.get(view.id).occurred_at) - START) <= 1000);
  const active = [...f.stored.values()][1].metadata;
  assert.ok(Math.abs(Date.parse(active.ended_at) - START) <= 1000);
  assert.equal(Date.parse(active.ended_at) - Date.parse(active.started_at), 10000);
  assert.equal(active.clock_corrected, true);
  f.telemetry.record('vote_completed');
  await f.advance(30000);
  assert.equal(f.requests.length, 3, 'the known offset avoids another refusal');
  assert.deepEqual(f.losses(), {});
});

test('events whose time stays invalid after one correction are dropped and counted', async () => {
  const f = fixture(serverRejecting(e => e.name === 'page_view', 'clock'));
  f.telemetry.record('page_view');
  f.telemetry.record('vote_opened');
  await f.advance(60000);
  f.telemetry.record('shop_view');
  await f.advance(60000);
  assert.deepEqual(f.names(), ['vote_opened', 'shop_view']);
  assert.deepEqual(f.losses(), { dropped_clock: 1 });
});

test('the correction is discarded when the device clock is put right', async () => {
  const f = fixture(clockServer, { skew: 2 * 3600000 });
  f.telemetry.start();
  await f.advance(30000);
  f.state.skew = 0;
  await f.advance(30000);
  const event = f.telemetry.record('vote_completed');
  await f.advance(10000);
  assert.equal(f.stored.get(event.id).occurred_at, event.occurred_at);
  assert.equal(f.stored.get(event.id).metadata.clock_corrected, undefined);
  f.telemetry.stop();
});

test('network errors, timeouts and 5xx keep every event and retry with backoff', async () => {
  for (const failure of [new Error('Network Error'), Object.assign(new Error('timeout'), { code: 'ECONNABORTED' }), httpError(408), httpError(500), httpError(503)]) {
    const f = fixture((_events, attempt) => { if (attempt <= 4) throw failure; });
    const ids = [f.telemetry.record('page_view').id, f.telemetry.record('vote_completed').id];
    await f.advance(120000);
    assert.deepEqual([...f.stored.keys()], ids);
    assert.deepEqual(f.requests.map(r => r.at - START), [3000, 9000, 21000, 45000, 75000]);
    assert.deepEqual(f.losses(), {});
  }
});

test('recording during an outage does not bypass the backoff', async () => {
  const f = fixture(() => { throw httpError(503); });
  for (let i = 0; i < 100; i++) { f.telemetry.record('cta_clicked'); await f.advance(600); }
  assert.ok(f.requests.length <= 6, `${f.requests.length} requests in one minute`);
});

test('recording while a slow request is pending does not bypass the following wait', async () => {
  for (const [headers, expected] of [[{}, 6000], [{ 'retry-after': '90' }, 90000]]) {
    let fail;
    const f = fixture((_events, attempt) => attempt === 1 ? new Promise((_resolve, reject) => { fail = reject; }) : undefined);
    f.telemetry.record('page_view');
    await f.advance(3000);
    f.telemetry.record('vote_opened');
    await f.advance(1000);
    const failedAt = START + 4000;
    fail(httpError(429, null, headers));
    await f.advance(120000);
    assert.equal(f.requests[1].at - failedAt, expected);
    assert.equal(f.stored.size, 2);
  }
});

test('429 honours Retry-After, also when the queue fills or the page is hidden', async () => {
  for (const headers of [{ 'retry-after': '90' }, { get: name => name.toLowerCase() === 'retry-after' ? '90' : null }]) {
    const f = fixture((_events, attempt) => { if (attempt === 1) throw httpError(429, null, headers); });
    f.telemetry.start();
    await f.advance(3000);
    assert.equal(f.requests.length, 1);
    for (let i = 0; i < 30; i++) f.telemetry.record('cta_clicked');
    f.listeners.get('visibilitychange')();
    await f.advance(89000);
    assert.equal(f.requests.length, 1);
    await f.advance(30000);
    assert.ok(f.stored.size >= 30);
    assert.deepEqual(f.losses(), {});
    f.telemetry.stop();
  }
});

test('a server that never recovers is not retried forever, and the loss is reported afterwards', async () => {
  let down = true;
  const f = fixture(() => { if (down) throw httpError(500); });
  f.telemetry.record('page_view');
  f.telemetry.record('vote_completed');
  await f.advance(2 * 3600000);
  const attempts = f.requests.length;
  assert.ok(attempts <= 40, `${attempts} attempts`);
  await f.advance(2 * 3600000);
  assert.equal(f.requests.length, attempts);
  down = false;
  f.telemetry.record('shop_view');
  // After a long outage the server is checked every five minutes.
  await f.advance(5 * 60000);
  assert.deepEqual(f.names(), ['shop_view']);
  assert.deepEqual(f.losses(), { dropped_expired: 2 });
});

test('a long offline period does not consume attempts and reconnecting delivers promptly', async () => {
  const f = fixture(() => { if (f.navigator.onLine === false) throw new Error('Network Error'); }, { onLine: false });
  f.telemetry.start();
  const vote = f.telemetry.record('vote_completed');
  await f.advance(45 * 60000);
  assert.equal(f.stored.size, 0);
  f.navigator.onLine = true;
  f.listeners.get('online')();
  await f.advance(3000);
  assert.ok(f.stored.has(vote.id));
  f.telemetry.stop();
});

test('queue overflow is counted once, and a lost report of losses is carried forward', async () => {
  let mode = 'down';
  const f = fixture(events => {
    if (mode === 'down') throw new Error('Network Error');
    if (mode === 'refuse') throw httpError(404);
  }, { onLine: false });
  for (let i = 0; i < 130; i++) f.telemetry.record('cta_clicked');
  mode = 'refuse';
  await f.advance(10 * 60000);
  mode = 'up';
  f.telemetry.record('shop_view');
  await f.advance(60000);
  const total = Object.values(f.losses()).reduce((a, b) => a + b, 0);
  assert.equal(f.stored.size + total, 131);
});

test('undelivered events of a closed page are reported by the next visit in the same tab', async () => {
  const storage = new Map();
  const first = fixture(() => { throw httpError(503); }, { storage });
  first.telemetry.start();
  await first.advance(1000);
  first.telemetry.stop();
  await first.advance(10 * 60000);
  const attempts = first.requests.length;
  await first.advance(10 * 60000);
  assert.equal(first.requests.length, attempts);
  const second = fixture(undefined, { storage });
  second.telemetry.record('page_view');
  await second.advance(5000);
  assert.ok(second.losses().dropped_expired >= 1);
});

test('keepalive refusals are isolated too, and a parallel normal failure does not resurrect events', async () => {
  let release;
  const gate = new Promise((_resolve, reject) => { release = reject; });
  const refuse = serverRejecting(e => e.name === 'vote_failed');
  const f = fixture((events, attempt, info) => attempt === 1 ? gate : refuse(events, attempt, info));
  f.telemetry.start();
  f.telemetry.record('vote_failed');
  const vote = f.telemetry.record('vote_completed');
  await f.advance(3000);
  f.listeners.get('pagehide')();
  await f.settle();
  release(new Error('cancelled by navigation'));
  await f.settle();
  await f.advance(60000);
  assert.ok(f.stored.has(vote.id));
  assert.ok(!f.names().includes('vote_failed'));
  const sends = f.requests.filter(r => r.events.some(e => e.name === 'vote_failed')).length;
  assert.equal(sends, 2);
  f.telemetry.stop();
});

test('the fetch sender exposes status, headers and refusal details like Axios', async () => {
  const data = { rejected: [{ index: 0, reason: 'invalid' }] };
  const headers = { get: () => null };
  const sender = createReportSignalSender({ apiClient: {}, resolveApiUrl: path => path,
    fetch: async () => ({ ok: false, status: 400, headers, json: async () => data }) });
  await assert.rejects(sender(42, [], {}, { keepalive: true }), error => {
    assert.deepEqual(error.response, { status: 400, headers, data });
    return true;
  });
});

// The order and the distance between stored times must match what really happened.
function assertTimeline(f, expected, tolerance = 1000) {
  for (const [id, at] of expected) {
    const stored = f.stored.get(id);
    assert.ok(stored, `${id} was not delivered`);
    assert.ok(Math.abs(Date.parse(stored.occurred_at) - at) <= tolerance, `${id} is ${Date.parse(stored.occurred_at) - at} ms away from its real time`);
  }
}

test('a clock correction keeps order and intervals when only the newest events of a batch are refused', async () => {
  const f = fixture(clockServer, { skew: 330000, onLine: false });
  const expected = [];
  const observe = () => expected.push([f.telemetry.record('cta_clicked').id, f.time()]);
  f.offline = true;
  observe(); await f.advance(60000);
  observe(); await f.advance(60000);
  observe();
  f.offline = false;
  await f.advance(120000);
  assertTimeline(f, expected);
  const times = expected.map(([id]) => Date.parse(f.stored.get(id).occurred_at));
  assert.deepEqual([times[1] - times[0], times[2] - times[1]], [60000, 60000]);
  assert.deepEqual(f.losses(), {});
});

test('a long offline queue is corrected as a whole, before any part of it is stored', async () => {
  const f = fixture(clockServer, { skew: 2 * 3600000, onLine: false });
  const expected = [];
  f.offline = true;
  for (let i = 0; i < 70; i++) { expected.push([f.telemetry.record('cta_clicked').id, f.time()]); await f.advance(180000); }
  expected.push([f.telemetry.record('vote_completed').id, f.time()]);
  f.offline = false;
  f.navigator.onLine = true;
  f.listeners.get('online')?.();
  await f.advance(10 * 60000);
  assertTimeline(f, expected);
  assert.ok(expected.every(([id]) => f.stored.get(id).metadata.clock_corrected));
});

test('events queued before the device clock is put right are corrected, not lost', async () => {
  const f = fixture(clockServer, { skew: 2 * 3600000, onLine: false });
  f.offline = true;
  const expected = [[f.telemetry.record('page_view').id, f.time()]];
  await f.advance(60000);
  expected.push([f.telemetry.record('vote_opened').id, f.time()]);
  await f.advance(20000);
  f.state.skew = 0;
  expected.push([f.telemetry.record('vote_completed').id, f.time()]);
  await f.advance(10000);
  f.offline = false;
  await f.advance(120000);
  assertTimeline(f, expected);
  assert.deepEqual(f.losses(), {});
  assert.equal(f.stored.get(expected[2][0]).metadata.clock_corrected, undefined);
});

test('a clock moved ahead during the visit does not shift the events recorded before', async () => {
  const f = fixture(clockServer, { onLine: false });
  f.offline = true;
  const expected = [[f.telemetry.record('page_view').id, f.time()]];
  await f.advance(60000);
  f.state.skew = 2 * 3600000;
  expected.push([f.telemetry.record('vote_completed').id, f.time()]);
  f.offline = false;
  await f.advance(120000);
  assertTimeline(f, expected);
});

test('device sleep is not mistaken for a clock change', async () => {
  const f = fixture(clockServer, { skew: 330000, onLine: false });
  f.offline = true;
  const expected = [[f.telemetry.record('page_view').id, f.time()]];
  f.sleep(3600000);
  expected.push([f.telemetry.record('vote_completed').id, f.time()]);
  f.offline = false;
  await f.advance(120000);
  assertTimeline(f, expected);
});

test('a response lost after the server stored the batch does not duplicate events', async () => {
  let lost = 2;
  const f = fixture();
  f.afterStore = () => { if (lost-- > 0) throw new Error('Network Error'); };
  const ids = ['page_view', 'vote_opened', 'vote_completed'].map(name => f.telemetry.record(name).id);
  await f.advance(120000);
  assert.equal(f.requests.length, 3);
  for (const request of f.requests) assert.deepEqual(request.events, f.requests[0].events);
  assert.deepEqual([...f.stored.keys()], ids);
});

test('a Retry-After received by a keepalive request is respected', async () => {
  const f = fixture((_events, attempt) => { if (attempt === 1) throw httpError(429, null, { 'retry-after': '90' }); });
  f.telemetry.record('page_view');
  await f.telemetry.flush({ keepalive: true });
  await f.advance(89000);
  assert.equal(f.requests.length, 1);
  await f.advance(2000);
  assert.equal(f.requests.length, 2);
  assert.equal(f.stored.size, 1);
});
