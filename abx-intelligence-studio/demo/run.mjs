import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { makeFixture } from './setup.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [games, ballots, openings, arrivals, conversion, registrations, duration, uniqueVoters] = [
  'direction.concluded_events', 'mvp.ballots', 'acquisition.managed_qr_openings',
  'acquisition.managed_qr_confirmed_arrivals', 'acquisition.managed_qr_conversion',
  'acquisition.matchday_registrations', 'engagement.measured_session_duration', 'mvp.observed_unique_voters',
];
const season = { from: '2025-01-01', to: '2025-09-01' };
const volumes = ['sponsor.measured_impressions', 'gaming.observed_game_starts', 'engagement.measured_active_hours'];
const january = { from: '2025-01-01', to: '2025-02-01' };
const february = { from: '2025-02-01', to: '2025-03-01' };
const clubs = ['Albatros Volley', 'Aurora Basket'];
const published = row => row?.status === 'published' || row?.status === 'partial';
const observations = (dataset, metric, orgId) => dataset.observations.filter(row => row.metric === metric &&
  (!orgId || row.orgId === orgId)).sort((a, b) => a.period.from.localeCompare(b.period.from) || a.orgId - b.orgId);
const row = (dataset, metric, orgId) => observations(dataset, metric, orgId)[0];
const point = (label, observation, extra = {}) => ({ label, ref: observation.id, ...extra });
const note = (kind, text, refs) => ({ type: 'narrative', kind, text, ...(refs ? { refs } : {}) });
const reference = evidence => `{{${evidence.id}}}`;
const section = (title, ...blocks) => ({ title, blocks });
const grid = (type, title, entries) => ({ type, title, entries });
const graphic = (type, title, ...series) => ({ type, title, series });
const track = (label, points) => ({ label, points });
const summary = (dataset, metric, title, type = 'line', orgId = 1) => graphic(type, title,
  track(title, observations(dataset, metric, orgId).map((item) => point(item.period.from.slice(0, 7), item))));

function template({ title, subtitle, audience, sections, executive = false }) {
  return {
    schemaVersion: 'abx-studio-report/1', title, subtitle, audience, classification: 'interno',
    lang: 'it', mode: executive ? 'executive' : 'analytical', sections,
  };
}

const cases = [
  {
    slug: 'matchday', objective: 'Quali ingressi misurati e quali segnali di partecipazione descrivono la singola gara?',
    plan: { organizations: [clubs[0]], period: january, eventIds: [1000],
      metrics: [ballots, uniqueVoters, openings, arrivals, conversion, registrations, duration, ...volumes], approvedMetrics: ['visitors'] },
    spec(dataset) {
      const votes = row(dataset, ballots);
      const qr = row(dataset, conversion);
      const active = row(dataset, duration);
      const signed = row(dataset, registrations);
      const approved = dataset.observations.find(item => item.kind === 'approved' && published(item));
      assert.equal(votes.value, 48);
      assert.equal(qr.numerator, 25);
      assert.equal(qr.denominator, 50);
      assert.equal(qr.value, 50);
      assert.equal(active.value, 12);
      assert.equal(signed.value, 16);
      assert.equal(approved?.value, 82);
      const observedVolumes = dataset.registryVersion === 'abx-analytics-2a.3' ? volumes.map(code => row(dataset, code)) : [];
      if (observedVolumes.length) {
        assert.deepEqual(observedVolumes.map(item => item.value), [24, 12, 0.04]);
        assert.deepEqual(observedVolumes.map(item => item.status), ['published', 'partial', 'partial']);
      }
      return template({ title: 'Dentro il matchday', subtitle: 'Acquisizione, voto e attenzione misurata', audience: 'Responsabile matchday', sections: [
        section('La gara in sintesi',
          note('evidence', `Il sistema ha misurato ${reference(votes)} schede e una conversione dei QR gestiti pari a ${reference(qr)}. La permanenza attiva osservata è ${reference(active)}.`),
          grid('kpi', 'Segnali principali', [point('Schede ricevute', votes), point('Registrazioni attribuite', signed), point('Tempo attivo misurato', active)])),
        ...(observedVolumes.length ? [section('Volumi misurati', grid('kpi', 'Sponsor, gioco e tempo attivo', observedVolumes.map((item, index) =>
          point(['Impression sponsor misurate', 'Avvii di gioco osservati', 'Ore attive misurate'][index], item))))] : []),
        section('Dal QR alla pagina', graphic('funnel', 'Aperture e arrivi confermati', track('QR gestiti', [
          point('Aperture', qr, { component: 'denominator' }), point('Arrivi confermati', qr, { component: 'numerator' }),
        ])), note('interpretation', 'Il funnel misura il percorso tracciato dal link gestito. L’arrivo confermato indica una pagina raggiunta.', [qr.id])),
        section('Che cosa racconta il report approvato',
          grid('table', 'Indicatore Engagement Report', [point('Visitatori approvati', approved)]),
          note('methodology', 'Visitatori approvati e votanti osservati rispondono a domande diverse. La provenienza del report è riportata insieme alla misura.', [approved.id, votes.id])),
        section('Verifica alla prossima gara', note('recommendation', 'Controllare la qualità degli ingressi tracciati prima del match e leggere separatamente conversione e attività.', [qr.id, active.id])),
      ] });
    },
  },
  {
    slug: 'season', objective: 'Quali tendenze stagionali sono osservabili per acquisizione e coinvolgimento?',
    plan: { organizations: [clubs[0]], period: season, grain: 'month', metrics: [games, conversion, registrations, duration, uniqueVoters],
      calculations: [
        { id: 'qr-jan', op: 'aggregate', metric: conversion, orgId: 1, period: january },
        { id: 'qr-shift', op: 'percentage_points', metric: conversion, baseline: { orgId: 1, period: january }, current: { orgId: 1, period: february } },
      ] },
    spec(dataset, analysis) {
      const curve = observations(dataset, conversion, 1);
      const first = curve[0];
      assert.equal(curve.length, 8);
      assert.equal(first.value, 50);
      assert.ok(curve.some(item => item.status === 'suppressed'));
      assert.ok(observations(dataset, uniqueVoters).every(item => item.status === 'not_aggregable' || item.status === 'suppressed'));
      const januaryFact = analysis.results.find(item => item.id === 'qr-jan' && item.value === 50) ?? first;
      return template({ title: 'La stagione, mese per mese', subtitle: 'Albatros Volley · Evoluzione e copertura', audience: 'Direzione società', sections: [
        section('Acquisizione', note('evidence', `Nel primo mese il rapporto osservato sugli ingressi QR gestiti è ${reference(januaryFact)}.`),
          summary(dataset, conversion, 'Conversione mensile dei QR gestiti')),
        section('Registrazione e attività', summary(dataset, registrations, 'Registrazioni attribuite', 'bar'),
          summary(dataset, duration, 'Tempo attivo medio nelle sessioni osservate', 'area'),
          note('limitation', 'La durata copre le sessioni misurate. I vuoti e le celle soppresse restano visibili nel calendario.')),
        section('Dove leggere con cautela', graphic('coverage', 'Copertura del tasso QR',
          track('Stato per mese', curve.map(item => point(item.period.from.slice(0, 7), item)))),
          note('methodology', 'I votanti unici restano una misura per partita. Un totale stagionale richiederebbe una deduplicazione tra gare.')),
      ] });
    },
  },
  {
    slug: 'comparative', objective: 'Come si confrontano le schede MVP delle ultime cinque gare delle due società?',
    plan: { organizations: clubs, period: season, lastEvents: 5, metrics: [ballots, duration],
      calculations: [{ id: 'albatros-mean', op: 'mean', metric: ballots, orgId: 1 }, { id: 'aurora-mean', op: 'mean', metric: ballots, orgId: 2 }] },
    spec(dataset, analysis) {
      const side = [observations(dataset, ballots, 1), observations(dataset, ballots, 2)];
      assert.deepEqual(side.map(items => items.length), [5, 5]);
      const means = analysis.results.map((item, index) => point(clubs[index], item));
      assert.ok(analysis.results.every(item => Number.isFinite(item.value)));
      return template({ title: 'Due società, le gare recenti', subtitle: 'Confronto descrittivo delle schede MVP', audience: 'Responsabili di società', executive: true, sections: [
        section('Il campione comparabile', grid('kpi', 'Media schede per gara', means),
          graphic('grouped-bar', 'Gare recenti dal meno al più recente', ...side.map((items, index) =>
            track(clubs[index], items.map((item, n) => point(`Gara ${n + 1}`, item))))),
          note('methodology', 'Il confronto allinea la posizione nella sequenza. La media descrive le gare osservate, senza aggiustamenti per sport o affluenza.', analysis.results.map(item => item.id))),
        section('Verifiche utili per un confronto successivo', note('recommendation', 'Affiancare un denominatore di opportunità di voto, quando disponibile, prima di interpretare i volumi come tassi di partecipazione.', analysis.results.map(item => item.id))),
      ] });
    },
  },
  {
    slug: 'executive', objective: 'Quali risultati, fragilità e priorità emergono nel perimetro delle società autorizzate?',
    plan: { organizations: [], period: season, grain: 'month', metrics: [games, ballots, conversion, registrations],
      calculations: [{ id: 'albatros-events', op: 'aggregate', metric: games, orgId: 1 }, { id: 'aurora-events', op: 'aggregate', metric: games, orgId: 2 }] },
    spec(dataset, analysis) {
      assert.deepEqual(dataset.organizations.map(item => item.id).sort(), [1, 2]);
      assert.deepEqual(analysis.results.map(item => item.value), [24, 24]);
      const qr = observations(dataset, conversion, 2);
      return template({ title: 'Executive Business Review', subtitle: 'Operatività, criticità e priorità misurabili', audience: 'Founder ArenaBoostX', executive: true, sections: [
        section('Risultati osservati', grid('kpi', 'Gare concluse nel perimetro', analysis.results.map((item, index) => point(clubs[index], item))),
          summary(dataset, games, 'Calendario concluso di Aurora Basket', 'bar', 2)),
        section('Criticità e opportunità', graphic('coverage', 'Disponibilità della misura QR', track(clubs[1], qr.map(item => point(item.period.from.slice(0, 7), item)))),
          note('interpretation', 'La copertura varia nel corso della stagione. La continuità del tracking merita un controllo prima di confrontare le prestazioni mensili.', qr.map(item => item.id))),
        section('Priorità operative', note('recommendation', 'Distinguere gli incidenti di raccolta dalle coorti protette e verificare la configurazione dei link gestiti prima della prossima sequenza di gare.', qr.map(item => item.id))),
      ] });
    },
  },
  {
    slug: 'exploration', objective: 'Gli arrivi da QR gestiti e la durata attiva descrivono le stesse gare nella prima parte della stagione?',
    plan: { organizations: [clubs[0]], period: { from: '2025-01-01', to: '2025-06-01' }, metrics: [conversion, duration, registrations],
      calculations: [{ id: 'duration-median', op: 'median', metric: duration, orgId: 1 }] },
    spec(dataset, analysis) {
      const times = observations(dataset, duration, 1);
      const qr = new Map(observations(dataset, conversion, 1).map(item => [item.eventId, item]));
      const matched = times.filter(item => published(item) && published(qr.get(item.eventId)));
      assert.ok(matched.length >= 5);
      const median = analysis.results.find(item => Number.isFinite(item.value));
      return template({ title: 'Dallo scan al tempo attivo', subtitle: 'Esplorazione di due segnali su perimetri distinti', audience: 'Founder · Analisi esplorativa', sections: [
        section('Le gare con entrambe le misure', graphic('scatter', 'Conversione QR e durata attiva', track(clubs[0],
          matched.map(item => point(item.period.from, item, { xRef: qr.get(item.eventId).id })))),
        note('limitation', 'Il confronto riguarda la stessa gara. Le sessioni attive e gli ingressi QR appartengono a popolazioni differenti.')), 
        section('La distribuzione del tempo attivo', graphic('distribution', 'Durata attiva media per gara', track('Durate pubblicabili', matched.map(item => point(item.period.from, item)))),
          ...(median ? [note('evidence', `La mediana delle durate osservate nel perimetro del piano è ${reference(median)}.`)] : [])),
        section('Ipotesi da approfondire', note('hypothesis', 'Le configurazioni di ingresso e le attività proposte potrebbero contribuire alle differenze. L’incrocio per gara non permette di attribuire un effetto ai QR.', matched.slice(0, 4).map(item => item.id)),
          note('recommendation', 'Verificare il percorso di ingresso e le opzioni disponibili nelle gare ai due estremi della distribuzione.', matched.slice(0, 4).map(item => item.id))),
      ] });
    },
  },
];

function studio(args) {
  const result = spawnSync(process.execPath, [join(root, 'studio.mjs'), ...args], { encoding: 'utf8', windowsHide: true,
    timeout: 240_000, maxBuffer: 8 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(result.stderr || `Studio ${args[0]} failed`);
  return JSON.parse(result.stdout);
}

async function savedDemo(folder, example) {
  try {
    const saved = JSON.parse(await readFile(join(folder, 'report-plan.json'), 'utf8'));
    if (saved.objective !== example.objective) throw new Error('Existing run is not the selected demonstration');
    const data = JSON.parse(await readFile(join(folder, 'dataset.json'), 'utf8'));
    if (data.synthetic !== true || data.sourceProfile !== 'synthetic_fixture') throw new Error('Existing run is not synthetic');
    return data;
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

const { values } = parseArgs({ options: { date: { type: 'string' }, suffix: { type: 'string' }, only: { type: 'string' }, resume: { type: 'boolean' } } });
const stamp = values.date ?? new Date().toISOString().slice(0, 10);
const suffix = values.suffix ? `-${values.suffix}` : '';
assert.match(stamp, /^\d{4}-\d{2}-\d{2}$/);
assert.match(suffix, /^(?:-[a-z0-9-]{1,14})?$/);
const examples = cases.filter(example => !values.only || example.slug === values.only);
if (!examples.length) throw new Error('Unknown demo name');
const scratch = await mkdtemp(join(tmpdir(), 'abx-studio-plans-'));
let fixture;
let catalog;
let connection = process.env.ABX_STUDIO_DEMO_CONNECTION;
try {
  for (const example of examples) {
    const run = `${stamp}_demo-${example.slug}${suffix}`;
    const folder = join(root, 'reports', run);
    const planFile = join(scratch, 'plan.json');
    const specFile = join(scratch, 'spec.json');
    let dataset = values.resume ? await savedDemo(folder, example) : null;
    if (!dataset) {
      if (!connection) {
        fixture = await makeFixture();
        connection = fixture.connection;
      }
      if (!catalog) {
        catalog = studio(['discover', '--connection', connection]);
        assert.equal(catalog.tools.length, 9);
        assert.equal(catalog.registryVersion, 'abx-analytics-2a.3');
        assert.equal(catalog.sourceProfile, 'synthetic_fixture');
      }
      const plan = {
        schemaVersion: 'abx-studio-plan/1', objective: example.objective, language: 'it', grain: 'event',
        classification: 'interno', includeCoverage: true, expectedGeneration: catalog.generation, ...example.plan,
      };
      assert.ok(plan.metrics.every(code => catalog.metrics.some(metric => metric.code === code)));
      await writeFile(planFile, JSON.stringify(plan));
      studio(['collect', '--connection', connection, '--plan', planFile, '--run', run]);
      dataset = JSON.parse(await readFile(join(folder, 'dataset.json'), 'utf8'));
    }
    assert.equal(dataset.synthetic, true);
    const analysis = studio(['analyze', '--run', run]);
    await writeFile(specFile, JSON.stringify(example.spec(dataset, analysis)));
    const rendered = studio(['render', '--run', run, '--spec', specFile]);
    assert.ok(rendered.files.includes('report.pdf'));
    const verified = studio(['verify', '--run', run]);
    assert.equal(verified.verified, true);
    console.log(JSON.stringify({ run, generation: dataset.generation, observations: dataset.observations.length, quality: rendered.quality }));
  }
} finally {
  await fixture?.close();
  await rm(scratch, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
}
