import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { analyze, validateAnalysis } from '../src/analysis.mjs';
import { formatValue } from '../src/charts.mjs';
import { assertDataset, validateDataset } from '../src/validate.mjs';

const generation = 'generation-analytics-a';
const window = { from: '2026-01-01', to: '2026-05-01' };
const sum = {
  code: 'mvp.ballots', description: 'Schede MVP salvate', method: 'stored_ballots', version: '1',
  unit: 'count', population: 'Schede valide', source: 'votes', aggregation: 'sum',
};
const weighted = {
  code: 'acquisition.managed_qr_conversion', description: 'Conversione aperture registrate',
  method: 'managed_qr_arrivals', version: '1', unit: 'percent', population: 'Aperture gestite',
  source: 'matchday_qr_arrivals', aggregation: 'weighted_ratio',
};
const unique = {
  code: 'mvp.observed_unique_voters', description: 'Votanti osservati per gara',
  method: 'direct_verified_vote_profiles', version: '1', unit: 'count', population: 'Profili verificati della gara',
  source: 'votes', aggregation: 'event_only',
};

function day(n) {
  return '2026-01-' + String(n).padStart(2, '0');
}

function observation(metric, n, values, fields = {}) {
  const { code, unit, version, method, population, source } = metric;
  return { id: code + ':' + n, generation, kind: 'materialized', status: 'published', metric: code,
    unit, version, method, population, source, tool: 'get_metric_series', orgId: 1, eventId: 100 + n,
    period: { from: day(n), to: day(n + 1) }, ...values, ...fields };
}

function dataset(metrics, observations) {
  return { schemaVersion: 'abx-studio-dataset/1', generation, registryVersion: 'abx-analytics-2a.2',
    sourceProfile: 'synthetic_fixture', synthetic: true, period: window, organizations: [
      { id: 1, name: 'Volleì Studio Nord', slug: 'vollei-studio-nord' },
      { id: 2, name: 'Arena Studio Sud' },
    ], metrics, observations, coverage: [], limitations: [] };
}

function issue(input, code, plan) {
  const validation = validateDataset(input, plan);
  assert.equal(validation.valid, false);
  assert.ok(validation.errors.some((entry) => entry.code === code));
}

test('adds measured event hours, preserves partial coverage and renders the unit', () => {
  const hours = { ...sum, code: 'engagement.measured_active_hours', unit: 'hours', source: 'engagement_report_signals' };
  const one = observation(hours, 1, { value: 0.25 }, { status: 'partial' });
  const two = observation(hours, 2, { value: 0.5 }, { status: 'partial' });
  const plan = [{ id: 'active-hours', op: 'aggregate', metric: hours.code, orgId: 1 }];
  const result = analyze(dataset([hours], [one, two]), plan).results[0];
  assert.equal(result.value, 0.75);
  assert.equal(result.status, 'partial');
  assert.equal(formatValue(result.value, 'hours', 'it'), '0,75 h');
  issue(dataset([hours], [{ ...one, value: -1 }]), 'invalid_value');
  const protectedCell = observation(hours, 2, {}, { status: 'suppressed' });
  assert.equal(analyze(dataset([hours], [one, protectedCell]), plan).results[0].status, 'suppressed');
});

test('dataset zero, missing, source version, privacy and cross-reference validation', async () => {
  const zero = observation(sum, 1, { value: 0 });
  const absent = observation(sum, 2, {}, { status: 'missing' });
  const input = dataset([sum], [zero, absent]);
  const plan = { organizations: ['*'], period: window, metrics: [sum.code] };
  assert.equal(assertDataset(input, plan).observations[0].value, 0);
  assert.equal(Object.hasOwn(absent, 'value'), false);
  assert.equal(validateDataset(input).warnings[0].code, 'incomplete_coverage');
  assert.equal(validateDataset({ ...input, organizations: [input.organizations[0]] },
    { ...plan, organizations: ['vollei'] }).valid, true);
  issue(input, 'plan_organization_mismatch', { ...plan, organizations: [1] });
  issue({ ...input, observations: [zero, { ...absent, value: 0 }] }, 'protected_components');
  issue({ ...input, observations: [zero, { ...absent, generation: 'foreign' }] }, 'mixed_generation');
  issue({ ...input, observations: [{ ...zero, method: 'browser_estimate' }] }, 'incompatible_definition');
  issue({ ...input, observations: [{ ...zero, orgId: 17 }] }, 'invalid_organization_scope');
  issue({ ...input, observations: [zero, { ...zero, id: 'other' }] }, 'duplicate_observation');
  issue({ ...input, observations: [{ ...zero, period: { from: '2026-02-29', to: '2026-03-01' } }] }, 'invalid_period');
  issue({ ...input, observations: [{ ...zero, personalId: 'private' }] }, 'unexpected_field');
  issue({ ...input, limitations: ['Contatto persona@example.invalid'] }, 'unsafe_text');
  issue({ ...input, observations: [{ ...zero, coverage: { suppressedEvents: 1 } }] }, 'protected_components');
  const schema = JSON.parse(await readFile(new URL('../contracts/dataset.schema.json', import.meta.url), 'utf8'));
  assert.equal(schema.properties.schemaVersion.const, input.schemaVersion);
  assert.equal(schema.$defs.observation.additionalProperties, false);
});

test('same-day events are distinct and monthly/event overlap is rejected', () => {
  const first = observation(sum, 1, { value: 31 });
  const second = { ...first, id: 'another-event', eventId: 300, value: 47 };
  const month = { ...first, id: 'month', period: { from: '2026-01-01', to: '2026-02-01' } };
  delete month.eventId;
  assert.equal(validateDataset(dataset([sum], [first, second])).valid, true);
  issue(dataset([sum], [first, month]), 'overlapping_buckets');
  const secondMonth = { ...month, id: 'second-month', period: { from: '2026-01-15', to: '2026-03-01' } };
  issue(dataset([sum], [month, secondMonth]), 'overlapping_buckets');
});

test('weighted aggregation and percentage-point and relative comparisons', () => {
  const rows = [
    observation(weighted, 1, { value: 50, numerator: 10, denominator: 20 }),
    observation(weighted, 2, { value: 42, numerator: 21, denominator: 50 }, { status: 'partial' }),
  ];
  const input = dataset([weighted], rows);
  const ids = rows.map(({ id }) => id);
  const requests = [
    { id: 'overall', metric: weighted.code, op: 'aggregate' },
    { id: 'weighted-mean', metric: weighted.code, op: 'mean' },
    { id: 'pp', metric: weighted.code, op: 'percentage_points', ids },
    { id: 'relative', metric: weighted.code, op: 'percent_change', ids },
  ];
  const report = analyze(input, requests);
  assert.equal(report.results[0].value, (31 / 70) * 100);
  assert.equal(report.results[0].numerator, 31);
  assert.equal(report.results[0].denominator, 70);
  assert.equal(report.results[1].value, report.results[0].value);
  assert.equal(report.results[1].status, 'partial');
  assert.equal(report.results[2].value, -8);
  assert.equal(report.results[2].unit, 'percentage_points');
  assert.equal(report.results[3].value, -16);
  assert.deepEqual(report.results[3].inputIds, ids);
  assert.equal(validateAnalysis(input, requests, report).valid, true);
  report.results[0].value = 46;
  assert.equal(validateAnalysis(input, requests, report).valid, false);
  issue(dataset([weighted], [{ ...rows[0], denominator: 0 }]), 'invalid_components');
  issue(dataset([weighted], [{ ...rows[0], value: 55 }]), 'incoherent_ratio');
});

test('unavailable values, suppressed components and event-only uniques cannot be rolled up', () => {
  const rows = [
    observation(sum, 1, { value: 120 }),
    observation(sum, 2, {}, { status: 'suppressed' }),
    observation(unique, 1, { value: 20 }),
    observation(unique, 2, { value: 33 }),
  ];
  const input = dataset([sum, unique], rows);
  const report = analyze(input, [
    { id: 'partial-ballots', metric: sum.code, op: 'aggregate' },
    { id: 'all-unique', metric: unique.code, op: 'aggregate' },
    { id: 'availability', metric: sum.code, op: 'coverage' },
    { id: 'no-such-metric', metric: 'engagement.future', op: 'aggregate' },
    { id: 'distribution-private', metric: sum.code, op: 'distribution' },
  ]);
  assert.equal(report.results[0].status, 'suppressed');
  assert.equal(report.results[1].status, 'not_aggregable');
  assert.equal(report.results[2].rows.find(({ label }) => label === 'suppressed').value, 1);
  assert.equal(report.results[3].status, 'missing');
  assert.equal(report.results[4].status, 'suppressed');
  for (const result of [report.results[0], report.results[1], report.results[3], report.results[4]]) {
    assert.ok(!('value' in result));
    assert.ok(!('numerator' in result));
    assert.ok(!('denominator' in result));
  }
  const absent = dataset([sum], [rows[0], { ...rows[1], status: 'missing' }]);
  const [unavailable, descriptive] = analyze(absent, [
    { id: 'sum-with-gap', metric: sum.code, op: 'aggregate' },
    { id: 'mean-observed', metric: sum.code, op: 'mean' },
  ]).results;
  assert.equal(unavailable.status, 'missing');
  assert.equal(descriptive.status, 'partial');
  assert.equal(descriptive.value, 120);
});

test('descriptive statistics, trend, comparison and anomaly use deterministic evidence', () => {
  const rows = [10, 10, 20, 20, 30, 30, 100].map((value, i) => observation(sum, i + 1, { value }));
  const input = dataset([sum], rows);
  const requests = [
    { id: 'median', op: 'median' },
    { id: 'p25', op: 'percentile', p: 25 },
    { id: 'min', op: 'min' },
    { id: 'max', op: 'max' },
    { id: 'sd', op: 'stddev', ids: [rows[1].id, rows[2].id] },
    { id: 'trend', op: 'trend', ids: [rows[1].id, rows[2].id] },
    { id: 'rank', op: 'rank' },
    { id: 'dist', op: 'distribution', bins: 2 },
    { id: 'outlier', op: 'anomalies' },
    { id: 'groups', op: 'difference', baseline: { ids: [rows[0].id, rows[1].id] },
      current: { ids: [rows[3].id, rows[4].id] } },
  ].map((request) => ({ ...request, metric: sum.code }));
  const result = analyze(input, requests);
  assert.deepEqual(result.results.slice(0, 4).map(({ value }) => value), [20, 15, 10, 100]);
  assert.equal(result.results[4].value, Math.sqrt(50));
  assert.equal(result.results[5].value, 10);
  assert.equal(result.results[5].unit, 'count/day');
  assert.deepEqual(result.results[6].rows.map(({ position }) => position), [1, 2, 2, 4, 4, 6, 6]);
  assert.deepEqual(result.results[7].rows.map(({ value, from, to }) => [value, from, to]), [[6, 10, 55], [1, 55, 100]]);
  assert.deepEqual(result.results[8].rows.flatMap(({ inputIds }) => inputIds), [rows[6].id]);
  assert.equal(result.results[9].value, 30);
});

test('invalid selectors and conflicting evidence IDs fail without blocking siblings', () => {
  const first = observation(sum, 1, { value: 0 });
  const second = observation(sum, 2, { value: 20 });
  const input = dataset([sum], [first, second]);
  const report = analyze(input, [
    { id: first.id, metric: sum.code, op: 'aggregate' },
    { id: 'ratio-zero', metric: sum.code, op: 'percent_change', ids: [first.id, second.id] },
    { id: 'wrong-reference', metric: sum.code, op: 'rank', ids: ['absent'] },
    { id: 'sibling-ok', metric: sum.code, op: 'aggregate' },
  ]);
  assert.equal(report.findings.length, 3);
  assert.equal(report.results[0].reason, 'non_positive_baseline');
  assert.equal(report.results[1].reason, 'invalid_selection');
  assert.equal(report.results[2].value, 20);
});

test('a future metric needs only a compatible, self-described aggregation contract', () => {
  const future = { ...weighted, code: 'future.profile_completion_ratio', description: 'Synthetic future ratio',
    method: 'future_pilot', population: 'Eligible operations', version: '7', source: 'future_fixture' };
  const input = dataset([future], [
    observation(future, 1, { value: 75, numerator: 30, denominator: 40 }),
    observation(future, 2, { value: 25, numerator: 60, denominator: 240 }),
  ]);
  const requests = [{ id: 'future-result', metric: future.code, op: 'aggregate' }];
  const result = analyze(input, requests).results[0];
  assert.equal(result.value, (90 / 280) * 100);
  assert.equal(result.denominator, 280);
  assert.equal(result.unit, 'percent');
});

test('approved KPI cells remain visible without granting comparability to their populations', () => {
  const metric = { ...weighted, code: 'approved.3.executive.active_participation',
    method: 'approved_report_snapshot', version: '3', aggregation: 'event_only' };
  const first = observation(metric, 1, {
    value: 33.3, numerator: 20, denominator: 60,
  }, { kind: 'approved', tool: 'get_report_snapshot' });
  const second = observation(metric, 2, {
    value: 62.5, numerator: 50, denominator: 80,
  }, { kind: 'approved', tool: 'get_report_snapshot' });
  const input = dataset([metric], [first, second]);
  const plan = { approvedMetrics: ['active_participation'], organizations: ['*'], period: window, metrics: [] };
  assert.equal(validateDataset(input, plan).valid, true);
  issue(input, 'plan_metric_mismatch', { ...plan, approvedMetrics: ['event_retention'] });
  const requests = [{ id: 'approval-pp', op: 'percentage_points', metric: metric.code,
    ids: [first.id, second.id] }];
  const [result] = analyze(input, requests).results;
  assert.equal(result.reason, 'approved_population_not_certified');
  assert.ok(!('value' in result));
});
