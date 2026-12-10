export const datasetVersion = 'abx-studio-dataset/1';

const numericStates = new Set(['published', 'partial']);
const states = new Set([...numericStates, 'missing', 'suppressed', 'not_aggregable']);
const kinds = new Set(['materialized', 'approved', 'observed', 'manual']);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const identifierPattern = /^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/;
const allowedTop = ['schemaVersion', 'generation', 'registryVersion', 'sourceProfile', 'synthetic',
  'organizations', 'metrics', 'observations', 'coverage', 'limitations', 'period', 'events', 'grain',
  'capturedFrom', 'capturedThrough', 'acquiredFrom', 'acquiredThrough', 'dataAsOf', 'generatedAt'];
const allowedMetric = ['code', 'description', 'formula', 'unit', 'version', 'method', 'population',
  'aggregation', 'source', 'namespace', 'numeratorDefinition', 'denominatorDefinition',
  'granularity', 'compatibility', 'availability', 'suppression', 'manualSources', 'introducedIn', 'kind'];
const allowedObservation = ['id', 'metric', 'kind', 'status', 'value', 'numerator', 'denominator',
  'unit', 'version', 'method', 'population', 'orgId', 'eventId', 'period', 'source', 'tool',
  'generation', 'timestamp', 'eventStart', 'sourceReason', 'sourceStatus', 'reason', 'coverage'];

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

export function isIdentifier(value, maxLength = 200) {
  return typeof value === 'string' && value.length <= maxLength && identifierPattern.test(value);
}

export function isPublicText(value, maxLength = 1200) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength &&
    !/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(value) &&
    !/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/u.test(value) &&
    !/(?:-----BEGIN [^-]+PRIVATE KEY-----|\bBearer\s+[\w.-]{16,}|\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}|\b(?:sk|ghp|github_pat)[_-][\w-]{20,}|\b(?:access_token|api[_ -]?key|password|secret|signature)\s*[:=]\s*\S+)/i.test(value) &&
    !/(?:\+\d{1,3}[ .-]\d{2,4}[ .-]\d{3,4}[ .-]\d{3,5}|\+\d{9,15}\b|\(\d{3}\)\s*\d{3}[ .-]\d{4}\b|\b\d{9,14}\b)/.test(value);
}

export function isDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isPeriod(value) {
  return isRecord(value) && Object.keys(value).length === 2 &&
    isDate(value.from) && isDate(value.to) && value.from < value.to;
}

export function containsPeriod(outer, inner) {
  return outer.from <= inner.from && outer.to >= inner.to;
}

export function overlapsPeriod(first, second) {
  return first.from < second.to && second.from < first.to;
}

export function hasValue(observation) {
  return numericStates.has(observation.status);
}

function isTimestamp(value) {
  return typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/i.test(value) &&
    isDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
}

function isId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function isSource(value) {
  return isPublicText(value) || (
    Array.isArray(value) && value.length > 0 && value.length <= 30 &&
    value.every((text) => isPublicText(text, 250))
  );
}

function inspectRecord(value, path, keys, issue) {
  if (!isRecord(value)) {
    issue(path, 'invalid_record', 'Serve un oggetto JSON.');
    return false;
  }
  if (Object.keys(value).some((key) => !keys.includes(key))) {
    issue(path, 'unexpected_field', 'Il contratto non ammette tutti i campi presenti.');
  }
  return true;
}

function inspectArray(value, path, max, issue) {
  if (Array.isArray(value) && value.length <= max) return value;
  issue(path, 'invalid_collection', 'Serve una collezione JSON entro il limite.');
  return [];
}

function inspectText(value, path, issue) {
  if (!isPublicText(value)) issue(path, 'unsafe_text', 'Testo assente, troppo lungo o con un dato riservato riconoscibile.');
}

function inspectTimestamp(value, path, issue) {
  if (value !== undefined && value !== null && !isTimestamp(value)) {
    issue(path, 'invalid_timestamp', 'Serve un timestamp ISO 8601 con fuso orario.');
  }
}

function checkOrganization(organization, path, organizations, issue) {
  if (!inspectRecord(organization, path, ['id', 'name', 'slug', 'sport'], issue)) return;
  if (!isId(organization.id) || organizations.has(organization.id)) {
    issue(path, 'invalid_organization_id', 'La società richiede un ID positivo univoco.');
  } else {
    organizations.set(organization.id, organization);
  }
  inspectText(organization.name, path + '.name', issue);
  for (const field of ['slug', 'sport']) {
    if (organization[field] !== undefined) inspectText(organization[field], path + '.' + field, issue);
  }
}

function checkEvent(event, path, organizations, events, issue) {
  const keys = ['id', 'orgId', 'start', 'date', 'home', 'away', 'status'];
  if (!inspectRecord(event, path, keys, issue)) return;
  if (!isId(event.id) || events.has(event.id) || !organizations.has(event.orgId)) {
    issue(path, 'invalid_event_scope', 'La gara richiede un ID istituzionale univoco e una società nel dataset.');
  } else {
    events.set(event.id, event);
  }
  inspectTimestamp(event.start, path + '.start', issue);
  if (event.date !== undefined && !isDate(event.date)) issue(path + '.date', 'invalid_date', 'Data civile non valida.');
  for (const field of ['home', 'away', 'status']) {
    if (event[field] !== undefined) inspectText(event[field], path + '.' + field, issue);
  }
}

function checkMetric(metric, path, metrics, issue) {
  if (!inspectRecord(metric, path, allowedMetric, issue)) return;
  if (!isIdentifier(metric.code) || metrics.has(metric.code)) {
    issue(path, 'invalid_metric_code', 'Il codice metrica deve essere presente e univoco.');
  } else {
    metrics.set(metric.code, metric);
  }
  for (const field of ['description', 'unit', 'version', 'method', 'population', 'aggregation']) {
    inspectText(metric[field], path + '.' + field, issue);
  }
  for (const field of ['formula', 'namespace', 'numeratorDefinition', 'denominatorDefinition',
    'granularity', 'compatibility', 'availability', 'suppression', 'introducedIn']) {
    if (metric[field] !== undefined) inspectText(metric[field], path + '.' + field, issue);
  }
  if (!isSource(metric.source)) issue(path + '.source', 'invalid_provenance', 'Origine della definizione assente o non pubblicabile.');
  if (metric.kind !== undefined && !kinds.has(metric.kind)) issue(path + '.kind', 'invalid_kind', 'Natura del dato sconosciuta.');
  if (metric.manualSources !== undefined && !(Array.isArray(metric.manualSources) && metric.manualSources.length === 0) &&
    !isSource(metric.manualSources)) {
    issue(path + '.manualSources', 'invalid_provenance', 'Le sorgenti manuali richiedono etichette pubblicabili.');
  }
}

function checkComponents(observation, metric, path, issue) {
  const { unit, kind, value, numerator, denominator } = observation;
  if (!hasValue(observation)) {
    if ([value, numerator, denominator].some((component) => component !== undefined)) {
      issue(path, 'protected_components', 'Uno stato privo di valore non può contenere componenti numeriche.');
    }
    return;
  }
  if (!Number.isFinite(value) || (unit === 'count' && (!Number.isSafeInteger(value) || value < 0)) ||
    (unit === 'percent' && (value < 0 || value > 100)) || (['seconds', 'minutes', 'hours'].includes(unit) && value < 0)) {
    issue(path + '.value', 'invalid_value', 'Il valore pubblicabile non rispetta la sua unità.');
  }
  if (numerator === undefined && denominator === undefined && metric?.aggregation !== 'weighted_ratio') return;
  if (unit === 'count' && denominator === undefined && metric?.aggregation !== 'weighted_ratio') {
    if (!Number.isSafeInteger(numerator) || numerator !== value) {
      issue(path, 'invalid_components', 'Un numeratore di conteggio deve coincidere con il valore pubblicato.');
    }
    return;
  }
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || numerator < 0 || denominator <= 0 ||
    (unit === 'percent' && numerator > denominator)) {
    issue(path, 'invalid_components', 'Rapporto privo di componenti pubblicabili coerenti.');
    return;
  }
  const expected = numerator / denominator * (unit === 'percent' ? 100 : 1);
  const tolerance = kind === 'approved' && unit === 'percent' ? 0.051 : Math.max(1e-8, Math.abs(expected) * 1e-10);
  if (!Number.isFinite(expected) || Math.abs(expected - value) > tolerance) {
    issue(path, 'incoherent_ratio', 'Il rapporto dichiarato è diverso dal valore pubblicato.');
  }
}

function checkObservation(observation, path, context, issue) {
  if (!inspectRecord(observation, path, allowedObservation, issue)) return;
  const { dataset, observations, organizations, metrics, events, observationKeys, eventScopes, buckets } = context;
  if (!isIdentifier(observation.id) || observations.has(observation.id)) {
    issue(path + '.id', 'invalid_observation_id', 'Ogni osservazione richiede un identificativo di evidenza univoco.');
  } else {
    observations.add(observation.id);
  }
  if (!states.has(observation.status)) issue(path + '.status', 'invalid_status', 'Stato di pubblicabilità sconosciuto.');
  if (!kinds.has(observation.kind)) issue(path + '.kind', 'invalid_kind', 'Natura del dato sconosciuta.');
  if (observation.generation !== dataset.generation) issue(path, 'mixed_generation', 'Generazione diversa dal dataset.');
  if (!organizations.has(observation.orgId)) issue(path + '.orgId', 'invalid_organization_scope', 'Società estranea al dataset.');
  if (observation.eventId !== undefined && !isId(observation.eventId)) issue(path + '.eventId', 'invalid_event_id', 'ID evento non valido.');
  const validPeriod = isPeriod(observation.period);
  if (!validPeriod || (isPeriod(dataset.period) && !containsPeriod(dataset.period, observation.period))) {
    issue(path + '.period', 'invalid_period', 'Il periodo deve essere un intervallo civile semiaperto interno al dataset.');
  }
  const metric = metrics.get(observation.metric);
  if (!metric) {
    issue(path + '.metric', 'unknown_metric', 'Definizione assente dal dizionario acquisito.');
  } else if (['unit', 'version', 'method', 'population'].some((field) => observation[field] !== metric[field]) ||
    (metric.kind !== undefined && observation.kind !== metric.kind)) {
    issue(path, 'incompatible_definition', 'Unità, versione, metodo, popolazione o natura diversi dalla definizione.');
  }
  if (!isSource(observation.source) || !isIdentifier(observation.tool, 100)) {
    issue(path, 'invalid_provenance', 'Origine e tool devono essere pubblicabili e tracciabili.');
  }
  for (const field of ['sourceReason', 'reason', 'sourceStatus']) {
    if (observation[field] !== undefined) inspectText(observation[field], path + '.' + field, issue);
  }
  inspectTimestamp(observation.timestamp, path + '.timestamp', issue);
  inspectTimestamp(observation.eventStart, path + '.eventStart', issue);
  if (observation.coverage !== undefined) checkCoverageCounts(observation.coverage, path + '.coverage', issue);
  if (hasValue(observation) && (observation.coverage?.suppressedEvents ?? observation.coverage?.suppressed ?? 0) > 0) {
    issue(path, 'protected_components', 'Una misura aggregata pubblicata non può includere una cella soppressa.');
  }
  checkComponents(observation, metric, path, issue);
  if (!validPeriod) return;
  const { orgId, eventId, period } = observation;
  if (eventId !== undefined) {
    const savedScope = eventScopes.get(eventId);
    const event = events.get(eventId);
    if ((savedScope && (savedScope.orgId !== orgId || savedScope.date !== period.from)) ||
      (event && (event.orgId !== orgId || (event.date && event.date !== period.from)))) {
      issue(path, 'invalid_event_scope', 'La gara cambia società o data tra le evidenze.');
    }
    eventScopes.set(eventId, { orgId, date: period.from });
    if ((Date.parse(period.to) - Date.parse(period.from)) !== 86_400_000) {
      issue(path + '.period', 'invalid_event_period', 'Una gara appartiene a un solo giorno civile.');
    }
  }
  const seriesKey = JSON.stringify([observation.metric, orgId]);
  const observationKey = JSON.stringify([seriesKey, eventId ?? period.from, eventId ?? period.to]);
  if (observationKeys.has(observationKey)) issue(path, 'duplicate_observation', 'Metrica e ambito ripetuti.');
  observationKeys.add(observationKey);
  const series = buckets.get(seriesKey) ?? { events: [], periods: [] };
  series[eventId === undefined ? 'periods' : 'events'].push(period);
  buckets.set(seriesKey, series);
}

function checkBucketOverlap(buckets, issue) {
  for (const { events, periods } of buckets.values()) {
    const sorted = periods.slice().sort((first, second) => first.from.localeCompare(second.from));
    if ((events.length > 0 && periods.length > 0) ||
      sorted.some((period, index) => index > 0 && overlapsPeriod(sorted[index - 1], period))) {
      issue('observations', 'overlapping_buckets', 'La serie mescola granularità o contiene periodi sovrapposti.');
      return;
    }
  }
}

function checkCoverageCounts(counts, path, issue) {
  const keys = ['eligible', 'observed', 'excluded', 'suppressed', 'unavailable', 'published',
    'eligibleEvents', 'observedEvents', 'excludedEvents', 'suppressedEvents', 'unavailableEvents'];
  if (!inspectRecord(counts, path, keys, issue)) return;
  if (Object.values(counts).some((count) => !Number.isSafeInteger(count) || count < 0)) {
    issue(path, 'invalid_coverage_count', 'I conteggi di copertura devono essere interi non negativi.');
  }
  const eligible = counts.eligible ?? counts.eligibleEvents;
  const observed = counts.observed ?? counts.observedEvents ?? 0;
  const excluded = counts.excluded ?? counts.excludedEvents ?? 0;
  const suppressed = counts.suppressed ?? counts.suppressedEvents ?? 0;
  if (eligible !== undefined && observed + excluded + suppressed > eligible) {
    issue(path, 'incoherent_coverage', 'Gli stati delle celle superano gli eventi eleggibili.');
  }
}

function checkCoverage(coverage, path, context, issue) {
  const keys = ['id', 'orgId', 'eventId', 'period', 'status', 'reason', 'reasons', 'tool', 'generation',
    'profile', 'available', 'published', 'suppressed', 'unavailable', 'eligibleEvents', 'reports', 'approval', 'analytics'];
  if (!inspectRecord(coverage, path, keys, issue)) return;
  if (coverage.id !== undefined && (!isIdentifier(coverage.id) || context.coverageIds.has(coverage.id) ||
    context.observations.has(coverage.id))) {
    issue(path + '.id', 'invalid_coverage_id', 'La copertura richiede un riferimento univoco.');
  } else if (coverage.id !== undefined) {
    context.coverageIds.add(coverage.id);
  }
  if (!context.organizations.has(coverage.orgId) ||
    (coverage.generation !== undefined && coverage.generation !== context.dataset.generation) ||
    (coverage.eventId !== undefined && (!isId(coverage.eventId) ||
      (context.events.has(coverage.eventId) && context.events.get(coverage.eventId).orgId !== coverage.orgId)))) {
    issue(path, 'invalid_coverage_scope', 'Copertura con società, gara o generazione estranea al dataset.');
  }
  if (coverage.period !== undefined && (!isPeriod(coverage.period) ||
    (isPeriod(context.dataset.period) && !containsPeriod(context.dataset.period, coverage.period)))) {
    issue(path + '.period', 'invalid_period', 'Il periodo di copertura è esterno al dataset.');
  }
  for (const field of ['status', 'reason', 'tool', 'profile']) {
    if (coverage[field] !== undefined) inspectText(coverage[field], path + '.' + field, issue);
  }
  if (coverage.reasons !== undefined) {
    inspectArray(coverage.reasons, path + '.reasons', 30, issue)
      .forEach((reason, i) => inspectText(reason, path + '.reasons[' + i + ']', issue));
  }
  for (const field of ['published', 'suppressed', 'unavailable', 'eligibleEvents']) {
    const value = coverage[field];
    if (value !== undefined && value !== null && !(Number.isSafeInteger(value) && value >= 0)) {
      issue(path + '.' + field, 'invalid_coverage_count', 'Serve un conteggio di copertura non negativo.');
    }
  }
  if (coverage.available !== undefined && typeof coverage.available !== 'boolean') {
    issue(path + '.available', 'invalid_flag', 'Lo stato di disponibilità deve essere booleano.');
  }
  if (coverage.analytics !== undefined) checkCoverageCounts(coverage.analytics, path + '.analytics', issue);
  if (coverage.approval !== undefined && coverage.reports !== undefined) {
    issue(path, 'duplicate_approval_coverage', 'L’indice delle approvazioni deve essere unico.');
  }
  const reports = coverage.approval ?? coverage.reports;
  if (reports !== undefined) {
    inspectArray(reports, path + '.approval', 20, issue).forEach((report, i) => {
      const reportPath = path + '.approval[' + i + ']';
      const keys = ['profile', 'status', 'approvedAt', 'version', 'publishedMetrics', 'publishableMetrics'];
      if (!inspectRecord(report, reportPath, keys, issue)) return;
      inspectText(report.profile, reportPath + '.profile', issue);
      inspectText(report.status, reportPath + '.status', issue);
      inspectTimestamp(report.approvedAt, reportPath + '.approvedAt', issue);
      const count = report.publishableMetrics ?? report.publishedMetrics;
      if (count !== undefined && !(Number.isSafeInteger(count) && count >= 0)) {
        issue(reportPath + '.publishedMetrics', 'invalid_coverage_count', 'Serve un conteggio di KPI non negativo.');
      }
      if (report.version !== undefined && !isId(report.version)) {
        issue(reportPath + '.version', 'invalid_version', 'Versione del report non valida.');
      }
    });
  }
}

function checkPlan(dataset, plan, organizations, issue) {
  if (plan === undefined) return;
  if (!isPeriod(plan.period) || !isPeriod(dataset.period) ||
    dataset.period.from !== plan.period.from || dataset.period.to !== plan.period.to) {
    issue('period', 'plan_period_mismatch', 'Il dataset non copre il periodo esatto del piano.');
  }
  if (plan.expectedGeneration !== undefined && dataset.generation !== plan.expectedGeneration) {
    issue('generation', 'plan_generation_mismatch', 'La generazione è diversa da quella fissata dal piano.');
  }
  if (plan.grain !== undefined && dataset.grain !== undefined && dataset.grain !== plan.grain) {
    issue('grain', 'plan_grain_mismatch', 'Il dataset ha una granularità diversa dal piano.');
  }
  const requestedOrgs = plan.organizations ?? [];
  if (Array.isArray(requestedOrgs) && requestedOrgs.length > 0 &&
    !(requestedOrgs.length === 1 && requestedOrgs[0] === '*')) {
    const normalize = (value) => String(value ?? '').normalize('NFKD').replace(/\p{Mark}/gu, '')
      .toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
    for (const { id, name, slug } of organizations.values()) {
      const labels = [normalize(name), normalize(slug)];
      const selected = requestedOrgs.some((requested) => {
        if (typeof requested === 'number' || (typeof requested === 'string' && /^\d+$/.test(requested))) {
          return Number(requested) === id;
        }
        const label = normalize(requested);
        return label && labels.some((candidate) =>
          candidate === label || candidate.startsWith(label + ' ') || candidate.endsWith(' ' + label));
      });
      if (!selected) {
        issue('organizations', 'plan_organization_mismatch', 'Il dataset include una società estranea al piano.');
      }
    }
  }
  if (Array.isArray(dataset.observations)) {
    if (['event', 'month'].includes(plan.grain) && dataset.observations.some((observation) =>
      (observation?.eventId !== undefined) !== (plan.grain === 'event'))) {
      issue('observations', 'plan_grain_mismatch', 'Il dataset include osservazioni con granularità estranea al piano.');
    }
    if (Array.isArray(plan.eventIds) && plan.eventIds.length &&
      dataset.observations.some((observation) => !plan.eventIds.includes(observation?.eventId))) {
      issue('observations', 'plan_event_mismatch', 'Il dataset include una gara fuori dal piano.');
    }
    if (Array.isArray(plan.metrics) &&
      dataset.observations.some((observation) => observation?.kind !== 'approved' &&
        !plan.metrics.includes(observation?.metric))) {
      issue('observations', 'plan_metric_mismatch', 'Il dataset include una metrica fuori dal piano.');
    }
    if (Array.isArray(plan.approvedMetrics) && dataset.observations.some((observation) =>
      observation?.kind === 'approved' && !(typeof observation.metric === 'string' &&
        plan.approvedMetrics.some((code) => observation.metric.split('.').slice(3).join('.') === code.replace(/^approved\./, ''))))) {
      issue('observations', 'plan_metric_mismatch', 'Il dataset include un KPI approvato fuori dal piano.');
    }
  }
}

export function validateDataset(dataset, plan) {
  const errors = [];
  const warnings = [];
  const issue = (path, code, message) => {
    if (errors.length < 100) errors.push({ path, code, message });
  };
  if (!inspectRecord(dataset, '$', allowedTop, issue)) return { valid: false, errors, warnings };
  if (dataset.schemaVersion !== datasetVersion) issue('schemaVersion', 'schema_version', 'Versione del dataset sconosciuta.');
  if (!isIdentifier(dataset.generation)) issue('generation', 'invalid_generation', 'Generazione assente o non valida.');
  if (!isIdentifier(dataset.registryVersion) || !isIdentifier(dataset.sourceProfile)) {
    issue('$', 'invalid_source_profile', 'Versione del registro e profilo snapshot sono richiesti.');
  }
  if (typeof dataset.synthetic !== 'boolean') issue('synthetic', 'missing_synthetic_flag', 'Origine sintetica da indicare esplicitamente.');
  if (!isPeriod(dataset.period)) issue('period', 'invalid_period', 'Serve un intervallo civile semiaperto [from, to).');
  if (dataset.grain !== undefined && !['event', 'month'].includes(dataset.grain)) {
    issue('grain', 'invalid_grain', 'Granularità del dataset sconosciuta.');
  }
  for (const field of ['capturedFrom', 'capturedThrough', 'acquiredFrom', 'acquiredThrough', 'dataAsOf', 'generatedAt']) {
    inspectTimestamp(dataset[field], field, issue);
  }
  const context = { dataset, organizations: new Map(), events: new Map(), metrics: new Map(),
    observations: new Set(), coverageIds: new Set(), observationKeys: new Set(),
    eventScopes: new Map(), buckets: new Map() };
  inspectArray(dataset.organizations, 'organizations', 1000, issue).forEach((entry, i) => {
    checkOrganization(entry, 'organizations[' + i + ']', context.organizations, issue);
  });
  inspectArray(dataset.events ?? [], 'events', 20000, issue).forEach((entry, i) => {
    checkEvent(entry, 'events[' + i + ']', context.organizations, context.events, issue);
  });
  inspectArray(dataset.metrics, 'metrics', 500, issue).forEach((entry, i) => {
    checkMetric(entry, 'metrics[' + i + ']', context.metrics, issue);
  });
  inspectArray(dataset.observations, 'observations', 100000, issue).forEach((entry, i) => {
    checkObservation(entry, 'observations[' + i + ']', context, issue);
  });
  checkBucketOverlap(context.buckets, issue);
  inspectArray(dataset.coverage, 'coverage', 25000, issue).forEach((entry, i) => {
    checkCoverage(entry, 'coverage[' + i + ']', context, issue);
  });
  inspectArray(dataset.limitations, 'limitations', 1000, issue).forEach((entry, i) => {
    inspectText(entry, 'limitations[' + i + ']', issue);
  });
  checkPlan(dataset, plan, context.organizations, issue);
  const warn = (code, message) => warnings.push({ path: 'observations', code, message });
  if (context.observations.size === 0) warn('no_observations', 'Nessuna osservazione acquisita per il piano.');
  if (Array.isArray(dataset.observations) && dataset.observations.some((entry) => entry?.status !== 'published')) {
    warn('incomplete_coverage', 'Il dataset contiene misure parziali o stati senza valore.');
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function assertDataset(dataset, plan) {
  const result = validateDataset(dataset, plan);
  if (!result.valid) {
    const error = new Error('Dataset non valido (' + result.errors[0].code + ' in ' + result.errors[0].path + ').');
    error.issues = result.errors;
    throw error;
  }
  return dataset;
}
