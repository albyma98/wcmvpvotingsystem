import { isPublicText } from './validate.mjs';

const schemaVersion = 'abx-studio-plan/1';
const allowedFields = new Set([
  'schemaVersion', 'objective', 'questions', 'audience', 'classification', 'organizations', 'eventIds',
  'lastEvents', 'period', 'metrics', 'approvedMetrics', 'grain', 'dimensions', 'comparisons', 'tools',
  'calculations', 'visualizations', 'outline', 'formats', 'language', 'depth', 'targetPages',
  'includeCoverage', 'expectedGeneration',
]);

export const reportFormats = ['pdf', 'html', 'json', 'csv'];

const validId = value => Number.isSafeInteger(value) && value > 0;
const text = (value, limit = 500) => isPublicText(value, limit);
const code = value => typeof value === 'string' && /^[a-zA-Z][a-zA-Z0-9_.-]{0,95}$/.test(value);
const list = (value, check, limit = 50) => Array.isArray(value) && value.length <= limit && value.every(check);
const unique = values => new Set(values).size === values.length;

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validatePlan(plan) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan) || plan.schemaVersion !== schemaVersion) {
    throw new Error('ReportPlan schemaVersion must be abx-studio-plan/1');
  }
  if (Object.keys(plan).some(key => !allowedFields.has(key))) throw new Error('Unknown ReportPlan field');
  if (!text(plan.objective, 1200)) throw new Error('A report objective is required');
  if (!list(plan.organizations, entry => validId(entry) || text(entry, 96), 30) || !unique(plan.organizations)) {
    throw new Error('Organizations must be distinct approved names, slugs or positive IDs');
  }
  if (!plan.period || Object.keys(plan.period).length !== 2 || !date(plan.period.from) || !date(plan.period.to) ||
      plan.period.from >= plan.period.to || Date.parse(plan.period.to) - Date.parse(plan.period.from) > 366 * 10 * 86400000) {
    throw new Error('Use an increasing Europe/Rome calendar range of at most ten years');
  }
  if (!list(plan.metrics, code, 40) || !unique(plan.metrics)) throw new Error('Choose distinct metric codes from discovery');
  if (!['event', 'month'].includes(plan.grain)) throw new Error('Invalid collection grain');
  if (plan.eventIds !== undefined && (!list(plan.eventIds, validId, 50) || !unique(plan.eventIds))) {
    throw new Error('Event identifiers must be distinct positive IDs');
  }
  if (plan.lastEvents !== undefined && (!validId(plan.lastEvents) || plan.lastEvents > 50)) throw new Error('Invalid lastEvents');
  if (plan.eventIds?.length && plan.lastEvents) throw new Error('Choose explicit events or lastEvents');
  if (plan.approvedMetrics !== undefined && (!list(plan.approvedMetrics, code, 20) || !unique(plan.approvedMetrics))) {
    throw new Error('Invalid approved report selection');
  }
  if (plan.grain === 'month' && (plan.eventIds?.length || plan.lastEvents || plan.approvedMetrics?.length)) {
    throw new Error('Event filters and approved metrics require event grain');
  }
  if (plan.calculations !== undefined) validateCalculations(plan.calculations);
  if (plan.formats !== undefined && (!list(plan.formats, value => reportFormats.includes(value)) ||
      !plan.formats.length || !unique(plan.formats))) throw new Error('Invalid or duplicate report formats');
  if (plan.includeCoverage !== undefined && typeof plan.includeCoverage !== 'boolean') throw new Error('Invalid coverage option');
  if (plan.expectedGeneration !== undefined && !text(plan.expectedGeneration, 128)) throw new Error('Invalid generation pin');
  if (plan.classification !== undefined && !['riservato', 'interno', 'condivisibile'].includes(plan.classification)) {
    throw new Error('Invalid confidentiality label');
  }
  if (plan.language !== undefined && !['it', 'en'].includes(plan.language)) throw new Error('Invalid report language');
  if (plan.targetPages !== undefined && (!validId(plan.targetPages) || plan.targetPages > 60)) throw new Error('Invalid page target');
  for (const key of ['questions', 'dimensions', 'comparisons', 'tools', 'visualizations', 'outline']) {
    if (plan[key] !== undefined && !list(plan[key], value => text(value))) throw new Error(`Invalid ReportPlan field ${key}`);
  }
  for (const key of ['audience', 'depth']) {
    if (plan[key] !== undefined && !text(plan[key], 120)) throw new Error(`Invalid ReportPlan field ${key}`);
  }
  return plan;
}

export function validateCalculations(calculations) {
  if (!list(calculations, value => value && typeof value === 'object' && !Array.isArray(value), 80)) {
    throw new Error('Invalid calculation list');
  }
  return calculations;
}

