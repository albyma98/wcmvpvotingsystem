import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { analyze, validateAnalysis } from './src/analysis.mjs';
import { collect, discover } from './src/collect.mjs';
import { openStdio } from './src/mcp.mjs';
import { reportFormats, validateCalculations, validatePlan } from './src/plan.mjs';
import { renderReport, validateSpec } from './src/render.mjs';
import { assertDataset, isPublicText } from './src/validate.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const reports = join(root, 'reports');
const byFormat = { html: 'report.html', pdf: 'report.pdf', csv: 'data.csv', json: 'dataset.json' };
const options = Object.fromEntries(['connection', 'plan', 'run', 'spec', 'formats', 'out', 'calculations', 'note'].map(name => [name, { type: 'string' }]));
options.help = { type: 'boolean', short: 'h' };
const usage = `ABX Intelligence Studio
  discover --connection FILE [--out FILE]
  collect  --connection FILE --plan FILE --run YYYY-MM-DD_name
  analyze  --run YYYY-MM-DD_name [--calculations FILE]
  render   --run YYYY-MM-DD_name --spec FILE [--formats html,pdf,json,csv]
  verify   --run YYYY-MM-DD_name
  review   --run YYYY-MM-DD_name --note NOTE
`;

async function readJson(path, limit = 16 * 1024 * 1024) {
  const info = await stat(path);
  if (!info.isFile() || info.size > limit) throw new Error('Invalid or oversized JSON file');
  const contents = await readFile(path, 'utf8');
  try {
    return JSON.parse(contents);
  } catch {
    throw new Error('Invalid JSON syntax');
  }
}

async function writeJson(path, value) {
  const temporary = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

function required(value, name) {
  if (!value) throw new Error(`Missing --${name}`);
  return value;
}

function safeRunName(name) {
  if (!/^\d{4}-\d{2}-\d{2}_[a-z0-9][a-z0-9-]{0,59}$/.test(name ?? '')) throw new Error('Use --run YYYY-MM-DD_name');
  return name;
}

async function directory(name, newRun = false) {
  await mkdir(reports, { mode: 0o700, recursive: true });
  if (!(await lstat(reports)).isDirectory()) throw new Error('Reports directory must be a local directory');
  const folder = join(reports, safeRunName(name));
  if (newRun) await mkdir(folder, { mode: 0o700 });
  if (!(await lstat(folder)).isDirectory()) throw new Error('Report folder must be a local directory');
  return folder;
}

async function withClient(file, run) {
  const path = resolve(required(file, 'connection'));
  const config = await readJson(path, 8 * 1024);
  const keys = new Set(['transport', 'command', 'args', 'cwd', 'timeoutMs']);
  if (!config || config.transport !== 'stdio' || Object.keys(config).some(key => !keys.has(key)) ||
      typeof config.command !== 'string' || !config.command || config.command.length > 1024 ||
      !Array.isArray(config.args) || config.args.length > 32 || config.args.some(arg => typeof arg !== 'string' || arg.length > 2048) ||
      (config.cwd !== undefined && typeof config.cwd !== 'string') ||
      (config.timeoutMs !== undefined && (!Number.isInteger(config.timeoutMs) || config.timeoutMs < 100 || config.timeoutMs > 120000))) {
    throw new Error('Invalid trusted stdio connection. Use a founder-owned executable and argv without credentials.');
  }
  const client = await openStdio({ ...config, cwd: config.cwd ? resolve(dirname(path), config.cwd) : process.cwd() });
  try {
    return await run(client);
  } finally {
    await client.close();
  }
}

async function inputs(folder) {
  const [plan, dataset] = await Promise.all(['report-plan.json', 'dataset.json'].map(name => readJson(join(folder, name))));
  validatePlan(plan);
  assertDataset(dataset, plan);
  return { plan, dataset };
}

async function digest(folder, name) {
  const path = join(folder, name);
  const info = await lstat(path);
  if (!info.isFile()) throw new Error(`Expected regular report file ${name}`);
  return createHash('sha256').update(await readFile(path)).digest('hex');
}

async function fingerprints(folder, formats) {
  const names = new Set(['report-plan.json', 'dataset.json', 'analysis.json', 'report-spec.json']);
  if (await exists(join(folder, 'calculations.json'))) names.add('calculations.json');
  for (const format of formats) names.add(byFormat[format]);
  return Object.fromEntries(await Promise.all([...names].map(async name => [name, await digest(folder, name)])));
}

async function exportReport(folder, spec, dataset, analysis, calculations, formats) {
  const stage = await mkdtemp(join(folder, '.render-'));
  try {
    const output = await renderReport({ spec, dataset, analysis, calculations, outDir: stage, formats });
    if (formats.includes('json')) {
      const exported = await readJson(join(stage, byFormat.json));
      if (JSON.stringify(exported) !== JSON.stringify(dataset)) throw new Error('Exported dataset differs from collected observations');
    }
    for (const format of formats.filter(value => value !== 'json')) {
      const name = byFormat[format];
      await rename(join(stage, name), join(folder, name));
    }
    return output;
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
}

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function main() {
  const { positionals, values } = parseArgs({ options, allowPositionals: true });
  const [command] = positionals;
  if (!command || command === 'help' || values.help) return process.stdout.write(usage);
  const accepted = {
    discover: ['connection', 'out'], collect: ['connection', 'plan', 'run'], analyze: ['run', 'calculations'],
    render: ['run', 'spec', 'formats'], verify: ['run'], review: ['run', 'note'],
  };
  if (!Object.hasOwn(accepted, command) || positionals.length !== 1 ||
      Object.keys(values).some(key => !accepted[command].includes(key))) throw new Error(usage);
  if (command === 'discover') {
    const catalog = await withClient(values.connection, discover);
    if (values.out) await writeFile(resolve(values.out), `${JSON.stringify(catalog, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    else console.log(JSON.stringify(catalog, null, 2));
    return;
  }
  if (command === 'collect') {
    safeRunName(values.run);
    const plan = validatePlan(await readJson(required(values.plan, 'plan'), 256 * 1024));
    const dataset = await withClient(values.connection, client => collect(client, plan));
    if (plan.expectedGeneration && plan.expectedGeneration !== dataset.generation) {
      throw new Error('Discovery generation changed. Refresh discovery and recheck the selected definitions.');
    }
    assertDataset(dataset, plan);
    const folder = await directory(values.run, true);
    await writeJson(join(folder, 'report-plan.json'), plan);
    await writeJson(join(folder, 'dataset.json'), dataset);
    console.log(JSON.stringify({ run: basename(folder), generation: dataset.generation, observations: dataset.observations.length, limitations: dataset.limitations }));
    return;
  }
  const folder = await directory(values.run);
  const { plan, dataset } = await inputs(folder);
  const calculationPath = join(folder, 'calculations.json');
  const analysisPath = join(folder, 'analysis.json');
  const validationPath = join(folder, 'validation.json');
  const override = values.calculations && validateCalculations(await readJson(values.calculations, 256 * 1024));
  const calculations = override || (await exists(calculationPath) ?
    validateCalculations(await readJson(calculationPath, 256 * 1024)) : plan.calculations ?? []);
  if (command === 'analyze') {
    const analysis = analyze(dataset, calculations);
    if (override) {
      await rm(validationPath, { force: true });
      await writeJson(calculationPath, override);
    }
    await writeJson(analysisPath, analysis);
    console.log(JSON.stringify(analysis, null, 2));
    return;
  }
  const specPath = join(folder, 'report-spec.json');
  if (command === 'render') {
    const spec = await readJson(required(values.spec, 'spec'), 512 * 1024);
    const analysis = analyze(dataset, calculations);
    const formats = values.formats?.split(',') ?? plan.formats ?? reportFormats;
    if (!formats.length || new Set(formats).size !== formats.length || formats.some(format => !reportFormats.includes(format))) {
      throw new Error('Unknown or duplicate output format');
    }
    validateSpec(spec, dataset, analysis);
    await rm(validationPath, { force: true });
    const output = await exportReport(folder, spec, dataset, analysis, calculations, formats);
    await writeJson(analysisPath, analysis);
    await writeJson(specPath, spec);
    const checksum = await fingerprints(folder, formats);
    await writeJson(validationPath, {
      schemaVersion: 'abx-studio-validation/1', generation: dataset.generation, formats, checksum,
      automatic: output.qa, visualReview: formats.includes('pdf') ? 'pending' : 'not_applicable',
    });
    console.log(JSON.stringify({ run: basename(folder), files: Object.keys(checksum), quality: output.qa }));
    return;
  }
  const [spec, analysis, validation] = await Promise.all([specPath, analysisPath, validationPath].map(path => readJson(path)));
  const checked = validateAnalysis(dataset, calculations, analysis);
  if (checked === false || checked?.valid === false) throw new Error('Saved analysis differs from a deterministic recalculation');
  validateSpec(spec, dataset, analysis);
  if (validation.generation !== dataset.generation || validation.schemaVersion !== 'abx-studio-validation/1' ||
      !Array.isArray(validation.formats) || validation.formats.some(value => !reportFormats.includes(value))) {
    throw new Error('Invalid saved validation manifest');
  }
  const checksum = await fingerprints(folder, validation.formats);
  if (Object.keys(checksum).length !== Object.keys(validation.checksum ?? {}).length ||
      !Object.entries(checksum).every(([name, hash]) => validation.checksum[name] === hash)) {
    throw new Error('Report files differ from their validated checksums');
  }
  if (command === 'review') {
    const note = required(values.note, 'note');
    if (!validation.formats.includes('pdf') || !isPublicText(note, 300)) throw new Error('Review requires a rendered PDF and a short note without personal data');
    validation.visualReview = 'confirmed_by_operator';
    validation.visualReviewNote = note;
    if (validation.automatic?.formats?.pdf) validation.automatic.formats.pdf.visual = validation.visualReview;
    await writeJson(validationPath, validation);
  }
  console.log(JSON.stringify({ verified: true, run: basename(folder), generation: dataset.generation, visualReview: validation.visualReview }));
}

main().catch(error => {
  process.stderr.write(`Studio: ${error.message}\n`);
  process.exitCode = 1;
});
