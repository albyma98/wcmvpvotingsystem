import assert from 'node:assert/strict';
import test from 'node:test';
import { validatePlan } from '../src/plan.mjs';

const seed = {
  schemaVersion: 'abx-studio-plan/1', objective: 'Confrontare attività e copertura',
  organizations: ['Club di prova'], period: { from: '2024-02-29', to: '2024-10-01' },
  grain: 'event', metrics: ['future.approved_count'], formats: ['html', 'json'],
};

test('accepts a calendar window over 90 days and an unknown-to-Studio metric', () => {
  assert.equal(validatePlan(seed), seed);
});

test('rejects invalid calendar dates, conflicting event selection and per-event filters on month buckets', () => {
  assert.throws(() => validatePlan({ ...seed, period: { ...seed.period, from: '2025-02-29' } }), /calendar range/);
  assert.throws(() => validatePlan({ ...seed, lastEvents: 5, eventIds: [1] }), /Choose explicit events/);
  assert.throws(() => validatePlan({ ...seed, grain: 'month', approvedMetrics: ['visitors'] }), /event grain/);
});

test('rejects undeclared data collection fields and non-supported formats', () => {
  assert.throws(() => validatePlan({ ...seed, connection: { command: 'other' } }), /Unknown ReportPlan field/);
  assert.throws(() => validatePlan({ ...seed, formats: ['xlsx'] }), /report formats/);
  assert.throws(() => validatePlan({ ...seed, objective: 'Scrivi a persona@example.test' }), /objective/);
});
