import { setTimeout as delay } from 'node:timers/promises';
import { McpError } from './mcp.mjs';
import { isPublicText } from './validate.mjs';

const dictionaryURI = 'arenaboostx://docs/data-dictionary';
const maxCalls = 512;
const maxObservations = 10_000;
const codePattern = /^[a-z][a-z0-9_.-]{0,95}$/u;
const datePattern = /^\d{4}-\d{2}-\d{2}$/u;
const temporary = new Set(['temporarily_unavailable', 'deadline_or_cancelled', 'mcp_timeout']);
const romeDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' });

class GenerationChanged extends McpError {
  constructor() { super('snapshot_generation_changed'); }
}

function safeCode(value) {
  return typeof value === 'string' && codePattern.test(value);
}

function validId(id) { return Number.isSafeInteger(id) && id > 0; }
function validNumber(value) { return typeof value === 'number' && Number.isFinite(value); }
function validCount(value) { return Number.isSafeInteger(value) && value >= 0; }
function boundedText(value, limit = 1200) { return isPublicText(value, limit) ? value : undefined; }

function civilDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) throw new McpError('invalid_report_period');
  const parsed = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || dateString(parsed) !== value) throw new McpError('invalid_report_period');
  return parsed;
}

function dateString(date) { return date.toISOString().slice(0, 10); }
function addDays(date, days) { return dateString(new Date(civilDate(date).getTime() + days * 86_400_000)); }
function eventDate(timestamp) {
  const parsed = new Date(timestamp);
  if (!boundedText(timestamp, 80) || !Number.isFinite(parsed.getTime())) throw new McpError('invalid_mcp_event_date');
  return romeDate.format(parsed);
}

function nextMonth(date) {
  const start = civilDate(date);
  start.setUTCMonth(start.getUTCMonth() + 1, 1);
  return dateString(start);
}

export function splitPeriods({ from, to } = {}, grain = 'event') {
  civilDate(from);
  civilDate(to);
  if (from >= to || !['event', 'month'].includes(grain)) throw new McpError('invalid_report_period');
  const windows = [];
  let start = from;
  while (start < to) {
    let end = civilDate(to) - civilDate(start) <= 90 * 86_400_000 ? to : addDays(start, 90);
    if (grain === 'month' && end < to && !end.endsWith('-01')) end = `${end.slice(0, 7)}-01`;
    windows.push({ from: start, to: end });
    if (windows.length > 128) throw new McpError('report_window_budget_exceeded');
    start = end;
  }
  return windows;
}

function envelopeFrom(result) {
  let value = result?.structuredContent;
  if (value === undefined && result?.content?.length === 1 && result.content[0]?.type === 'text') {
    const text = result.content[0].text;
    if (typeof text !== 'string' || Buffer.byteLength(text) > 256 * 1024) throw new McpError('invalid_mcp_envelope');
    try { value = JSON.parse(text); } catch { throw new McpError('invalid_mcp_envelope'); }
  }
  if (value?.schema_version !== 1 || !boundedText(value.snapshot_generation_id, 160) ||
      !safeCode(value.snapshot_profile) || !safeCode(value.coverage?.status)) {
    throw new McpError('invalid_mcp_envelope');
  }
  return value;
}

class ReadSession {
  constructor(client, budget, expectedGeneration) {
    this.client = client;
    this.budget = budget;
    this.expectedGeneration = expectedGeneration;
  }

  async request(method, params = {}) {
    if (++this.budget.calls > maxCalls) throw new McpError('mcp_call_budget_exceeded');
    return this.client.request(method, params);
  }

  pin(reply) {
    if ((this.expectedGeneration && reply.snapshot_generation_id !== this.expectedGeneration) ||
        (this.first && reply.snapshot_generation_id !== this.first.snapshot_generation_id)) {
      throw new GenerationChanged();
    }
    if (this.first && (reply.snapshot_profile !== this.first.snapshot_profile ||
        reply.analytics_metric_definition_version !== this.first.analytics_metric_definition_version ||
        reply.analytics_schema_version !== this.first.analytics_schema_version)) {
      throw new McpError('inconsistent_mcp_generation_metadata');
    }
    this.first ??= reply;
  }

  async tool(name, args) {
    if (!this.tools.has(name)) throw new McpError('mcp_tool_unavailable', name);
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await this.request('tools/call', { name, arguments: args });
        const reply = envelopeFrom(result);
        this.pin(reply); // An old cursor can produce invalid_input from a new reader.
        if (result.isError || reply.error) throw new McpError(safeCode(reply.error) ? reply.error : 'mcp_tool_failed', name);
        if ((args.org_id !== undefined && reply.scope?.org_id !== args.org_id) ||
            (args.event_id !== undefined && reply.scope?.event_id !== args.event_id)) {
          throw new McpError('unexpected_mcp_scope', name);
        }
        return reply;
      } catch (error) {
        if (attempt || !temporary.has(error.code)) throw error;
        await delay(150);
      }
    }
  }
}

async function* pages(read, select) {
  const seen = new Set();
  let cursor;
  do {
    const page = await read(cursor);
    yield page;
    cursor = select(page);
    if (cursor === undefined || cursor === null || cursor === '') return;
    if (!boundedText(cursor, 512) || seen.has(cursor)) throw new McpError('invalid_mcp_cursor');
    seen.add(cursor);
  } while (cursor);
}

function normalizeDefinition(input) {
  if (!safeCode(input?.code) || !boundedText(input.unit, 32) || !boundedText(input.version, 80) ||
      !boundedText(input.formula) || !boundedText(input.population) || !boundedText(input.method, 160) ||
      !safeCode(input.aggregation) || !Array.isArray(input.sources) || !input.sources.length || !input.sources.every(safeCode)) {
    throw new McpError('invalid_mcp_metric_definition');
  }
  return {
    code: input.code,
    description: boundedText(input.description) ?? input.formula,
    formula: input.formula,
    unit: input.unit,
    version: input.version,
    method: input.method,
    population: input.population,
    aggregation: input.aggregation,
    source: input.sources.join(', '),
    ...(safeCode(input.namespace) && { namespace: input.namespace }),
    ...(Array.isArray(input.manual_sources_excluded) && input.manual_sources_excluded.some(safeCode) &&
      { manualSources: input.manual_sources_excluded.filter(safeCode) }),
    ...definitionDetails(input),
  };
}

function definitionDetails(input) {
  return Object.fromEntries(Object.entries({
    numeratorDefinition: input.numerator_definition,
    denominatorDefinition: input.denominator_definition,
    granularity: input.granularity,
    compatibility: input.temporal_compatibility,
    availability: input.availability,
    suppression: input.suppression,
    introducedIn: input.registry_introduced,
  }).filter(([, value]) => boundedText(value)));
}

function unique(items, key, error) {
  const map = new Map();
  for (const item of items) {
    const id = item[key];
    if (map.has(id)) throw new McpError(error);
    map.set(id, item);
  }
  return map;
}

function organization(input) {
  if (!validId(input?.org_id)) throw new McpError('invalid_mcp_organization');
  return { id: input.org_id, name: boundedText(input.name, 160) ?? `Società ${input.org_id}`,
    ...(boundedText(input.slug, 160) && { slug: input.slug }), ...(boundedText(input.sport, 100) && { sport: input.sport }) };
}

async function listOrganizations(session) {
  const output = [];
  for await (const reply of pages((cursor) => session.tool('list_organizations', {
    page: { limit: 50, ...(cursor && { cursor }) },
  }), (reply) => reply.data?.next_cursor)) {
    if (!Array.isArray(reply.data?.items)) throw new McpError('invalid_mcp_organization_page');
    output.push(...reply.data.items.map(organization));
  }
  unique(output, 'id', 'duplicate_mcp_organization');
  return output;
}

async function loadDefinitions(session, firstOrg, dictionary) {
  if (!firstOrg || !session.first.analytics_schema_version || !session.tools.has('get_metric_series')) return [];
  const probe = { org_id: firstOrg.id, periodo: { from: '1900-01-01', to: '1900-01-02' }, grain: 'month' };
  // The actual generation returns definitions with an empty result, even if tools/list advertises a newer enum.
  let definitions;
  try {
    definitions = (await session.tool('get_metric_series', probe)).data?.definitions;
  } catch (error) {
    if (error.code !== 'response_limit') throw error;
    // Future registries may exceed the metadata budget. Ask only for named definitions on the same empty period.
    const codes = [...new Set([...(dictionary ?? '').matchAll(/^\s*-\s+`([a-z][a-z0-9_.-]{0,95})`\s+\(/gmu)].map((match) => match[1]))];
    if (!codes.length) throw error;
    definitions = [];
    for (const batch of batches(session, 'get_metric_series', codes)) {
      const reply = await session.tool('get_metric_series', { ...probe, metric_codes: batch });
      if (!Array.isArray(reply.data?.definitions)) throw new McpError('invalid_mcp_metric_definition');
      definitions.push(...reply.data.definitions);
    }
  }
  if (!Array.isArray(definitions)) return [];
  return [...unique(definitions.map(normalizeDefinition), 'code', 'duplicate_mcp_metric_definition').values()];
}

async function loadCatalog(session) {
  const tools = [];
  for await (const page of pages((cursor) => session.request('tools/list', cursor ? { cursor } : {}), (page) => page.nextCursor)) {
    for (const tool of page.tools ?? []) {
      if (!safeCode(tool?.name) || tool.annotations?.readOnlyHint === false) continue;
      tools.push({ name: tool.name, description: boundedText(tool.description) ?? tool.name,
        inputSchema: tool.inputSchema, ...(tool.annotations?.readOnlyHint === true && { readOnly: true }) });
    }
  }
  session.tools = unique(tools, 'name', 'duplicate_mcp_tool');
  const organizations = await listOrganizations(session);
  const resources = [];
  // This resource is optional. Its text is discovery context, never a data source.
  if (session.client.capabilities === undefined || session.client.capabilities.resources) {
    for await (const page of pages((cursor) => session.request('resources/list', cursor ? { cursor } : {}), (page) => page.nextCursor)) {
      for (const item of page.resources ?? []) {
        if (boundedText(item?.uri, 512) && item.uri.startsWith('arenaboostx://')) resources.push({ uri: item.uri, name: boundedText(item.name, 100) });
      }
    }
  }
  let dictionary;
  if (resources.some((item) => item.uri === dictionaryURI)) {
    const resource = await session.request('resources/read', { uri: dictionaryURI });
    const text = resource?.contents?.find((item) => item?.uri === dictionaryURI)?.text;
    if (typeof text === 'string' && text.length <= 32_000) {
      dictionary = text.split(/\r?\n/u).filter((line) => !line.trim() || boundedText(line)).join('\n');
    }
  }
  const metrics = await loadDefinitions(session, organizations[0], dictionary);
  return {
    generation: session.first.snapshot_generation_id,
    registryVersion: session.first.analytics_metric_definition_version ?? session.first.metric_definition_version,
    sourceProfile: session.first.snapshot_profile,
    tools, resources, organizations, metrics, dictionary,
    approvedDiscovery: session.tools.has('get_report_snapshot') ? {
      tool: 'get_report_snapshot', coverageTool: session.tools.has('get_report_coverage') ? 'get_report_coverage' : null,
      globalDefinitionsAvailable: false,
      profiles: session.tools.get('get_report_snapshot').inputSchema?.properties?.profile?.enum?.filter(safeCode) ?? [],
    } : undefined,
    ...freshness(session.first),
  };
}

function freshness(envelope) {
  return Object.fromEntries(Object.entries({
    dataAsOf: envelope.data_as_of,
    capturedFrom: envelope.captured_from,
    capturedThrough: envelope.captured_through,
    acquiredFrom: envelope.acquired_from,
    acquiredThrough: envelope.acquired_through,
  }).filter(([, value]) => boundedText(value, 80)));
}

async function restart(client, expectedGeneration, run) {
  const budget = { calls: 0 };
  for (let attempt = 0; ; attempt++) {
    try { return await run(new ReadSession(client, budget, expectedGeneration)); } catch (error) {
      if (!(error instanceof GenerationChanged) || expectedGeneration || attempt) throw error;
    }
  }
}

export function discover(client) {
  return restart(client, undefined, loadCatalog);
}

function slug(value) {
  return value.normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
}

function resolveOrganizations(known, requested) {
  if (!Array.isArray(requested) || requested.length > 64) throw new McpError('invalid_report_organizations');
  if (!requested.length || (requested.length === 1 && requested[0] === '*')) return known;
  const resolved = requested.map((ref) => {
    if (validId(ref) || (typeof ref === 'string' && /^\d+$/u.test(ref))) {
      const byId = known.find(({ id }) => id === Number(ref));
      if (byId) return byId;
      throw new McpError('report_organization_not_found');
    }
    if (!boundedText(ref, 160) || !slug(ref)) throw new McpError('invalid_report_organizations');
    const target = slug(ref);
    const labels = (org) => [slug(org.name), slug(org.slug ?? '')];
    const exact = known.filter((org) => labels(org).includes(target));
    const matches = exact.length ? exact : known.filter((org) => labels(org).some((label) => label.startsWith(`${target} `) || label.endsWith(` ${target}`)));
    if (matches.length !== 1) throw new McpError(matches.length ? 'ambiguous_report_organization' : 'report_organization_not_found');
    return matches[0];
  });
  return [...new Map(resolved.map((org) => [org.id, org])).values()];
}

function validatePlan(plan) {
  if (!plan || !['event', 'month'].includes(plan.grain) || !Array.isArray(plan.organizations) ||
      !Array.isArray(plan.metrics) || !plan.metrics.every(safeCode) || new Set(plan.metrics).size !== plan.metrics.length ||
      (plan.expectedGeneration !== undefined && !boundedText(plan.expectedGeneration, 160)) ||
      (plan.includeCoverage !== undefined && typeof plan.includeCoverage !== 'boolean') ||
      (plan.eventIds !== undefined && (!Array.isArray(plan.eventIds) ||
        !plan.eventIds.every(validId) || new Set(plan.eventIds).size !== plan.eventIds.length)) ||
      (plan.lastEvents !== undefined && (!validId(plan.lastEvents) || plan.lastEvents > 50)) ||
      (plan.grain === 'month' && (plan.eventIds?.length || plan.lastEvents)) || (plan.eventIds?.length && plan.lastEvents) ||
      (plan.approvedMetrics !== undefined && (!Array.isArray(plan.approvedMetrics) || !plan.approvedMetrics.every(safeCode)))) {
    throw new McpError('invalid_report_plan');
  }
  return splitPeriods(plan.period, plan.grain);
}

function coverageReasons(reply) {
  return Array.isArray(reply.coverage.reasons) ? reply.coverage.reasons.filter(safeCode) : [];
}

function inPeriod(date, period) { return date >= period.from && date < period.to; }

function normalizeEvent(raw, org, period) {
  if (!validId(raw?.event_id) || raw.org_id !== org.id) throw new McpError('invalid_mcp_event_scope');
  const date = eventDate(raw.start_datetime);
  if (!inPeriod(date, period)) throw new McpError('invalid_mcp_event_period');
  return { id: raw.event_id, orgId: org.id, start: raw.start_datetime, date,
    ...(boundedText(raw.home_team?.name, 160) && { home: raw.home_team.name }),
    ...(boundedText(raw.away_team?.name, 160) && { away: raw.away_team.name }),
    ...(safeCode(raw.status) && { status: raw.status }) };
}

async function findEvents(session, org, windows, plan, limits) {
  const output = [];
  const targets = plan.eventIds?.length ? new Set(plan.eventIds) : undefined;
  for (const window of [...windows].reverse()) {
    const args = { org_id: org.id, periodo: window, ...(plan.lastEvents && { status: 'concluded' }) };
    for await (const reply of pages((cursor) => session.tool('list_events', {
      ...args, page: { limit: Math.min(plan.lastEvents ?? 50, 50), ...(cursor && { cursor }) },
    }), (reply) => reply.data?.next_cursor)) {
      if (reply.coverage.status !== 'available') limits.add(`Calendario società ${org.id}: ${reply.coverage.status}.`);
      for (const raw of reply.data?.items ?? []) {
        if (targets && !targets.has(raw.event_id)) continue;
        const item = normalizeEvent(raw, org, window);
        output.push(item);
        targets?.delete(item.id);
        if (output.length === plan.lastEvents || targets?.size === 0) return output;
      }
    }
  }
  return output;
}

function normalizedStatus(raw) {
  switch (raw.status) {
    case 'available': return 'published';
    case 'partial': return raw.value == null ? 'missing' : 'partial';
    case 'suppressed': return 'suppressed';
    case 'not_aggregable': return 'not_aggregable';
    default: return 'missing';
  }
}

function projectObservation(metric, raw, context) {
  if (!safeCode(raw?.status)) throw new McpError('invalid_mcp_metric_status');
  const status = normalizedStatus(raw);
  const { orgId, event, period, tool, metricSet, reply, counts, timestamp } = context;
  const id = `${metricSet}:${orgId}:${event?.id ?? period.from}:${metric.code}`;
  const values = {};
  for (const field of ['value', 'numerator', 'denominator']) {
    if (raw[field] == null) continue;
    if (status !== 'published' && status !== 'partial') throw new McpError('nonpublishable_mcp_value');
    if (!validNumber(raw[field])) throw new McpError('invalid_mcp_metric_value');
    values[field] = raw[field];
  }
  if ((status === 'published' || status === 'partial') && values.value === undefined) throw new McpError('invalid_mcp_metric_value');
  return {
    id, metric: metric.code, kind: metricSet, status,
    sourceStatus: raw.status, ...(safeCode(raw.reason) && { reason: raw.reason }),
    ...values, unit: metric.unit, version: metric.version, method: metric.method, population: metric.population,
    orgId, ...(event && { eventId: event.id }), period, source: metric.source, tool,
    generation: reply.snapshot_generation_id,
    ...(boundedText(timestamp ?? reply.read_at, 80) && { timestamp: timestamp ?? reply.read_at }),
    ...(counts && { coverage: counts }),
  };
}

function elementaryCounts(bucket, value) {
  const counts = { eligibleEvents: bucket.eligible_events,
    observedEvents: value.observed_events, excludedEvents: value.excluded_events, suppressedEvents: value.suppressed_events };
  return Object.fromEntries(Object.entries(counts).filter(([, item]) => validCount(item)));
}

function eventPeriod(event) { return { from: event.date, to: addDays(event.date, 1) }; }

function putObservation(state, observation) {
  if (state.observations.size >= maxObservations) throw new McpError('report_observation_budget_exceeded');
  if (state.observations.has(observation.id)) throw new McpError('duplicate_mcp_observation');
  state.observations.set(observation.id, observation);
}

function eventKey(event) { return `${event.orgId}:${event.id}`; }

function putEvent(state, event) {
  const key = eventKey(event);
  const prior = state.events.get(key);
  if (prior && prior.date !== event.date) throw new McpError('inconsistent_mcp_event_date');
  state.events.set(key, { ...event, ...prior });
}

function assertDefinitions(raw, definitions, hasValues) {
  if (raw == null && !hasValues) return;
  if (!Array.isArray(raw)) throw new McpError('invalid_mcp_metric_definition');
  const received = unique(raw.map(normalizeDefinition), 'code', 'duplicate_mcp_metric_definition');
  if (received.size !== definitions.length || definitions.some((item) => JSON.stringify(received.get(item.code)) !== JSON.stringify(item))) {
    throw new McpError('inconsistent_mcp_metric_definition');
  }
}

function batches(session, tool, definitions) {
  const maximum = session.tools.get(tool)?.inputSchema?.properties?.metric_codes?.maxItems;
  const size = validId(maximum) ? Math.min(maximum, 8) : 8;
  const output = [];
  for (let offset = 0; offset < definitions.length; offset += size) output.push(definitions.slice(offset, offset + size));
  return output;
}

async function collectMatchday(session, state, event, definitions) {
  const tool = 'get_matchday_kpis';
  for (const batch of batches(session, tool, definitions)) {
    const reply = await session.tool(tool, { org_id: event.orgId, event_id: event.id, metric_codes: batch.map(({ code }) => code) });
    assertDefinitions(reply.data?.definitions, batch, Boolean(reply.data?.metrics?.length));
    const values = unique(reply.data?.metrics ?? [], 'code', 'duplicate_mcp_metric_value');
    for (const metric of batch) {
      const raw = values.get(metric.code) ?? { status: 'missing', reason: coverageReasons(reply)[0] ?? 'fact_missing' };
      putObservation(state, projectObservation(metric, raw, {
        orgId: event.orgId, event, period: eventPeriod(event), tool, metricSet: 'materialized', reply,
      }));
    }
  }
}

function monthBucketPeriod(key, window) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}$/u.test(key)) throw new McpError('invalid_mcp_month_bucket');
  const start = `${key}-01`;
  const end = nextMonth(start);
  const period = { from: start < window.from ? window.from : start, to: end < window.to ? end : window.to };
  if (period.from >= period.to) throw new McpError('invalid_mcp_month_bucket');
  return period;
}

async function collectSeries(session, state, org, window, grain, definitions) {
  const tool = 'get_metric_series';
  for (const batch of batches(session, tool, definitions)) {
    const args = { org_id: org.id, periodo: window, grain, metric_codes: batch.map(({ code }) => code) };
    const seenMonths = new Set();
    let pageLimit = Math.min(25, Math.floor(96 / batch.length));
    async function read(cursor) {
      if (grain === 'month') return session.tool(tool, args);
      for (;;) {
        try {
          return await session.tool(tool, { ...args, page: { limit: pageLimit, ...(cursor && { cursor }) } });
        } catch (error) {
          if (error.code !== 'response_limit' || pageLimit <= 1) throw error;
          pageLimit = Math.max(1, Math.floor(pageLimit / 2));
        }
      }
    }
    let lastReply;
    for await (const reply of pages(read, (reply) => reply.data?.next_cursor)) {
      lastReply = reply;
      for (const reason of coverageReasons(reply)) {
        if (reason !== 'some_buckets_not_fully_available') state.limits.add(`Serie società ${org.id}, ${window.from}–${window.to}: ${reason}.`);
      }
      assertDefinitions(reply.data?.definitions, batch, Boolean(reply.data?.buckets?.length));
      if (reply.data?.grain !== grain || reply.data?.periodo?.from !== window.from || reply.data?.periodo?.to !== window.to) {
        throw new McpError('unexpected_mcp_series_scope');
      }
      for (const bucket of reply.data?.buckets ?? []) {
        let event;
        let period;
        if (grain === 'month') {
          if (seenMonths.has(bucket.bucket) || bucket.event_id !== undefined) throw new McpError('invalid_mcp_month_bucket');
          seenMonths.add(bucket.bucket);
          period = monthBucketPeriod(bucket.bucket, window);
        } else {
          event = normalizeEvent({ event_id: bucket.event_id, org_id: org.id, start_datetime: bucket.bucket, status: 'concluded' }, org, window);
          period = eventPeriod(event);
          putEvent(state, event);
        }
        const values = unique(bucket.metrics ?? [], 'code', 'duplicate_mcp_metric_value');
        for (const metric of batch) {
          const raw = values.get(metric.code) ?? { status: 'missing', reason: 'fact_missing' };
          putObservation(state, projectObservation(metric, raw, {
            orgId: org.id, event, period, tool, metricSet: 'materialized', reply, counts: elementaryCounts(bucket, raw),
          }));
        }
      }
    }
    if (grain === 'month') {
      for (let date = window.from; date < window.to; date = nextMonth(date)) {
        const key = date.slice(0, 7);
        if (seenMonths.has(key)) continue;
        const period = monthBucketPeriod(key, window);
        for (const metric of batch) {
          const raw = { status: 'missing', reason: coverageReasons(lastReply)[0] ?? 'no_bucket_returned' };
          putObservation(state, projectObservation(metric, raw, { orgId: org.id, period, tool, metricSet: 'materialized', reply: lastReply }));
        }
      }
    }
  }
}

function normalizedCoverageEvent(raw, org, window) {
  const event = normalizeEvent({ event_id: raw.event_id, org_id: org.id, start_datetime: raw.start_datetime }, org, window);
  const approval = [];
  for (const item of raw.reports ?? []) {
    if (!safeCode(item.profile) || !safeCode(item.status)) throw new McpError('invalid_mcp_approval_coverage');
    approval.push({ profile: item.profile, status: item.status,
      ...(validId(item.schema_version) && { version: item.schema_version }),
      ...(validCount(item.publishable_metrics) && { publishableMetrics: item.publishable_metrics }) });
  }
  const analytics = raw.analytics_coverage;
  const counts = analytics && ['published', 'suppressed', 'unavailable'].every((key) => validCount(analytics[key])) ? {
    published: analytics.published, suppressed: analytics.suppressed, unavailable: analytics.unavailable,
  } : undefined;
  return { event, approval, counts };
}

async function collectCoverage(session, state, org, window, selected, reportProfile) {
  const tool = 'get_report_coverage';
  if (!session.tools.has(tool)) return;
  const args = { org_id: org.id, periodo: window, ...(reportProfile && { profiles: [reportProfile] }) };
  let first = true;
  for await (const reply of pages((cursor) => session.tool(tool, {
    ...args, page: { limit: 25, ...(cursor && { cursor }) },
  }), (reply) => reply.data?.next_cursor)) {
    if (first && !selected) {
      const eligibleEvents = reply.data?.eligible_events;
      const row = { id: `coverage:${org.id}:${window.from}`, tool, orgId: org.id, period: window,
        status: reply.coverage.status, reasons: coverageReasons(reply), ...(validCount(eligibleEvents) && { eligibleEvents }) };
      if (state.includeCoverage) state.coverage.set(row.id, row);
    }
    first = false;
    for (const raw of reply.data?.events ?? []) {
      if (selected && !selected.has(raw.event_id)) continue;
      const { event, approval, counts } = normalizedCoverageEvent(raw, org, window);
      const approvalStatus = approval.find((item) => item.profile === (reportProfile ?? 'latest'));
      const id = `coverage:${org.id}:${event.id}`;
      if (state.approvals.has(eventKey(event))) throw new McpError('duplicate_mcp_report_coverage');
      if (approvalStatus) state.approvals.set(eventKey(event), approvalStatus);
      if (state.includeCoverage) {
        state.coverage.set(id, { id, tool, orgId: org.id, eventId: event.id, period: eventPeriod(event),
          status: reply.coverage.status, reasons: coverageReasons(reply), approval, ...(counts && { analytics: counts }) });
      }
    }
  }
}

function approvedCode(value) { return value.replace(/^approved\./u, ''); }

async function collectApproved(session, state, event, requested, profile) {
  const tool = 'get_report_snapshot';
  const indexed = state.approvals.get(eventKey(event));
  if (indexed && indexed.status !== 'available') {
    state.limits.add(`Report approvato gara ${event.id}: ${indexed.status}.`);
    return;
  }
  let reply;
  try {
    reply = await session.tool(tool, { org_id: event.orgId, event_id: event.id, selector: 'latest_approved', ...(profile && { profile }) });
  } catch (error) {
    if (error.code !== 'report_unsupported') throw error;
    state.limits.add(`Report approvato gara ${event.id}: report_unsupported.`);
    return;
  }
  const data = reply.data;
  if (!Array.isArray(data?.metrics)) {
    state.limits.add(`Report approvato gara ${event.id}: ${coverageReasons(reply)[0] ?? reply.coverage.status}.`);
    return;
  }
  if (!validId(data.report_schema_version) || !safeCode(data.profile)) throw new McpError('invalid_mcp_approved_report_metadata');
  const rawMetrics = unique(data.metrics, 'code', 'duplicate_mcp_metric_value');
  for (const code of requested) {
    const raw = rawMetrics.get(code);
    if (!raw) {
      state.limits.add(`KPI approvato ${code} non esposto per la gara ${event.id}.`);
      continue;
    }
    if (!boundedText(raw.unit, 32)) throw new McpError('invalid_mcp_approved_metric_unit');
    const version = String(data.report_schema_version);
    const metric = {
      code: `approved.${version}.${data.profile}.${code}`,
      description: `${code} nel report approvato (${data.profile})`, unit: raw.unit, version,
      method: 'approved_report_snapshot', population: 'Popolazione riportata nel KPI approvato. Definizione completa indisponibile via MCP.',
      source: 'engagement_report_snapshots', aggregation: 'event_only',
      granularity: 'event', compatibility: 'Definizione distinta dai KPI materializzati offline.',
    };
    const prior = state.metrics.get(metric.code);
    if (prior && prior.unit !== metric.unit) throw new McpError('inconsistent_mcp_metric_definition');
    state.metrics.set(metric.code, metric);
    const obs = projectObservation(metric, raw, { orgId: event.orgId, event, period: eventPeriod(event),
      tool, metricSet: 'approved', reply, timestamp: data.approved_at });
    putObservation(state, safeCode(raw.source) ? { ...obs, source: [metric.source, raw.source] } : obs);
  }
}

async function collectOrganization(session, state, org, windows, plan, definitions, approvedMetrics) {
  const scopedEvents = Boolean(plan.eventIds?.length || plan.lastEvents);
  let events = scopedEvents ? await findEvents(session, org, windows, plan, state.limits) : [];
  if (scopedEvents) {
    if (plan.lastEvents && events.length < plan.lastEvents) {
      state.limits.add(`Società ${org.id}: partite concluse disponibili ${events.length} su ${plan.lastEvents} richieste.`);
    }
    for (const event of events) {
      putEvent(state, event);
      await collectMatchday(session, state, event, definitions);
    }
  } else {
    for (const window of windows) await collectSeries(session, state, org, window, plan.grain, definitions);
    if (approvedMetrics.length) {
      events = [...state.events.values()].filter((item) => item.orgId === org.id);
      if (!events.length && !definitions.length) events = await findEvents(session, org, windows, plan, state.limits);
    }
  }
  if (state.includeCoverage || approvedMetrics.length) {
    for (const window of windows) {
      const selected = scopedEvents || (!state.includeCoverage && approvedMetrics.length) ?
        new Set(events.filter((event) => inPeriod(event.date, window)).map(({ id }) => id)) : undefined;
      if (selected?.size === 0) continue;
      await collectCoverage(session, state, org, window, selected, plan.approvedProfile ?? (state.includeCoverage ? undefined : 'latest'));
    }
  }
  for (const event of approvedMetrics.length ? events : []) {
    putEvent(state, event);
    await collectApproved(session, state, event, approvedMetrics, plan.approvedProfile);
  }
}

async function collectPinned(session, windows, plan) {
  const catalog = await loadCatalog(session);
  const organizations = resolveOrganizations(catalog.organizations, plan.organizations);
  const state = { observations: new Map(), events: new Map(), coverage: new Map(), approvals: new Map(),
    metrics: new Map(), limits: new Set(), includeCoverage: plan.includeCoverage === true };
  const known = new Map(catalog.metrics.map((metric) => [metric.code, metric]));
  const definitions = [];
  for (const code of plan.metrics) {
    const metric = known.get(code);
    if (!metric) state.limits.add(`Metrica ${code} assente dal registro della generazione.`);
    else {
      definitions.push(metric);
      state.metrics.set(metric.code, metric);
    }
  }
  let approvedMetrics = [...new Set((plan.approvedMetrics ?? []).map(approvedCode))];
  if (approvedMetrics.length && (plan.grain !== 'event' || !session.tools.has('get_report_snapshot'))) {
    state.limits.add('KPI approvati indisponibili per questa granularità o connessione.');
    approvedMetrics = [];
  }
  const profiles = session.tools.get('get_report_snapshot')?.inputSchema?.properties?.profile?.enum;
  if (plan.approvedProfile !== undefined && (!safeCode(plan.approvedProfile) ||
      (Array.isArray(profiles) && !profiles.includes(plan.approvedProfile)))) throw new McpError('invalid_approved_report_profile');
  if (plan.includeCoverage && !session.tools.has('get_report_coverage')) state.limits.add('Indice di copertura dei report indisponibile.');
  for (const org of organizations) await collectOrganization(session, state, org, windows, plan, definitions, approvedMetrics);
  if (plan.eventIds) {
    const observed = new Set([...state.events.values()].map(({ id }) => id));
    for (const eventId of plan.eventIds) if (!observed.has(eventId)) state.limits.add(`Gara ${eventId} non visibile nelle società e nel periodo selezionati.`);
  }
  if (!state.observations.size) state.limits.add('Nessuna osservazione per la selezione richiesta.');
  // Verify the generation once more before releasing an immutable collection result.
  await session.tool('list_organizations', { page: { limit: 1 } });
  return {
    schemaVersion: 'abx-studio-dataset/1', generation: catalog.generation, registryVersion: catalog.registryVersion,
    sourceProfile: catalog.sourceProfile, synthetic: catalog.sourceProfile === 'synthetic_fixture',
    ...freshness(session.first), grain: plan.grain, period: { from: plan.period.from, to: plan.period.to }, organizations,
    metrics: [...state.metrics.values()], events: [...state.events.values()], observations: [...state.observations.values()],
    coverage: [...state.coverage.values()], limitations: [...state.limits],
  };
}

export async function collect(client, plan) {
  const windows = validatePlan(plan);
  return restart(client, plan.expectedGeneration, (session) => collectPinned(session, windows, plan));
}
