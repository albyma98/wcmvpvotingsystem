import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { collect, discover, splitPeriods } from '../src/collect.mjs';
import { openStdio, replayClient } from '../src/mcp.mjs';
import { analyze } from '../src/analysis.mjs';
import { renderReport } from '../src/render.mjs';
import { validateDataset } from '../src/validate.mjs';

const jan = { from: '2025-01-01', to: '2025-02-01' };
const receipts = {
  code: 'future.clean_entries', version: '6', namespace: 'future', formula: 'Rapporto misurato nel nuovo dominio',
  unit: 'percent', population: 'Sole sessioni con consenso nel perimetro fixture', sources: ['future_aggregate'],
  method: 'fixture_consistent', aggregation: 'weighted_ratio', numerator_definition: 'Ingressi confermati',
  denominator_definition: 'Ingressi osservati', granularity: 'event', temporal_compatibility: 'Stesso regime di raccolta',
  availability: 'Misura fixture', suppression: 'Valori protetti indivisibili',
};
const uniqueVisitors = { ...receipts, code: 'future.unique_guests', unit: 'count', aggregation: 'event_only' };
const toolNames = ['list_organizations', 'list_events', 'get_matchday_kpis', 'get_metric_series', 'get_report_coverage', 'get_report_snapshot'];
const snapshot = {
  schema_version: 1, data_source: 'snapshot', snapshot_profile: 'synthetic_fixture', analytics_schema_version: 2,
  analytics_metric_definition_version: 'test-registry-3', read_at: '2025-06-01T10:00:00Z',
  captured_from: '2025-06-01T09:00:00Z', captured_through: '2025-06-01T09:00:03Z',
};
const orgs = [{ org_id: 1, name: 'Albatros Volley', slug: 'albatros-volley' }, { org_id: 2, name: 'Aurora Basket' }];

function value(code = receipts.code, values = { value: 30, numerator: 12, denominator: 40 }) {
  return { code, status: 'available', ...values };
}

function mock({ generations, mutate, orgPages = true } = {}) {
  const calls = [];
  let generation = 'generation-a';
  let listing = 0;
  const client = {
    calls,
    async request(method, params) {
      calls.push({ method, params });
      if (method === 'tools/list') {
        generation = generations?.[listing++] ?? generation;
        return { tools: toolNames.map((name) => ({ name, description: name, annotations: { readOnlyHint: true } })) };
      }
      if (method === 'resources/list') return { resources: [{ uri: 'arenaboostx://docs/data-dictionary', name: 'data-dictionary' }] };
      if (method === 'resources/read') return { contents: [{ uri: params.uri, text: '# Dizionario fixture' }] };
      const { name, arguments: args } = params;
      let data;
      const definitions = [receipts, uniqueVisitors].filter(({ code }) => !args.metric_codes || args.metric_codes.includes(code));
      if (name === 'list_organizations') {
        data = orgPages && args.page.limit === 50 ? (args.page.cursor ? { items: [orgs[1]] } : { items: [orgs[0]], next_cursor: 'org-cursor' }) : { items: orgs.slice(0, args.page.limit) };
      } else if (name === 'get_metric_series') {
        data = { grain: args.grain, periodo: args.periodo, definitions, buckets: [] };
      } else if (name === 'list_events') {
        data = { items: [{ event_id: 38, org_id: args.org_id, start_datetime: '2025-01-12T18:00:00Z', status: 'concluded' }] };
      } else if (name === 'get_matchday_kpis') {
        data = { definitions, metrics: definitions.map(({ code }) => value(code)) };
      } else if (name === 'get_report_coverage') {
        data = { eligible_events: 1, events: [{ event_id: 38, start_datetime: '2025-01-12T18:00:00Z',
          reports: [{ profile: 'latest', status: 'available', schema_version: 3, publishable_metrics: 2 }],
          analytics_coverage: { published: 1, suppressed: 1, unavailable: 0 } }] };
      } else if (name === 'get_report_snapshot') {
        data = { report_schema_version: 3, profile: 'original', approved_at: '2025-01-15T00:00:00Z', metrics: [
          { code: 'visitors', unit: 'count', status: 'available', value: 37, source: 'operational' },
          { code: 'other', unit: 'count', status: 'available', value: 88 },
        ] };
      }
      const reply = { ...snapshot, snapshot_generation_id: generation, coverage: { status: 'available' },
        scope: { org_id: args.org_id, event_id: args.event_id }, data };
      return mutate?.({ name, args, reply, calls, listing }) ?? { structuredContent: reply };
    },
  };
  return client;
}

function selected(client, name) {
  return client.calls.filter(({ method, params }) => method === 'tools/call' && params.name === name).map(({ params }) => params.arguments);
}

function plan(fields = {}) {
  return { organizations: ['Albatros'], period: jan, grain: 'event', metrics: [receipts.code], ...fields };
}

test('discovers, collects, weights and renders a new code without registration', async () => {
  const client = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes) {
      assert.deepEqual(args.metric_codes, [receipts.code]);
      const row = args.page.cursor === 'next' ? [63, '2025-01-18T18:00:00Z', value(receipts.code, { value: 80, numerator: 16, denominator: 20 })] :
        [38, '2025-01-12T18:00:00Z', value()];
      reply.data.buckets = [{ bucket: row[1], event_id: row[0], eligible_events: 1,
        metrics: [{ ...row[2], observed_events: 1, excluded_events: 0, suppressed_events: 0 }] }];
      if (!args.page.cursor) reply.data.next_cursor = 'next';
    }
  } });
  const discovered = await discover(client);
  assert.equal(discovered.dictionary, '# Dizionario fixture');
  assert.deepEqual(discovered.organizations.map(({ id }) => id), [1, 2]);
  const found = discovered.metrics.find(({ code }) => code === receipts.code);
  assert.equal(found.formula, receipts.formula);
  assert.equal(found.numeratorDefinition, 'Ingressi confermati');
  assert.equal(found.unit, 'percent');
  const dataset = await collect(client, plan());
  assert.equal(validateDataset(dataset, plan()).valid, true);
  assert.deepEqual(dataset.observations.map(({ value, eventId }) => [value, eventId]), [[30, 38], [80, 63]]);
  assert.equal(selected(client, 'get_metric_series').filter((call) => call.metric_codes).length, 2);
  assert.equal(selected(client, 'list_events').length, 0);
  const calculations = [{ id: 'weighted-new', op: 'aggregate', metric: found.code, orgId: 1 }];
  const analysis = analyze(dataset, calculations);
  const result = analysis.results[0];
  assert.equal(result.status, 'published');
  assert.equal(result.value, (28 / 60) * 100);
  const type = found.unit === 'percent' ? 'line' : 'bar';
  const outDir = await mkdtemp(join(tmpdir(), 'abx-studio-new-code-'));
  const file = join(outDir, 'report.html');
  try {
    const spec = { schemaVersion: 'abx-studio-report/1', title: 'Indicatore da un nuovo dominio', sections: [{ title: 'Misura osservata', blocks: [
      { type: 'narrative', kind: 'evidence', text: `Il rapporto osservato è {{${result.id}}}.` },
      { type, title: found.formula, series: [{ label: found.numeratorDefinition,
        points: dataset.observations.map((observation) => ({ label: observation.period.from, ref: observation.id })) }] },
    ] }] };
    const rendered = await renderReport({ spec, dataset, analysis, calculations, outDir, formats: ['html'] });
    assert.deepEqual(rendered.files, ['report.html']);
    assert.equal(rendered.qa.automatic, 'pass');
    const html = await readFile(file, 'utf8');
    const citation = html.match(/<strong>46,6666667 %<\/strong><a class="ref" href="#([^"<>]+)"/)?.[1];
    assert.ok(citation);
    const rowStart = html.indexOf(`<tr id="${citation}">`);
    assert.ok(rowStart >= 0 && html.slice(rowStart, html.indexOf('</tr>', rowStart)).includes(result.id));
    assert.ok(html.includes('future_aggregate') && html.includes(found.formula));
  } finally {
    await rm(file, { force: true });
    await rmdir(outDir);
  }
});

test('uses disjoint calendar windows with whole month boundaries and explicit missing data', async () => {
  const period = { from: '2024-12-19', to: '2025-06-23' };
  assert.deepEqual(splitPeriods(period, 'month'), [
    { from: '2024-12-19', to: '2025-03-01' }, { from: '2025-03-01', to: '2025-05-01' }, { from: '2025-05-01', to: '2025-06-23' },
  ]);
  assert.equal(splitPeriods({ from: '2024-02-29', to: '2024-05-30' }).length, 2);
  assert.throws(() => splitPeriods({ from: '2025-02-29', to: '2025-05-30' }), { code: 'invalid_report_period' });
  const client = mock();
  const dataset = await collect(client, plan({ period, grain: 'month', metrics: [receipts.code, 'future.not_present'] }));
  assert.equal(dataset.observations.length, 7);
  assert.ok(dataset.observations.every((row) => row.status === 'missing' && row.value === undefined));
  assert.deepEqual(dataset.observations.at(-1).period, { from: '2025-06-01', to: '2025-06-23' });
  assert.ok(dataset.limitations.some((line) => line.includes('future.not_present')));
  assert.deepEqual(selected(client, 'get_metric_series').filter((args) => args.metric_codes).map((args) => args.periodo), splitPeriods(period, 'month'));
});

test('preserves suppression, non-aggregability and missing source states without adding zeros', async () => {
  const client = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes) {
      reply.data.buckets = [{ bucket: '2025-01', eligible_events: 1, metrics: [
        { code: receipts.code, status: 'suppressed', value: null, reason: 'contains_suppressed_event', suppressed_events: 1 },
        { code: uniqueVisitors.code, status: 'not_aggregable', value: null, reason: 'cross_event_identity_deduplication_required' },
      ] }];
    }
  } });
  const dataset = await collect(client, plan({ grain: 'month', metrics: [receipts.code, uniqueVisitors.code] }));
  assert.deepEqual(dataset.observations.map(({ status, value }) => [status, value]), [['suppressed', undefined], ['not_aggregable', undefined]]);
  const injected = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes) {
      reply.data.buckets = [{ bucket: '2025-01', metrics: [{ code: receipts.code, status: 'suppressed', numerator: 4 }] }];
    }
  } });
  await assert.rejects(collect(injected, plan({ grain: 'month' })), { code: 'nonpublishable_mcp_value' });
});

test('backs off an oversized event page and uses its civil day across the Rome DST change', async () => {
  const client = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes) {
      if (args.page.limit > 10) return { structuredContent: { ...reply, error: 'response_limit' }, isError: true };
      reply.data.buckets = [{ bucket: '2025-03-30T22:30:00Z', event_id: 38, eligible_events: 1, metrics: [value()] }];
    }
  } });
  const dataset = await collect(client, plan({ period: { from: '2025-03-01', to: '2025-04-01' } }));
  assert.deepEqual(dataset.observations[0].period, { from: '2025-03-31', to: '2025-04-01' });
  assert.deepEqual(selected(client, 'get_metric_series').filter((args) => args.metric_codes).map((args) => args.page.limit), [25, 12, 6]);
});

test('uses the core definition version when the snapshot has no Analytics registry', async () => {
  const client = mock({ mutate({ reply }) {
    delete reply.analytics_schema_version;
    delete reply.analytics_metric_definition_version;
    reply.metric_definition_version = 'abx-founder-1';
    reply.snapshot_profile = 'legacy_unclassified';
  } });
  const dataset = await collect(client, plan());
  assert.equal(dataset.registryVersion, 'abx-founder-1');
  assert.equal(dataset.synthetic, false);
  assert.equal(dataset.observations.length, 0);
  assert.equal(validateDataset(dataset, plan()).valid, true);
  assert.ok(dataset.limitations.some((line) => line.includes('assente dal registro')));
  assert.equal(selected(client, 'get_metric_series').length, 0);
});

test('uses event scope and approval coverage, retaining only requested approved KPI rows', async () => {
  const client = mock();
  const input = plan({ eventIds: [38], approvedMetrics: ['approved.visitors'], includeCoverage: true });
  const dataset = await collect(client, input);
  assert.equal(validateDataset(dataset, input).valid, true);
  assert.deepEqual(dataset.coverage[0].analytics, { published: 1, suppressed: 1, unavailable: 0 });
  assert.deepEqual(dataset.observations.map(({ metric, kind, value }) => [metric, kind, value]), [
    [receipts.code, 'materialized', 30], ['approved.3.original.visitors', 'approved', 37],
  ]);
  assert.equal(selected(client, 'get_report_snapshot').length, 1);
  assert.ok(selected(client, 'get_report_snapshot').every((args) => args.org_id === 1 && args.event_id === 38));
  const missing = mock({ mutate({ name, reply }) {
    if (name === 'get_report_coverage') reply.data.events[0].reports[0].status = 'missing';
  } });
  const filtered = await collect(missing, input);
  assert.equal(selected(missing, 'get_report_snapshot').length, 0);
  assert.equal(filtered.observations.length, 1);
  assert.ok(filtered.limitations.some((line) => line.includes('38: missing')));
});

test('drops the first run on a generation change, including a stale cursor error', async () => {
  const mutate = ({ name, args, reply, listing }) => {
    if (name === 'get_metric_series' && args.metric_codes) {
      if (args.page.cursor && listing === 1) {
        return { structuredContent: { ...reply, snapshot_generation_id: 'generation-b', data: undefined, error: 'invalid_input' }, isError: true };
      }
      reply.data.buckets = [{ bucket: '2025-01-11T18:00:00Z', event_id: listing === 1 ? 35 : 49, metrics: [value()] }];
      if (listing === 1) reply.data.next_cursor = 'different-generation';
    }
  };
  const client = mock({ generations: ['generation-a', 'generation-b'], mutate });
  const dataset = await collect(client, plan());
  assert.equal(dataset.generation, 'generation-b');
  assert.deepEqual(dataset.observations.map(({ eventId }) => eventId), [49]);
  assert.ok(dataset.observations.every(({ generation }) => generation === 'generation-b'));
  const locked = mock({ generations: ['generation-a', 'generation-b'], mutate });
  await assert.rejects(collect(locked, plan({ expectedGeneration: 'generation-a' })), { code: 'snapshot_generation_changed' });
  assert.equal(locked.calls.filter(({ method }) => method === 'tools/list').length, 1);
});

test('retries temporary tool errors once, rejects permanent and scope errors', async () => {
  let attempts = 0;
  const client = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes && ++attempts === 1) {
      return { structuredContent: { ...reply, scope: {}, error: 'temporarily_unavailable' }, isError: true };
    }
  } });
  await collect(client, plan());
  assert.equal(attempts, 2);
  const failed = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes) return { structuredContent: { ...reply, error: 'snapshot_query_failed' }, isError: true };
  } });
  await assert.rejects(collect(failed, plan()), { code: 'snapshot_query_failed' });
  assert.equal(selected(failed, 'get_metric_series').length, 2); // probe and one actual collection attempt
  const badScope = mock({ mutate({ name, args, reply }) {
    if (name === 'get_metric_series' && args.metric_codes) reply.scope.org_id = 2;
  } });
  await assert.rejects(collect(badScope, plan()), { code: 'unexpected_mcp_scope' });
});

test('replay adapter reproduces exact projected calls without credentials', async () => {
  const original = mock();
  const entries = [];
  const capture = { async request(method, params) {
    const result = await original.request(method, params);
    entries.push({ method, params, result });
    return result;
  } };
  const input = plan({ eventIds: [38], includeCoverage: true });
  const first = await collect(capture, input);
  const replay = replayClient(entries);
  assert.deepEqual(await collect(replay, input), first);
  await assert.rejects(replay.request('tools/list', {}), { code: 'mcp_replay_response_missing' });
});

const childProgram = `
  import { createInterface } from 'node:readline';
  let ready = false;
  const write = data => console.log(JSON.stringify({ jsonrpc: '2.0', ...data }));
  for await (const line of createInterface({ input: process.stdin })) {
    const message = JSON.parse(line);
    if (message.method === 'initialize') write({ id: message.id, result: { protocolVersion: message.params.protocolVersion,
      capabilities: { tools: {} }, serverInfo: { name: 'arenaboostx-founder' } } });
    if (message.method === 'notifications/initialized') ready = true;
    if (message.method === 'tools/list') write({ id: message.id, result: { ready } });
  }`;

test('stdio initializes the MCP client and applies a bounded request timeout', async () => {
  const client = await openStdio({ command: process.execPath, args: ['--input-type=module', '-e', childProgram], timeoutMs: 1200 });
  try {
    assert.deepEqual(await client.request('tools/list', {}), { ready: true });
    await assert.rejects(client.request('tools/call', { name: 'list_organizations' }), { code: 'mcp_timeout' });
    assert.throws(() => client.request('resources/read', {}), { code: 'mcp_resource_capability_unavailable' });
    assert.throws(() => client.request('sampling/createMessage', {}), { code: 'unsupported_mcp_method' });
  } finally {
    await client.close();
  }
});
