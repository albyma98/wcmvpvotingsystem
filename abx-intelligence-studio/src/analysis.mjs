import { isDeepStrictEqual } from 'node:util';
import { assertDataset, containsPeriod, hasValue, isIdentifier, isPeriod, isRecord, overlapsPeriod } from './validate.mjs';

const schemaVersion = 'abx-studio-analysis/1';
const dayMillis = 86_400_000;
const maxCalculations = 100;
const maxInputs = 10000;
const comparisons = new Set(['difference', 'percent_change', 'percentage_points']);
const scalarOps = new Set(['count', 'mean', 'median', 'min', 'max', 'stddev', 'percentile']);
const operations = new Set([
  ...comparisons, ...scalarOps, 'aggregate', 'trend', 'rank', 'distribution', 'anomalies', 'coverage',
]);

function sum(values) {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function mean(values) {
  return sum(values) / values.length;
}

function deviation(values) {
  const center = mean(values);
  return Math.sqrt(sum(values.map((value) => (value - center) ** 2)) / (values.length - 1));
}

// Linear interpolation at (N-1)*p, for the empirical distribution of published cells.
function percentile(values, p) {
  const sorted = values.slice().sort((first, second) => first - second);
  const index = (sorted.length - 1) * p / 100;
  const lower = Math.floor(index);
  return sorted[lower] + (index - lower) * (sorted[Math.ceil(index)] - sorted[lower]);
}

function reject(base, status, reason, description) {
  return { ...base, status, reason, detail: description };
}

function numeric(base, value, status, detail, extra = {}) {
  if (!Number.isFinite(value) || Object.values(extra).some((component) => !Number.isFinite(component)) ||
    (base.unit === 'count' && !Number.isSafeInteger(value) &&
      ['aggregate', 'difference', 'count'].includes(base.op))) {
    return reject(base, 'not_aggregable', 'numeric_overflow', 'Il risultato supera la rappresentazione numerica verificabile.');
  }
  return { ...base, status, value: value === 0 ? 0 : value, detail, ...extra };
}

function select(context, selector, metric) {
  const keys = ['ids', 'orgId', 'period'];
  if (!isRecord(selector) || Object.keys(selector).some((key) => !keys.includes(key))) return null;
  if (selector.orgId !== undefined && !context.organizations.has(selector.orgId)) return null;
  if (selector.period !== undefined &&
    (!isPeriod(selector.period) || !containsPeriod(context.period, selector.period))) return null;
  let rows = context.byMetric.get(metric) ?? [];
  if (selector.ids !== undefined) {
    const ids = selector.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > maxInputs ||
      ids.some((id) => !isIdentifier(id)) || new Set(ids).size !== ids.length) return null;
    rows = ids.map((id) => context.byId.get(id));
    if (rows.some((row) => row?.metric !== metric)) return null;
  }
  if (selector.orgId !== undefined) rows = rows.filter((row) => row.orgId === selector.orgId);
  if (selector.period) {
    const colliding = rows.filter((row) => overlapsPeriod(selector.period, row.period));
    if (colliding.some((row) => !containsPeriod(selector.period, row.period))) return null;
    rows = colliding;
  }
  if ((selector.ids && rows.length !== selector.ids.length) || rows.length > maxInputs) return null;
  return rows;
}

function evidenceCoverage(rows) {
  const counts = { published: 0, partial: 0, missing: 0, suppressed: 0, not_aggregable: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

function sameCoherence(rows) {
  const first = rows[0];
  return rows.every((row) => row.kind === first.kind &&
    (row.eventId === undefined) === (first.eventId === undefined));
}

function guards(base, rows, { subset = false } = {}) {
  if (!rows.length) return reject(base, 'missing', 'no_observations', 'Nessuna osservazione nella selezione.');
  if (!sameCoherence(rows)) {
    return reject(base, 'not_aggregable', 'mixed_basis', 'La selezione mescola natura del dato o granularità.');
  }
  if (rows.some((row) => row.status === 'suppressed')) {
    return reject(base, 'suppressed', 'contains_suppression', 'Il calcolo include almeno una cella protetta.');
  }
  if (rows.some((row) => row.status === 'not_aggregable')) {
    return reject(base, 'not_aggregable', 'upstream_not_aggregable', 'La definizione a monte vieta l’aggregazione della selezione.');
  }
  if (rows.length > 1 && rows[0].kind === 'approved') {
    return reject(base, 'not_aggregable', 'approved_population_not_certified',
      'Le revisioni approvate espongono valori per gara senza attestare una popolazione confrontabile.');
  }
  if (!rows.some(hasValue)) {
    return reject(base, 'missing', 'no_numeric_observations', 'Nessuna misura pubblicabile nella selezione.');
  }
  if (!subset && rows.some((row) => !hasValue(row))) {
    return reject(base, 'missing', 'incomplete_selection', 'Un totale o confronto richiede tutte le celle della selezione.');
  }
  return null;
}

function statusOf(rows) {
  return rows.some((row) => row.status !== 'published') ? 'partial' : 'published';
}

function pickPublished(rows) {
  return rows.filter(hasValue);
}

function aggregate(base, rows, metric) {
  const failure = guards(base, rows);
  if (failure) return failure;
  if (new Set(rows.map((row) => row.orgId)).size !== 1) {
    return reject(base, 'not_aggregable', 'multiple_organizations', 'Calcolare un aggregato distinto per ogni società.');
  }
  const rule = metric.aggregation;
  if (rule !== 'sum' && rule !== 'weighted_ratio') {
    return reject(base, 'not_aggregable', 'unsupported_aggregation', 'Il registro non autorizza una somma o un rapporto pesato per questa definizione.');
  }
  const status = statusOf(rows);
  if (rule === 'sum') {
    if (metric.unit === 'percent') {
      return reject(base, 'not_aggregable', 'percent_sum', 'Un totale di quote percentuali richiede componenti compatibili.');
    }
    return numeric(base, sum(rows.map((row) => row.value)), status, 'Somma delle celle disgiunte secondo il registro.');
  }
  const numerator = sum(rows.map((row) => row.numerator));
  const denominator = sum(rows.map((row) => row.denominator));
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator <= 0 ||
    (metric.unit === 'percent' && numerator > denominator)) {
    return reject(base, 'not_aggregable', 'incompatible_weights', 'Componenti o pesi pubblicabili insufficienti per il rapporto.');
  }
  const scale = metric.unit === 'percent' ? 100 : 1;
  return numeric(base, scale * (numerator / denominator), status,
    'Rapporto tra somme di numeratori e denominatori compatibili.', { numerator, denominator });
}

function comparisonValue(base, group, metric) {
  const failure = guards(base, group);
  if (failure) return failure;
  if (group.length > 1) return aggregate(base, group, metric);
  return { status: group[0].status, value: group[0].value };
}

function samePeriod(first, second) {
  return first.from === second.from && first.to === second.to;
}

function temporalEnvelope(rows) {
  const from = rows.map((row) => row.period.from).sort()[0];
  const to = rows.map((row) => row.period.to).sort().at(-1);
  return { from, to };
}

function compare(base, metric, baseline, current) {
  const rows = [...baseline, ...current];
  const mismatch = guards(base, rows);
  if (mismatch) return mismatch;
  const firstOrgs = new Set(baseline.map((row) => row.orgId));
  const nextOrgs = new Set(current.map((row) => row.orgId));
  if (!baseline.length || !current.length || firstOrgs.size !== 1 || nextOrgs.size !== 1) {
    return reject(base, 'not_aggregable', 'invalid_comparison_groups', 'Il confronto richiede una società per gruppo.');
  }
  const firstPeriod = temporalEnvelope(baseline);
  const nextPeriod = temporalEnvelope(current);
  const sameOrg = baseline[0].orgId === current[0].orgId;
  const singleEvents = baseline.length === 1 && current.length === 1 && baseline[0].eventId !== undefined;
  const overlap = sameOrg && overlapsPeriod(firstPeriod, nextPeriod);
  if (new Set(rows.map((row) => row.id)).size !== rows.length ||
    (!singleEvents && (overlap || (!sameOrg && !samePeriod(firstPeriod, nextPeriod))))) {
    return reject(base, 'not_aggregable', 'incompatible_comparison_periods',
      'Usare gare distinte, periodi disgiunti per la stessa società o lo stesso periodo per società diverse.');
  }
  const earlier = comparisonValue(base, baseline, metric);
  const later = comparisonValue(base, current, metric);
  if (!Object.hasOwn(earlier, 'value')) return earlier;
  if (!Object.hasOwn(later, 'value')) return later;
  const status = statusOf(rows);
  const delta = later.value - earlier.value;
  if (base.op === 'percentage_points') {
    if (metric.unit !== 'percent') {
      return reject(base, 'not_aggregable', 'percent_unit_required', 'I punti percentuali richiedono valori in percentuale.');
    }
    return numeric({ ...base, unit: 'percentage_points' }, delta, status, 'Differenza fra valori percentuali comparabili.');
  }
  if (base.op === 'percent_change') {
    if (earlier.value <= 0) {
      return reject(base, 'not_aggregable', 'non_positive_baseline', 'La variazione relativa richiede una base strettamente positiva.');
    }
    return numeric({ ...base, unit: 'percent' }, (delta / earlier.value) * 100, status,
      'Differenza divisa per la base positiva, moltiplicata per 100.');
  }
  return numeric(base, delta, status, 'Differenza assoluta, secondo valore meno il primo.');
}

function scalar(base, rows, calculation, metric) {
  if (base.op === 'mean' && metric.aggregation === 'weighted_ratio') return aggregate(base, rows, metric);
  const failure = guards(base, rows, { subset: true });
  if (failure) return failure;
  const values = pickPublished(rows).map((row) => row.value);
  const status = statusOf(rows);
  const descriptive = 'Statistica descrittiva sulle celle pubblicabili, con una osservazione per cella.';
  switch (base.op) {
    case 'count':
      return numeric({ ...base, unit: 'count' }, values.length, status, 'Numero di celle con valore pubblicabile.');
    case 'mean':
      if (metric.unit === 'percent') {
        return reject(base, 'not_aggregable', 'weighted_policy_required', 'Il registro non dichiara come pesare la percentuale.');
      }
      return numeric(base, mean(values), status, descriptive);
    case 'median':
      return numeric(base, percentile(values, 50), status, descriptive);
    case 'min':
      return numeric(base, Math.min(...values), status, descriptive);
    case 'max':
      return numeric(base, Math.max(...values), status, descriptive);
    case 'stddev':
      if (values.length < 2) return reject(base, 'missing', 'too_few_observations', 'La deviazione campionaria richiede almeno due celle.');
      return numeric(base, deviation(values), status, 'Deviazione standard campionaria, con divisore N−1.');
    case 'percentile':
      if (!Number.isFinite(calculation.p) || calculation.p < 0 || calculation.p > 100) {
        return reject(base, 'not_aggregable', 'invalid_percentile', 'Indicare un percentile tra zero e cento.');
      }
      return numeric(base, percentile(values, calculation.p), status, 'Percentile interpolato delle celle pubblicabili.');
    default:
      return reject(base, 'not_aggregable', 'unknown_operation', 'Operazione non supportata.');
  }
}

function trend(base, rows) {
  if (new Set(rows.map((row) => row.orgId)).size !== 1) {
    return reject(base, 'not_aggregable', 'mixed_organizations', 'La tendenza temporale deve riferirsi a una sola società.');
  }
  const observations = pickPublished(rows);
  const start = Math.min(...observations.map((observation) => Date.parse(observation.period.from)));
  const xs = observations.map((observation) => (Date.parse(observation.period.from) - start) / dayMillis);
  const ys = observations.map((observation) => observation.value);
  const centerX = mean(xs);
  const centerY = mean(ys);
  const denominator = sum(xs.map((x) => (x - centerX) ** 2));
  if (denominator === 0) return reject(base, 'missing', 'too_few_distinct_dates', 'Servono almeno due date distinte.');
  const numerator = sum(xs.map((x, index) => (x - centerX) * (ys[index] - centerY)));
  return numeric({ ...base, unit: base.unit + '/day' }, numerator / denominator, statusOf(rows),
    'Pendenza descrittiva dei minimi quadrati sulle celle pubblicabili, per giorno civile.');
}

function rank(base, rows) {
  const observations = pickPublished(rows);
  const first = observations[0];
  if (first.eventId === undefined && observations.some((row) => !samePeriod(first.period, row.period))) {
    return reject(base, 'not_aggregable', 'incompatible_ranking_periods', 'Il ranking richiede gare comparabili o bucket dello stesso periodo.');
  }
  const sorted = observations.sort((left, right) => (right.value - left.value) || left.id.localeCompare(right.id));
  let position = 1;
  const ranked = sorted.map((row, i) => {
    if (i > 0 && row.value < sorted[i - 1].value) position = i + 1;
    return { position, label: row.id, value: row.value, inputIds: [row.id] };
  });
  return { ...base, status: statusOf(rows), detail: 'Ordinamento delle celle pubblicabili. Le parità condividono la posizione.', rows: ranked };
}

function distribution(base, rows, bins) {
  if (bins !== undefined && (!Number.isSafeInteger(bins) || bins < 2 || bins > 20)) {
    return reject(base, 'not_aggregable', 'invalid_bins', 'Specificare tra due e venti intervalli.');
  }
  const observations = pickPublished(rows);
  const min = Math.min(...observations.map((row) => row.value));
  const max = Math.max(...observations.map((row) => row.value));
  const size = min === max ? 1 : (bins ?? Math.min(20, Math.max(2, Math.ceil(Math.sqrt(observations.length)))));
  const width = (max - min) / size;
  if (!Number.isFinite(width) || (min !== max && width === 0)) {
    return reject(base, 'not_aggregable', 'invalid_distribution_range', 'Intervalli numerici non rappresentabili.');
  }
  const intervals = Array.from({ length: size }, (_, i) => ({
    label: 'intervallo-' + (i + 1), value: 0, inputIds: [],
    from: min + i * width, to: i === size - 1 ? max : min + (i + 1) * width,
  }));
  for (const row of observations) {
    const index = width === 0 ? 0 : Math.min(size - 1, Math.floor((row.value - min) / width));
    intervals[index].inputIds.push(row.id);
    intervals[index].value += 1;
  }
  return { ...base, unit: 'count', observationUnit: base.unit, status: statusOf(rows),
    detail: 'Frequenze delle celle pubblicabili. Intervalli chiusi a sinistra e ultimo intervallo chiuso a destra.',
    rows: intervals };
}

function anomalies(base, rows) {
  const observations = pickPublished(rows);
  if (new Set(observations.map((row) => row.orgId)).size !== 1) {
    return reject(base, 'not_aggregable', 'mixed_organizations', 'Le anomalie vanno valutate all’interno di una singola società.');
  }
  if (observations.length < 5) {
    return reject(base, 'missing', 'too_few_observations', 'Il controllo descrittivo richiede almeno cinque misure comparabili.');
  }
  const values = observations.map((row) => row.value);
  const average = mean(values);
  const spread = deviation(values);
  if (!Number.isFinite(average) || !Number.isFinite(spread)) {
    return reject(base, 'not_aggregable', 'numeric_overflow', 'Scostamento non rappresentabile.');
  }
  const suspicious = spread === 0 ? [] : observations
    .map((row) => ({ label: row.id, value: row.value, inputIds: [row.id], zScore: (row.value - average) / spread }))
    .filter((entry) => Math.abs(entry.zScore) >= 2)
    .sort((left, right) => Math.abs(right.zScore) - Math.abs(left.zScore));
  return { ...base, status: statusOf(rows), detail: 'Scostamento descrittivo di almeno due deviazioni standard campionarie.',
    rows: suspicious };
}

function grouped(base, rows) {
  const counts = evidenceCoverage(rows);
  const output = Object.entries(counts).map(([label, value]) => ({
    label, value, inputIds: rows.filter((row) => row.status === label).map((row) => row.id),
  }));
  return { ...base, unit: 'count', status: 'published', detail: 'Numero di celle per stato di disponibilità.', rows: output };
}

function calculate(context, request) {
  const metric = context.metrics.get(request.metric);
  const base = { id: request.id, op: request.op, metric: request.metric, unit: metric?.unit ?? 'count',
    kind: 'derived', generation: context.generation, inputIds: [] };
  if (!metric) return reject(base, 'missing', 'unknown_metric', 'La metrica non è descritta nel dizionario acquisito.');
  const { ids, orgId, period, baseline, current } = request;
  if (comparisons.has(base.op) && (baseline !== undefined || current !== undefined)) {
    const first = select(context, baseline, request.metric);
    const next = select(context, current, request.metric);
    if (!first || !next || ids !== undefined || orgId !== undefined || period !== undefined) {
      return reject(base, 'not_aggregable', 'invalid_comparison_groups', 'Definire due gruppi validi senza un selettore concorrente.');
    }
    base.inputIds = [...first, ...next].map((row) => row.id);
    return compare(base, metric, first, next);
  }
  const rows = select(context, { ids, orgId, period }, request.metric);
  if (rows === null || baseline !== undefined || current !== undefined) {
    return reject(base, 'not_aggregable', 'invalid_selection', 'Riferimenti, società, granularità o periodo non validi per il calcolo.');
  }
  base.inputIds = rows.map((row) => row.id);
  if (comparisons.has(base.op)) {
    if (ids === undefined || rows.length !== 2) {
      return reject(base, 'not_aggregable', 'two_references_required', 'Specificare due identificativi in ordine base, confronto.');
    }
    return compare(base, metric, [rows[0]], [rows[1]]);
  }
  if (base.op === 'coverage') return grouped(base, rows);
  if (base.op === 'aggregate') return aggregate(base, rows, metric);
  if (scalarOps.has(base.op)) return scalar(base, rows, request, metric);
  const failure = guards(base, rows, { subset: true });
  if (failure) return failure;
  switch (base.op) {
    case 'trend':
      return trend(base, rows);
    case 'rank':
      return rank(base, rows);
    case 'distribution':
      return distribution(base, rows, request.bins);
    case 'anomalies':
      return anomalies(base, rows);
    default:
      return reject(base, 'not_aggregable', 'unknown_operation', 'Operazione non supportata.');
  }
}

export function analyze(dataset, calculations = []) {
  assertDataset(dataset);
  if (!Array.isArray(calculations) || calculations.length > maxCalculations) {
    throw new Error('Analisi non valida. Sono ammessi al massimo cento calcoli.');
  }
  const context = {
    period: dataset.period,
    generation: dataset.generation,
    organizations: new Set(dataset.organizations.map((org) => org.id)),
    metrics: new Map(dataset.metrics.map((metric) => [metric.code, metric])),
    byId: new Map(dataset.observations.map((observation) => [observation.id, observation])),
    byMetric: new Map(),
  };
  for (const observation of dataset.observations) {
    const rows = context.byMetric.get(observation.metric) ?? [];
    rows.push(observation);
    context.byMetric.set(observation.metric, rows);
  }
  const usedIds = new Set([...context.byId.keys(), ...dataset.coverage.map((row) => row.id)]);
  const results = [];
  const findings = [];
  let referenceBudget = 50000;
  calculations.forEach((request, index) => {
    const keys = ['id', 'op', 'metric', 'ids', 'orgId', 'period', 'p', 'bins', 'baseline', 'current'];
    if (!isRecord(request) || Object.keys(request).some((key) => !keys.includes(key)) ||
      !isIdentifier(request.id, 100) || usedIds.has(request.id) || !isIdentifier(request.metric) ||
      !operations.has(request.op)) {
      findings.push({ index, code: 'invalid_calculation', message: 'Identificativo, operazione o metrica non validi.' });
      return;
    }
    usedIds.add(request.id);
    const result = calculate(context, request);
    if (result.inputIds.length > referenceBudget) {
      findings.push({ id: request.id, code: 'analysis_reference_budget',
        message: 'Ridurre il numero di calcoli o il perimetro delle osservazioni.' });
      return;
    }
    referenceBudget -= result.inputIds.length;
    if (result.reason) findings.push({ id: request.id, code: result.reason, message: result.detail });
    results.push(result);
  });
  return { schemaVersion, generation: dataset.generation, results, findings };
}

export function validateAnalysis(dataset, calculations, analysis) {
  const expected = analyze(dataset, calculations);
  if (isDeepStrictEqual(expected, analysis)) return { valid: true, errors: [] };
  return {
    valid: false,
    errors: [{
      path: 'analysis', code: 'inconsistent_calculations',
      message: 'Risultati, stati o riferimenti diversi dalla riesecuzione deterministica.',
    }],
  };
}
