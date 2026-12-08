import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, copyFile, mkdir, mkdtemp, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chartData, chartTypes, drawChart, escape, formatValue, statusLabel, unitLabel } from './charts.mjs';
import { validateAnalysis } from './analysis.mjs';
import { assertDataset, isPublicText } from './validate.mjs';

const css = await readFile(new URL('./report.css', import.meta.url), 'utf8');
const exhibitTypes = new Set(['kpi', 'table', 'ranking']);
const proseTypes = new Set(['narrative', 'insight', 'callout']);
const proseKinds = new Set(['evidence', 'interpretation', 'hypothesis', 'recommendation', 'methodology', 'limitation']);
const readable = new Set(['published', 'partial']);
const classifications = ['riservato', 'interno', 'condivisibile'];
const evidenceToken = /\{\{\s*([^{}]+?)\s*\}\}/g;
const locales = {
  it: {
    contents: 'In questo report', sources: 'Fonti e tracciabilità', dataQuality: 'Copertura e limiti', catalog: 'Definizioni utilizzate',
    value: 'Valore', state: 'Stato', metric: 'Indicatore', evidenceRef: 'Fonte', context: 'Contesto', reference: 'Rif.',
    scope: 'Ambito', series: 'Serie', label: 'Osservazione', data: 'Dati e riferimenti del grafico',
    noValues: 'Dati insufficienti per questa visualizzazione. Gli stati disponibili sono riportati nelle fonti.',
    noStack: 'Le categorie incomplete non sono rappresentate come totali.',
    partialNote: 'I valori con copertura parziale sono indicati nella tabella e usano simboli o tratti distinti.',
    synthetic: 'Dati sintetici dimostrativi · Non rappresentano risultati aziendali.',
    period: 'Periodo analizzato', until: 'escluso', generation: 'Generazione snapshot', registry: 'Registro metriche', audience: 'Destinatario',
    executive: 'Executive', analytical: 'Analytical', formula: 'Definizione', method: 'Metodo e popolazione', unit: 'Unità',
    materialized: 'Materializzato offline', observed: 'Misurato', approved: 'KPI approvato', manual: 'Valore manuale approvato', derived: 'Calcolo client',
    evidence: 'Evidenza', interpretation: 'Interpretazione', hypothesis: 'Ipotesi', recommendation: 'Raccomandazione', methodology: 'Metodo', limitation: 'Limite',
    numerator: 'Numeratore', denominator: 'Denominatore', noExhibits: 'Il documento non riporta valori analitici.',
    noCoverage: 'Non sono state acquisite osservazioni per il perimetro del documento.',
    classification: { riservato: 'Riservato', interno: 'Uso interno', condivisibile: 'Condivisione soggetta ad autorizzazione' },
    interval: 'Intervallo', frequency: 'Frequenza', population: 'Popolazione',
    captured: 'Acquisizione', dataAsOf: 'Dati allo snapshot', profile: 'Profilo', partial: 'Parziale', unmeasured: 'Valore non disponibile',
    reportCoverage: 'Indice dei report approvati', approvedStates: 'Stati rilevati nell’indice', inputLedger: 'Input completi in analysis.json',
  },
  en: {
    contents: 'In this report', sources: 'Sources and evidence', dataQuality: 'Coverage and limitations', catalog: 'Metric definitions',
    value: 'Value', state: 'Status', metric: 'Metric', evidenceRef: 'Source', context: 'Context', reference: 'Ref.',
    scope: 'Scope', series: 'Series', label: 'Observation', data: 'Chart data and references',
    noValues: 'Insufficient data for this visualization. The evidence ledger shows the available statuses.',
    noStack: 'Incomplete categories are not shown as totals.',
    partialNote: 'Partial coverage is flagged in the table and shown with distinct marks or strokes.',
    synthetic: 'Synthetic demonstration data · No company results are represented.',
    period: 'Analysis period', until: 'excluded', generation: 'Snapshot generation', registry: 'Metric registry', audience: 'Audience',
    executive: 'Executive', analytical: 'Analytical', formula: 'Definition', method: 'Method and population', unit: 'Unit',
    materialized: 'Materialized offline', observed: 'Observed', approved: 'Approved KPI', manual: 'Approved manual value', derived: 'Client calculation',
    evidence: 'Evidence', interpretation: 'Interpretation', hypothesis: 'Hypothesis', recommendation: 'Recommendation', methodology: 'Methodology', limitation: 'Limitation',
    numerator: 'Numerator', denominator: 'Denominator', noExhibits: 'The document contains no analytic values.',
    noCoverage: 'No observations were collected for the report scope.',
    classification: { riservato: 'Confidential', interno: 'Internal use', condivisibile: 'Sharing subject to authorization' },
    interval: 'Interval', frequency: 'Frequency', population: 'Population',
    captured: 'Captured', dataAsOf: 'Snapshot data as of', profile: 'Profile', partial: 'Partial', unmeasured: 'Value unavailable',
    reportCoverage: 'Approved report index', approvedStates: 'Statuses in the index', inputLedger: 'Full input ledger in analysis.json',
  },
};

function exactFields(value, allowed, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key))) {
    throw new Error(`Struttura non valida per ${label}.`);
  }
}

function assertArray(value, min, max, label) {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error(`Numero di elementi non valido per ${label}.`);
}

function text(value, label, max = 180, optional = false) {
  if (value === undefined && optional) return;
  if (!isPublicText(value, max)) throw new Error(`Testo assente, troppo lungo o non pubblicabile per ${label}.`);
  const scrubDates = value.replace(/\b\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z)?\b/g, '');
  if (/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|\b(?:eyJ[A-Za-z0-9_-]+\.){1}[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|\b(?:bearer\s+\S+|(?:api[_ -]?key|password|token|secret)\s*[:=]\s*\S+)|-----BEGIN [A-Z ]*PRIVATE KEY-----/iu.test(value) ||
      /(?:\+\d[ \d().-]{7,}\d|(?<!\d)\d{9,14}(?!\d)|\d{2,4}[ .-]\d{3,4}[ .-]\d{3,4})(?!\d)/.test(scrubDates)) {
    throw new Error(`Possibile dato personale o credenziale in ${label}.`);
  }
}

function displayLabel(value, label, max, optional = false) {
  text(value, label, max, optional);
  if (value === undefined) return;
  if (/\d\s*(?:[%€]|(?:pp|punti percentuali|secondi|minuti|schede|registrazioni|votanti|percent|seconds|minutes|ballots|voters|registrations)\b)/iu.test(value)) {
    throw new Error(`Inserire i valori di ${label} tramite un riferimento di evidenza.`);
  }
}

function evidenceIndex(dataset, analysis) {
  const definitions = new Map(dataset.metrics.map(item => [item.code, item]));
  const items = new Map();
  for (const observation of dataset.observations) {
    if (items.has(observation.id)) throw new Error('Riferimenti di evidenza duplicati.');
    items.set(observation.id, { ...observation, aggregation: definitions.get(observation.metric)?.aggregation });
  }
  if (analysis && analysis.generation !== dataset.generation) throw new Error('Analisi e dataset hanno generazioni incompatibili.');
  for (const result of analysis?.results ?? []) {
    const metric = definitions.get(result.metric);
    if (!Array.isArray(result.inputIds) || (hasValue(result) && !result.inputIds.length) || result.inputIds.some(id => !items.has(id)) || items.has(result.id)) {
      throw new Error('Provenienza di un risultato client non valida.');
    }
    if (!readable.has(result.status) && ['value', 'numerator', 'denominator'].some(key => result[key] != null)) throw new Error('Valore derivato non pubblicabile.');
    const inputs = result.inputIds.map(id => items.get(id));
    const periods = inputs.flatMap(item => item.period ? [item.period] : []);
    const orgs = new Set(inputs.map(item => item.orgId));
    const events = new Set(inputs.map(item => item.eventId));
    const scope = periods.length ? { period: { from: periods.map(p => p.from).sort()[0], to: periods.map(p => p.to).sort().at(-1) },
      ...(orgs.size === 1 && { orgId: inputs[0].orgId }), ...(events.size === 1 && { eventId: inputs[0].eventId }) } : {};
    items.set(result.id, { version: metric?.version, population: metric?.population, method: metric?.method,
      aggregation: metric?.aggregation, ...scope, ...result, kind: 'derived' });
  }
  return items;
}

function hasValue(result) {
  return readable.has(result.status) && typeof result.value === 'number' && Number.isFinite(result.value);
}

function evidenceRefs(block) {
  if (proseTypes.has(block.type)) return [...block.text.matchAll(evidenceToken)].map(match => match[1]).concat(block.refs ?? []);
  if (exhibitTypes.has(block.type)) return block.entries.flatMap(entry => entry.ref ? [entry.ref] : Object.values(entry.refs));
  return block.series.flatMap(series => series.points.flatMap(point => [point.ref, point.xRef].filter(Boolean)));
}

function checkProse(block, get) {
  exactFields(block, ['type', 'title', 'kind', 'text', 'refs'], block.type);
  if (!proseKinds.has(block.kind)) throw new Error('Specificare evidenza, interpretazione, ipotesi o altra categoria editoriale valida.');
  text(block.text, 'testo narrativo', 2600);
  const free = block.text.replace(evidenceToken, '');
  if (/[{}\p{N}]/u.test(free)) throw new Error('I numeri narrativi devono usare riferimenti di evidenza {{id}}.');
  if (block.refs !== undefined) assertArray(block.refs, 0, 60, 'riferimenti narrativi');
  const inline = [...block.text.matchAll(evidenceToken)].map(match => match[1]);
  for (const id of inline) {
    if (!hasValue(get(id))) throw new Error('Un riferimento numerico narrativo è privo di valore pubblicabile.');
  }
  const refs = evidenceRefs(block);
  if (!['methodology', 'limitation'].includes(block.kind) && !refs.length) throw new Error('Questa sezione narrativa richiede evidenze.');
  if (block.kind === 'evidence' && !refs.some(id => hasValue(get(id)))) throw new Error('Un’evidenza numerica richiede almeno un valore pubblicabile.');
}

function checkExhibit(block, get) {
  exactFields(block, ['type', 'title', 'entries', 'columns'], block.type);
  assertArray(block.entries, 1, block.type === 'kpi' ? 12 : 70, 'righe del prospetto');
  const columns = block.columns ?? [];
  assertArray(columns, 0, 4, 'colonne del prospetto');
  if (columns.length && block.type !== 'table') throw new Error('Le colonne multiple richiedono una tabella.');
  for (const column of columns) {
    exactFields(column, ['key', 'label'], 'colonna');
    displayLabel(column.label, 'etichetta colonna', 64);
    if (typeof column.key !== 'string' || !/^[a-z][a-z0-9_]{0,20}$/.test(column.key)) throw new Error('Chiave colonna non valida.');
  }
  if (new Set(columns.map(column => column.key)).size !== columns.length) throw new Error('Chiavi di colonna duplicate.');
  for (const entry of block.entries) {
    exactFields(entry, columns.length ? ['label', 'refs'] : ['label', 'ref'], 'riga');
    displayLabel(entry.label, 'etichetta osservazione', 140);
    if (columns.length) {
      exactFields(entry.refs, columns.map(column => column.key), 'evidenze di riga');
      columns.forEach(column => get(entry.refs[column.key]));
    } else get(entry.ref);
  }
  if (block.type === 'ranking') {
    const results = block.entries.map(entry => get(entry.ref));
    const [first] = results;
    if (results.some(item => !hasValue(item) || item.status !== 'published' || item.kind === 'derived' || item.metric !== first.metric || item.unit !== first.unit ||
      item.version !== first.version || item.method !== first.method || item.population !== first.population || item.kind !== first.kind ||
      (item.eventId !== undefined) !== (first.eventId !== undefined)) || new Set(results.map(item => item.id)).size !== results.length) {
      throw new Error('Ranking richiede osservazioni comparabili e pubblicate della stessa metrica.');
    }
  }
}

function checkChart(block, get) {
  exactFields(block, ['type', 'title', 'series', 'annotations'], block.type);
  assertArray(block.series, 1, 5, 'serie del grafico');
  for (const series of block.series) {
    exactFields(series, ['label', 'points'], 'serie');
    displayLabel(series.label, 'legenda', 72);
    assertArray(series.points, 1, ['scatter', 'distribution'].includes(block.type) ? 96 : 18, 'punti della serie');
    for (const point of series.points) {
      exactFields(point, ['label', 'ref', 'xRef', 'component'], 'punto della serie');
      displayLabel(point.label, 'etichetta del punto', 72);
      if (point.component !== undefined && !['numerator', 'denominator'].includes(point.component)) throw new Error('Componente della frazione non valido.');
    }
  }
  if (block.annotations !== undefined) {
    assertArray(block.annotations, 0, 4, 'annotazioni');
    const refs = new Set(evidenceRefs(block));
    for (const annotation of block.annotations) {
      exactFields(annotation, ['text', 'ref'], 'annotazione');
      text(annotation.text, 'annotazione', 140);
      if (!refs.has(annotation.ref) || /[{}\p{N}]/u.test(annotation.text)) throw new Error('Annotazione senza riferimento valido o con numeri liberi.');
    }
  }
  chartData(block, get);
}

export function validateSpec(spec, dataset, analysis) {
  exactFields(spec, ['schemaVersion', 'title', 'subtitle', 'audience', 'classification', 'lang', 'mode', 'sections'], 'ReportSpec');
  if (spec.schemaVersion !== 'abx-studio-report/1') throw new Error('Versione ReportSpec non supportata.');
  if (spec.lang !== undefined && !Object.hasOwn(locales, spec.lang)) throw new Error('La prima versione supporta it oppure en.');
  if (spec.mode !== undefined && !['executive', 'analytical'].includes(spec.mode)) throw new Error('Modalità del documento non valida.');
  if (spec.classification !== undefined && !classifications.includes(spec.classification)) throw new Error('Classificazione del documento non valida.');
  displayLabel(spec.title, 'titolo', 128);
  displayLabel(spec.subtitle, 'sottotitolo', 280, true);
  text(spec.audience, 'destinatario', 110, true);
  assertArray(spec.sections, 1, 36, 'sezioni');
  const index = evidenceIndex(dataset, analysis);
  const get = id => {
    if (typeof id !== 'string' || !index.has(id)) throw new Error('Riferimento di evidenza sconosciuto.');
    return index.get(id);
  };
  for (const section of spec.sections) {
    exactFields(section, ['title', 'blocks', 'pageBreak'], 'sezione');
    displayLabel(section.title, 'titolo della sezione', 120);
    if (section.pageBreak !== undefined && typeof section.pageBreak !== 'boolean') throw new Error('Interruzione di pagina non valida.');
    assertArray(section.blocks, 1, 22, 'blocchi della sezione');
    for (const block of section.blocks) {
      if (!block) throw new Error('Blocco incompleto.');
      displayLabel(block.title, 'titolo del blocco', 110, true);
      if (proseTypes.has(block.type)) checkProse(block, get);
      else if (exhibitTypes.has(block.type)) checkExhibit(block, get);
      else if (chartTypes.has(block.type)) checkChart(block, get);
      else throw new Error('Componente editoriale non supportato.');
      evidenceRefs(block).forEach(get);
    }
  }
  return { ...spec, lang: spec.lang ?? 'it', mode: spec.mode ?? 'executive', classification: spec.classification ?? 'riservato' };
}

function sourceKey(id) {
  // Chromium uses fragment names as PDF destination names. Short IDs stay within PDF name-token limits.
  return `e-${createHash('sha256').update(id).digest('hex').slice(0, 20)}`;
}

function docContext(spec, dataset, analysis) {
  const dictionary = locales[spec.lang];
  const items = evidenceIndex(dataset, analysis);
  const reported = [...new Set(spec.sections.flatMap(section => section.blocks.flatMap(evidenceRefs)))];
  const cited = new Map(reported.map((id, i) => [id, `E${i + 1}`]));
  const get = id => items.get(id);
  const ref = id => `<a class="ref" href="#${sourceKey(id)}" title="${escape(dictionary.evidenceRef)} ${escape(cited.get(id))}">[${escape(cited.get(id))}]</a>`;
  const value = id => {
    const data = get(id);
    return hasValue(data) ? escape(formatValue(data.value, data.unit, spec.lang)) : '—';
  };
  const state = id => {
    const data = get(id);
    return `<span class="state ${data.status}">${escape(statusLabel(data.status, spec.lang))}</span>`;
  };
  return { spec, dataset, dictionary, reported, cited, get, ref, value, state };
}

function prose(block, { dictionary, ref, value, get, spec }) {
  const chunks = [];
  let end = 0;
  for (const token of block.text.matchAll(evidenceToken)) {
    const id = token[1];
    chunks.push(escape(block.text.slice(end, token.index)), `<strong>${value(id)}</strong>${ref(id)}`);
    if (get(id).status === 'partial') chunks.push(` <span class="state partial">(${escape(statusLabel('partial', spec.lang))})</span>`);
    end = token.index + token[0].length;
  }
  chunks.push(escape(block.text.slice(end)));
  const refs = block.refs?.length ? `<div class="refs">${block.refs.map(ref).join(' ')}</div>` : '';
  return `<div class="block callout ${block.kind}"><p class="kind">${escape(dictionary[block.kind])}</p>${block.title ? `<h3>${escape(block.title)}</h3>` : ''}<p>${chunks.join('')}</p>${refs}</div>`;
}

function createTable(headers, rows, { numeric = [], klass = '', rowIds = [] } = {}) {
  const head = headers.map((cell, i) => `<th scope="col"${numeric.includes(i) ? ' class="numeric"' : ''}>${cell}</th>`).join('');
  return `<div class="table-scroll"><table class="${klass}"><thead><tr>${head}</tr></thead><tbody>${rows.map((row, i) => `<tr${rowIds[i] ? ` id="${rowIds[i]}"` : ''}>${row.map((cell, j) =>
    j === 0 ? `<th scope="row">${cell}</th>` : `<td${numeric.includes(j) ? ' class="numeric"' : ''}>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function exhibit(block, { spec, dictionary, get, ref, value, state }) {
  const head = block.title ? `<h3>${escape(block.title)}</h3>` : '';
  if (block.type === 'kpi') return `<div class="block">${head}<div class="kpis">${block.entries.map(entry => `<div class="kpi"><p class="kpi-label">${escape(entry.label)}</p><p class="kpi-value">${value(entry.ref)}</p><p>${state(entry.ref)} ${ref(entry.ref)}</p></div>`).join('')}</div></div>`;
  if (block.columns?.length) {
    const columns = block.columns.map(column => escape(column.label));
    const rows = block.entries.map(entry => [escape(entry.label), ...block.columns.map(column => {
      const id = entry.refs[column.key];
      return `${value(id)} ${ref(id)}<br>${state(id)}`;
    })]);
    return `<div class="block">${head}${createTable([dictionary.label, ...columns], rows, { numeric: block.columns.map((_, i) => i + 1) })}</div>`;
  }
  const entries = block.type === 'ranking' ? [...block.entries].sort((a, b) => get(b.ref).value - get(a.ref).value || a.label.localeCompare(b.label, spec.lang)) : block.entries;
  const rows = entries.map(entry => {
    const position = block.type === 'ranking' ? `${entries.findIndex(candidate => get(candidate.ref).value === get(entry.ref).value) + 1}. ` : '';
    return [`${position}${escape(entry.label)}`, value(entry.ref), state(entry.ref), ref(entry.ref)];
  });
  return `<div class="block">${head}${createTable([dictionary.label, dictionary.value, dictionary.state, dictionary.reference], rows, { numeric: [1] })}</div>`;
}

function figure(block, context, chartId) {
  const { dictionary, spec: { lang }, get, ref } = context;
  const title = block.title ?? dictionary.metric;
  const data = chartData(block, get);
  const drawn = drawChart(block.type, data, chartId, lang, title);
  const legend = drawn.legend.length ? `<ul class="legend">${drawn.legend.map(([label, color]) => `<li><span class="swatch" aria-hidden="true" style="background:${color}"></span>${escape(label)}</li>`).join('')}</ul>` : '';
  const partial = data.points.some(point => point.result.status === 'partial' || point.xResult?.status === 'partial');
  const renderNum = (n, unit) => n === null ? '—' : escape(formatValue(n, unit, lang));
  const rows = data.series.flatMap(series => series.points.map(point => {
    const y = [escape(`${series.label} · ${point.label}`), renderNum(point.value, point.unit)];
    if (point.xResult) y.push(renderNum(point.x, point.xResult.unit));
    const status = escape([statusLabel(point.result.status, lang), point.xResult ? statusLabel(point.xResult.status, lang) : null].filter(Boolean).join(' / '));
    return [...y, status, [ref(point.ref), point.xRef ? ref(point.xRef) : ''].filter(Boolean).join(' ')];
  }));
  const headers = [dictionary.label, block.type === 'scatter' ? 'Y' : dictionary.value, ...(block.type === 'scatter' ? ['X'] : []), dictionary.state, dictionary.reference];
  const frequencies = drawn.bins ? createTable([dictionary.interval, dictionary.frequency, dictionary.reference], drawn.bins.map(bin =>
    [escape(bin.label), String(bin.points.length), bin.points.map(point => ref(point.ref)).join(' ')]), { numeric: [1] }) : '';
  const noData = drawn.svg ? '' : `<p class="plot-note">${escape(dictionary.noValues)}</p>`;
  const hints = [drawn.blocked ? dictionary.noStack : '', partial ? dictionary.partialNote : ''].filter(Boolean).map(label => `<p class="plot-note">${escape(label)}</p>`).join('');
  const sources = [...new Set(evidenceRefs(block))].map(ref).join(' ');
  const annotations = (block.annotations ?? []).map(item => `<p class="plot-note">${escape(item.text)} ${ref(item.ref)}</p>`).join('');
  return `<figure class="block figure"><figcaption>${escape(title)}</figcaption>${legend}${drawn.svg}${noData}${hints}${annotations}<p class="refs">${sources}</p><details><summary>${escape(dictionary.data)}</summary>${createTable(headers, rows, { numeric: block.type === 'scatter' ? [1, 2] : [1] })}${frequencies}</details></figure>`;
}

function labelForOrg(dataset, orgId) {
  const organizations = dataset.organizations;
  return organizations.find(org => org.id === orgId)?.name ?? (orgId == null ? '' : `#${orgId}`);
}

function flattenSource(source) {
  if (Array.isArray(source)) return source.join(', ');
  if (typeof source === 'string') return source;
  return '';
}

function sourceScope(item, dataset, dictionary) {
  const org = labelForOrg(dataset, item.orgId);
  const event = (dataset.events ?? []).find(event => event.id === item.eventId);
  const period = item.period ? `${item.period.from} / ${item.period.to} (${dictionary.until})` : '';
  const matchup = event?.home && event?.away ? `${event.home} / ${event.away}` : item.eventId == null ? '' : `#${item.eventId}`;
  const timestamp = item.timestamp?.replace(/\.\d+(?=Z|[+-]\d{2}:\d{2}$)/, '').replace('T', ' ').replace(/Z$/, ' UTC');
  return [org, matchup, period, timestamp].filter(Boolean).map(escape).join('<br>');
}

function renderSources(context) {
  const { dictionary: d, spec, dataset, reported, cited, get, ref, value, state } = context;
  if (!reported.length) return `<p>${escape(d.noExhibits)}</p>`;
  const rows = reported.map(id => {
    const item = get(id);
    const source = item.kind === 'derived' ? [d.derived, item.op].filter(Boolean).join(' · ') :
      [d[item.kind] ?? item.kind, item.tool, flattenSource(item.source)].filter(Boolean).join(' · ');
    const components = ['numerator', 'denominator'].filter(key => readable.has(item.status) && Number.isFinite(item[key])).map(key =>
      `${d[key]} ${formatValue(item[key], '', spec.lang)}`).join(' · ');
    const lineage = item.kind === 'derived' ? item.inputIds.filter(sourceId => cited.has(sourceId)).slice(0, 12).map(ref).join(' ') : '';
    const completeLineage = item.kind === 'derived' && item.inputIds.length ? `<span class="source-detail">${escape(d.inputLedger)}</span>` : '';
    return [escape(cited.get(id)), `<strong>${escape(item.metric)}</strong><span class="source-detail">${escape(source)}</span><code class="source-detail">${escape(id)}</code>${lineage ? `<span class="source-detail">${lineage}</span>` : ''}`,
      `<div class="source-scope">${sourceScope(item, dataset, d)}${completeLineage}</div>`, `${value(id)}<br>${state(id)}${components ? `<span class="source-detail">${escape(components)}</span>` : ''}`];
  });
  return createTable([d.reference, d.metric, d.scope, d.value], rows, { klass: 'sources', rowIds: reported.map(sourceKey) });
}

function renderCoverage({ dictionary: d, spec, dataset }) {
  const statuses = [...new Set(dataset.observations.map(item => item.status))].map(key => statusLabel(key, spec.lang));
  const notices = dataset.limitations.map(message => `<li>${escape(message)}</li>`);
  const approvalStates = [...new Set(dataset.coverage.flatMap(item => (item.approval ?? item.reports ?? []).map(report => `${report.profile} · ${report.status}`)))];
  const observed = statuses.length ? `${d.state} · ${statuses.join(' / ')}` : d.noCoverage;
  const approval = approvalStates.length ? `<div class="block"><h3>${escape(d.reportCoverage)}</h3><p>${escape(d.approvedStates)} · ${escape(approvalStates.join(' / '))}</p></div>` : '';
  return `<div class="block"><p>${escape(observed)}</p></div>${approval}${notices.length ? `<ul class="block">${notices.join('')}</ul>` : ''}`;
}

function renderCatalog({ dictionary: d, spec, dataset, reported, get }) {
  const used = new Set(reported.map(id => get(id).metric));
  const rows = dataset.metrics.filter(metric => used.has(metric.code)).map(metric => [
    `<code>${escape(metric.code)}</code><span class="source-detail">${escape(metric.version)}</span>`,
    `${escape(metric.description ?? metric.formula)}<span class="source-detail">${escape(unitLabel(metric.unit, spec.lang))} · ${escape(metric.aggregation)}</span>`,
    `${escape(metric.method)}<span class="source-detail">${escape(metric.population)}</span>`,
  ]);
  return rows.length ? `<div class="block">${createTable([d.metric, d.formula, d.method], rows, { klass: 'catalog' })}</div>` : '';
}

function renderHtml(spec, dataset, analysis) {
  const context = docContext(spec, dataset, analysis);
  const d = context.dictionary;
  const meta = [[d.period, `${dataset.period.from} / ${dataset.period.to} (${d.until})`], [d.generation, dataset.generation],
    [d.registry, dataset.registryVersion], [d.profile, dataset.sourceProfile], ...(spec.audience ? [[d.audience, spec.audience]] : []),
    ...((dataset.dataAsOf ?? dataset.capturedThrough) ? [[d.dataAsOf, dataset.dataAsOf ?? dataset.capturedThrough]] : []),
    ...(dataset.acquiredThrough ? [[d.captured, dataset.acquiredThrough]] : [])];
  const nav = spec.sections.map((section, index) => [`section-${index + 1}`, section.title]);
  nav.push(['quality', d.dataQuality], ['sources', d.sources]);
  const body = spec.sections.map((section, i) => {
    const blocks = section.blocks.map((block, j) => {
      if (proseTypes.has(block.type)) return prose(block, context);
      if (exhibitTypes.has(block.type)) return exhibit(block, context);
      return figure(block, context, `chart-${i + 1}-${j + 1}`);
    });
    return `<section id="section-${i + 1}"${section.pageBreak && i ? ' class="section-break"' : ''}><header class="section-head"><h2>${escape(section.title)}</h2></header>${blocks.join('')}</section>`;
  }).join('');
  const heading = (id, label, content) => `<section id="${id}"><header class="section-head"><h2>${escape(label)}</h2></header>${content}</section>`;
  const mark = '<span class="mark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M13 1L4 13h7l-1 10 10-13h-7z"/></svg></span>';
  const catalog = renderCatalog(context);
  return `<!doctype html><html lang="${spec.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(spec.title)} · ABX Intelligence Studio</title><style>${css}</style></head>
<body class="${spec.mode}"><div class="sheet"><header class="cover"><div class="cover-brand">${mark}<span class="wordmark">ArenaBoost<b>X</b></span></div><div><p class="overline">Intelligence Studio · ${escape(d[spec.mode])}</p><h1>${escape(spec.title)}</h1>${spec.subtitle ? `<p class="subtitle">${escape(spec.subtitle)}</p>` : ''}${dataset.synthetic ? `<p class="synthetic">${escape(d.synthetic)}</p>` : ''}</div><div><p class="overline">${escape(d.classification[spec.classification])}</p><dl>${meta.map(([label, data]) => `<div><dt>${escape(label)}</dt><dd>${escape(data)}</dd></div>`).join('')}</dl></div></header>
<nav class="contents" aria-label="${escape(d.contents)}"><h2 class="overline">${escape(d.contents)}</h2><ul>${nav.map(([id, title]) => `<li><a href="#${id}">${escape(title)}</a></li>`).join('')}</ul></nav>
<main>${body}${heading('quality', d.dataQuality, renderCoverage(context))}${heading('sources', d.sources, `${renderSources(context)}${catalog ? `<div class="block"><h3>${escape(d.catalog)}</h3>${catalog}</div>` : ''}`)}</main>
<footer class="endnote">ArenaBoostX Intelligence Studio · ${escape(d.classification[spec.classification])}${dataset.synthetic ? ` · ${escape(d.synthetic)}` : ''}</footer></div></body></html>\n`;
}

function csvCell(value) {
  if (value == null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  const cell = String(value);
  const safe = /^[=+\-@\t\r\n]/.test(cell.trimStart()) || /^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function observationsCsv(dataset) {
  const header = ['id', 'metric', 'description', 'value', 'unit', 'numerator', 'denominator', 'status', 'kind', 'org_id', 'event_id', 'from', 'to_exclusive', 'method', 'population', 'definition_version', 'source', 'tool', 'generation', 'timestamp', 'synthetic'];
  const definitions = new Map(dataset.metrics.map(metric => [metric.code, metric]));
  const rows = dataset.observations.filter(hasValue).map(item => [item.id, item.metric, definitions.get(item.metric)?.description, item.value,
    item.unit, item.numerator, item.denominator, item.status, item.kind, item.orgId, item.eventId, item.period.from, item.period.to, item.method,
    item.population, item.version, flattenSource(item.source), item.tool, item.generation, item.timestamp, String(dataset.synthetic)]);
  return `\uFEFF${header.join(',')}\r\n${rows.map(fields => fields.map(csvCell).join(',')).join('\r\n')}${rows.length ? '\r\n' : ''}`;
}

async function findBrowser() {
  const preferred = process.env.ABX_STUDIO_BROWSER;
  if (preferred) {
    if (!isAbsolute(preferred)) throw new Error('ABX_STUDIO_BROWSER deve essere il percorso assoluto di Chrome, Edge o Chromium.');
    await access(preferred);
    return preferred;
  }
  const windowsRoots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidates = process.platform === 'win32' ? windowsRoots.flatMap(root => [join(root, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')]) : process.platform === 'darwin' ?
    ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium'] :
    ['/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/microsoft-edge', '/opt/google/chrome/chrome'];
  for (const candidate of candidates) {
    try { await access(candidate); return candidate; } catch { /* try the next installed browser */ }
  }
  throw new Error('Per il PDF serve un browser Chromium locale. Configurare il percorso assoluto con ABX_STUDIO_BROWSER.');
}

async function launchBrowser(executable, htmlPath, pdfPath, profilePath) {
  const browserArgs = ['--headless=new', '--disable-gpu', '--disable-extensions', '--disable-background-networking', '--disable-sync',
    '--disable-component-update', '--no-first-run', '--no-default-browser-check', '--no-pdf-header-footer',
    `--user-data-dir=${profilePath}`, `--print-to-pdf=${pdfPath}`, pathToFileURL(htmlPath).href];
  let command = executable;
  let args = browserArgs;
  let options = { stdio: 'ignore', windowsHide: true };
  if (process.platform === 'win32') {
    // The Windows desktop launcher can start Chromium's sandboxed children from a restricted process.
    // Arguments are read as JSON data by a fixed launcher, with no interpolation into PowerShell code.
    command = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    args = ['-NoProfile', '-NonInteractive', '-Command', [
      '$ErrorActionPreference = "Stop"',
      '$flags = @($env:ABX_STUDIO_PRINT_ARGS | ConvertFrom-Json | ForEach-Object { if ($_ -match "\\s") { [char]34 + $_ + [char]34 } else { $_ } })',
      '$browser = Start-Process -FilePath $env:ABX_STUDIO_PRINT_EXE -ArgumentList $flags -WindowStyle Hidden -PassThru',
      'if (-not $browser.WaitForExit(48000)) { $browser.Kill(); $browser.WaitForExit(); exit 1 }',
      'exit $browser.ExitCode',
    ].join('\n')];
    options = { ...options, env: { ...process.env, ABX_STUDIO_PRINT_EXE: executable, ABX_STUDIO_PRINT_ARGS: JSON.stringify(browserArgs) } };
  }
  return new Promise((ok, reject) => {
    const child = spawn(command, args, options);
    const timeout = setTimeout(() => { child.kill(); reject(new Error('Timeout del renderer PDF.')); }, 55_000);
    child.once('error', () => { clearTimeout(timeout); reject(new Error('Avvio del browser PDF non riuscito.')); });
    child.once('close', code => { clearTimeout(timeout); if (code === 0) ok(); else reject(new Error('Il renderer PDF non ha completato la stampa.')); });
  });
}

async function inspectPdf(pdfPath) {
  const pdf = await readFile(pdfPath);
  const raw = pdf.toString('latin1');
  const pages = [...raw.matchAll(/\/Type\s*\/Page\b/g)].length;
  if (!raw.startsWith('%PDF-') || !/startxref\s+\d+\s+%%EOF\s*$/.test(raw) || pages < 2) throw new Error('PDF non valido o copertina e contenuti non separati.');
  return { pages, bytes: pdf.length, visual: 'pending' };
}

async function printPdf(htmlPath, pdfPath, stage) {
  const executable = await findBrowser();
  const maximumAttempts = process.platform === 'win32' ? 2 : 1;
  let failure;
  for (let attempt = 1; attempt <= maximumAttempts; attempt++) {
    const candidate = join(stage, `print-${attempt}.pdf`);
    let launchFailure;
    try { await launchBrowser(executable, htmlPath, candidate, join(stage, `profile-${attempt}`)); }
    catch (error) { launchFailure = error; }
    try {
      // The Windows launcher can report a nonzero exit after the final file was already written.
      const verified = await inspectPdf(candidate);
      await rename(candidate, pdfPath);
      return { ...verified, attempts: attempt };
    } catch (error) {
      failure = launchFailure ?? error;
    }
  }
  if (failure?.code === 'ENOENT') throw new Error('Il renderer PDF non ha prodotto un documento verificabile.');
  throw failure;
}

function auditHtml(html) {
  const ids = [...html.matchAll(/ id="([^"<>]+)"/g)].map(match => match[1]);
  const known = new Set(ids);
  if (known.size !== ids.length || [...html.matchAll(/ href="#([^"<>]+)"/g)].some(match => !known.has(match[1])) ||
      /<(?:script|iframe|form|object|embed)\b/i.test(html)) throw new Error('Integrità dei riferimenti HTML non verificata.');
  return { anchors: known.size, bytes: Buffer.byteLength(html), selfContained: true };
}

const outputNames = { html: 'report.html', pdf: 'report.pdf', json: 'dataset.json', csv: 'data.csv' };

export async function renderReport({ spec, dataset, analysis, calculations = [], outDir, formats = ['html', 'pdf', 'json', 'csv'] }) {
  assertDataset(dataset);
  if ((analysis !== undefined || calculations.length) && !validateAnalysis(dataset, calculations, analysis).valid) {
    throw new Error('Analisi incoerente con i calcoli deterministici del dataset.');
  }
  const normalized = validateSpec(spec, dataset, analysis);
  assertArray(formats, 1, 4, 'formati');
  if (formats.some(format => !Object.hasOwn(outputNames, format)) || new Set(formats).size !== formats.length) throw new Error('Formati di esportazione non validi.');
  const target = resolve(outDir);
  await mkdir(target, { recursive: true, mode: 0o700 });
  const stage = await mkdtemp(join(target, '.abx-render-'));
  const files = [];
  const qa = { automatic: 'pass', formats: {} };
  try {
    if (formats.some(format => ['html', 'pdf'].includes(format))) {
      const html = renderHtml(normalized, dataset, analysis);
      qa.formats.html = auditHtml(html);
      await writeFile(join(stage, outputNames.html), html, { mode: 0o600 });
    }
    if (formats.includes('pdf')) qa.formats.pdf = await printPdf(join(stage, outputNames.html), join(stage, outputNames.pdf), stage);
    if (formats.includes('json')) {
      const json = `${JSON.stringify(dataset, null, 2)}\n`;
      JSON.parse(json);
      qa.formats.json = { bytes: Buffer.byteLength(json) };
      await writeFile(join(stage, outputNames.json), json, { mode: 0o600 });
    }
    if (formats.includes('csv')) {
      const csv = observationsCsv(dataset);
      qa.formats.csv = { observations: dataset.observations.filter(hasValue).length, bytes: Buffer.byteLength(csv) };
      await writeFile(join(stage, outputNames.csv), csv, { mode: 0o600 });
    }
    for (const format of formats) {
      const filename = outputNames[format];
      await copyFile(join(stage, filename), join(target, filename), constants.COPYFILE_EXCL);
      files.push(filename);
    }
    return { files, qa };
  } catch (error) {
    await Promise.all(files.map(file => unlink(join(target, file))));
    throw error;
  } finally {
    const placed = relative(target, resolve(stage));
    if (dirname(resolve(stage)) === target && placed.startsWith('.abx-render-') && !placed.includes(sep)) {
      await rm(stage, { recursive: true, force: true, maxRetries: 6, retryDelay: 100 });
    }
  }
}
