import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { analyze } from '../src/analysis.mjs';
import { renderReport, validateSpec } from '../src/render.mjs';

const generation = 'fixture-visuals';
const count = { code: 'future.example', description: '=Formula text, treated as a CSV cell', unit: 'count', version: '1',
  method: 'observed_count', population: 'Osservazioni per incontro', aggregation: 'sum', source: ['fixture'] };
const ratio = { ...count, code: 'future.ratio', description: 'Esiti su opportunità', unit: 'percent', method: 'ratio_fixture', aggregation: 'weighted_ratio' };
const unique = { ...count, code: 'future.people', description: 'Unici di gara', aggregation: 'event_only' };
const orgs = [{ id: 1, name: 'Club Alfa' }, { id: 2, name: 'Club Beta' }];
const first = { from: '2026-01-03', to: '2026-01-04' };
const second = { from: '2026-01-10', to: '2026-01-11' };

function obs(id, metric, orgId, eventId, period, status, numbers = {}) {
  return { id, metric: metric.code, unit: metric.unit, version: metric.version, method: metric.method, population: metric.population,
    source: metric.source, kind: 'materialized', status, orgId, eventId, period, tool: 'get_matchday_kpis', generation, ...numbers };
}

function fixture() {
  return { schemaVersion: 'abx-studio-dataset/1', generation, registryVersion: 'fixture-v1', sourceProfile: 'synthetic_fixture', synthetic: true,
    organizations: orgs, metrics: [count, ratio, unique], period: { from: '2026-01-01', to: '2026-02-01' }, grain: 'event', limitations: ['Fixture sintetica.'],
    coverage: [], observations: [
      obs('a', count, 1, 1, first, 'published', { value: 10 }), obs('b', count, 1, 2, second, 'published', { value: 20 }),
      obs('c', count, 2, 3, first, 'published', { value: 30 }), obs('d', count, 2, 4, second, 'published', { value: 40 }),
      obs('ratio-a', ratio, 1, 1, first, 'published', { value: 25, numerator: 20, denominator: 80 }),
      obs('ratio-b', ratio, 1, 2, second, 'published', { value: 75, numerator: 30, denominator: 40 }),
      obs('ratio-c', ratio, 2, 3, first, 'suppressed'), obs('ratio-d', ratio, 2, 4, second, 'missing'),
      obs('unique-a', unique, 1, 1, first, 'published', { value: 10 }),
      obs('unique-b', unique, 1, 2, second, 'published', { value: 15 }),
    ] };
}

function spec(blocks, options = {}) {
  return { schemaVersion: 'abx-studio-report/1', title: 'Campione di prova', sections: [{ title: 'Analisi', blocks }], ...options };
}

function chart(type, ...series) {
  return { type, title: `Componente ${type}`, series };
}

function serie(label, ...points) {
  return { label, points: points.map(point => Array.isArray(point) ? { label: point[0], ref: point[1] } : point) };
}

function visualBlocks() {
  const alfa = serie('Club Alfa', ['Apertura', 'a'], ['Ritorno', 'b']);
  const beta = serie('Club Beta', ['Apertura', 'c'], ['Ritorno', 'd']);
  const ratioAlfa = serie('Club Alfa', ['Apertura', 'ratio-a'], ['Ritorno', 'ratio-b']);
  const ratioBeta = serie('Club Beta', ['Apertura', 'ratio-c'], ['Ritorno', 'ratio-d']);
  return [
    { type: 'narrative', kind: 'evidence', text: 'Il rapporto ponderato vale {{weighted-ratio}}.' },
    { type: 'narrative', kind: 'hypothesis', text: 'Il calendario potrebbe contribuire alla differenza osservata.', refs: ['a', 'b'] },
    { type: 'kpi', entries: [{ label: 'Valore pubblicato', ref: 'a' }, { label: 'Dato mancante', ref: 'ratio-d' }] },
    { type: 'table', columns: [{ label: 'Unità', key: 'volume' }, { label: 'Rapporto', key: 'ratio' }],
      entries: [{ label: 'Apertura', refs: { volume: 'a', ratio: 'ratio-a' } }] },
    { type: 'ranking', entries: [{ label: 'Ritorno', ref: 'b' }, { label: 'Apertura', ref: 'a' }] },
    chart('line', alfa, beta), chart('area', alfa), chart('bar', alfa), chart('sparkline', alfa), chart('grouped-bar', alfa, beta),
    chart('stacked-bar', alfa, beta), chart('donut', alfa), chart('heatmap', alfa, beta), chart('coverage', ratioAlfa, ratioBeta),
    chart('distribution', alfa), chart('scatter', serie('Gare osservate', { label: 'Apertura', ref: 'a', xRef: 'ratio-a' }, { label: 'Ritorno', ref: 'b', xRef: 'ratio-b' })),
    chart('funnel', serie('Passaggi', { label: 'Opportunità', ref: 'weighted-ratio', component: 'denominator' },
      { label: 'Esiti', ref: 'weighted-ratio', component: 'numerator' })),
  ];
}

const calculations = [{ id: 'weighted-ratio', metric: ratio.code, op: 'aggregate', ids: ['ratio-a', 'ratio-b'] }];

async function temporary(t) {
  const parent = resolve(tmpdir());
  const path = await mkdtemp(join(parent, 'abx-render-test-'));
  t.after(() => {
    if (dirname(resolve(path)) === parent) return rm(path, { recursive: true, force: true, maxRetries: 4 });
  });
  return path;
}

test('render all composable charts and tables with references, safe exports and reproducible HTML', async t => {
  const dir = await temporary(t);
  const dataset = fixture();
  const input = { spec: spec(visualBlocks()), dataset, calculations, analysis: analyze(dataset, calculations), formats: ['html', 'json', 'csv'] };
  const qa = await renderReport({ ...input, outDir: join(dir, 'first') });
  await renderReport({ ...input, outDir: join(dir, 'second') });
  assert.equal(qa.qa.automatic, 'pass');
  assert.deepEqual(qa.files, ['report.html', 'dataset.json', 'data.csv']);
  const html = await readFile(join(dir, 'first', 'report.html'), 'utf8');
  assert.equal(html, await readFile(join(dir, 'second', 'report.html'), 'utf8'));
  assert.equal([...html.matchAll(/<svg class="plot/g)].length, 12);
  assert.match(html, /<strong>41,6666667 %<\/strong><a class="ref"/);
  assert.match(html, /Riservato/);
  assert.match(html, /fixture-visuals/);
  assert.match(html, /Dati sintetici dimostrativi/);
  assert.match(html, /Soppresso/);
  assert.match(html, /Mancante/);
  assert.match(html, /numerat/i);
  assert.doesNotMatch(html, /<script\b|\{\{weighted-ratio\}\}/);
  assert.deepEqual(JSON.parse(await readFile(join(dir, 'first', 'dataset.json'), 'utf8')), dataset);
  const csv = await readFile(join(dir, 'first', 'data.csv'), 'utf8');
  assert.equal(csv.split('\r\n').length, 10);
  assert.match(csv, /'\=Formula text, treated as a CSV cell/);
  assert.doesNotMatch(csv, /ratio-c|ratio-d/);
});

test('reject unsupported text, references, edited statistics and incompatible charts', async t => {
  const dir = await temporary(t);
  const dataset = fixture();
  const analysis = analyze(dataset, calculations);
  assert.throws(() => validateSpec(spec([{ type: 'narrative', kind: 'evidence', text: 'Ci sono 400 schede.', refs: ['a'] }]), dataset, analysis), /numeri narrativi/);
  assert.throws(() => validateSpec(spec([{ type: 'narrative', kind: 'evidence', text: 'Dato {{ratio-c}}.' }]), dataset, analysis), /privo di valore/);
  assert.throws(() => validateSpec(spec([{ type: 'narrative', kind: 'interpretation', text: 'Vista da approfondire.' }]), dataset, analysis), /richiede evidenze/);
  assert.throws(() => validateSpec(spec([{ type: 'narrative', kind: 'methodology', text: 'Scrivere a contatto@example.com.' }]), dataset, analysis), /pubblicabile/);
  assert.throws(() => validateSpec(spec([{ type: 'kpi', entries: [{ label: 'Assente', ref: 'never-collected' }] }]), dataset, analysis), /sconosciuto/);
  assert.throws(() => validateSpec(spec([chart('line', serie('Unità diverse', ['A', 'a'], ['B', 'ratio-a']))]), dataset, analysis), /unità incompatibili/);
  assert.throws(() => validateSpec(spec([chart('donut', serie('Unici', ['A', 'unique-a'], ['B', 'unique-b']))]), dataset, analysis), /componenti additivi/);
  assert.throws(() => validateSpec(spec([chart('scatter', serie('Ambiti diversi', { label: 'A', ref: 'b', xRef: 'ratio-a' }))]), dataset, analysis), /stesso scope/);
  const modified = structuredClone(analysis);
  modified.results[0].value += 1;
  await assert.rejects(renderReport({ spec: spec(visualBlocks()), outDir: join(dir, 'rejected'), dataset, analysis: modified, calculations, formats: ['html'] }), /Analisi incoerente/);
  assert.deepEqual(await readdir(dir), []);
});

test('empty chart is explicit and failed publication leaves preexisting files intact', async t => {
  const dir = await temporary(t);
  const dataset = fixture();
  const report = spec([chart('line', serie('Nessuna misura', ['Apertura', 'ratio-c'], ['Ritorno', 'ratio-d']))]);
  await writeFile(join(dir, 'dataset.json'), 'existing');
  await assert.rejects(renderReport({ spec: report, dataset, outDir: dir, formats: ['html', 'json'] }), { code: 'EEXIST' });
  assert.deepEqual(await readdir(dir), ['dataset.json']);
  assert.equal(await readFile(join(dir, 'dataset.json'), 'utf8'), 'existing');
  await renderReport({ spec: report, dataset, outDir: dir, formats: ['html'] });
  const html = await readFile(join(dir, 'report.html'), 'utf8');
  assert.match(html, /Dati insufficienti/);
  assert.doesNotMatch(html, /<svg class="plot/);
});

test('local headless browser produces a real multipage PDF', { skip: process.env.ABX_STUDIO_TEST_PDF !== '1' }, async t => {
  const dir = await temporary(t);
  const dataset = fixture();
  const report = spec(visualBlocks(), { mode: 'analytical' });
  const result = await renderReport({ spec: report, dataset, analysis: analyze(dataset, calculations), calculations, outDir: dir, formats: ['html', 'pdf'] });
  assert.ok(result.qa.formats.pdf.pages >= 4);
  assert.equal(result.qa.formats.pdf.visual, 'pending');
  assert.equal((await readFile(join(dir, 'report.pdf'))).subarray(0, 5).toString('ascii'), '%PDF-');
});
