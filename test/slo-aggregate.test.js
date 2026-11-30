import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeSLOs } from '../scripts/lib/slo.mjs';

// The headline used to be computed from unresolvedBreachCount alone. A partial
// window sets breached=false, so availability 92.64% against a 99.5% target
// printed overall:"ok" while the number sat in the measurements. These tests
// are the negative control for that 25/11 artifact.

const measurement = (id, overrides = {}) => ({
  id,
  target: 99.5,
  want: 'up',
  status: 'ok',
  value: 99.8,
  breached: false,
  partialWindow: false,
  ...overrides,
});

test('all objectives measured and within target is ok', () => {
  const summary = summarizeSLOs({
    availability: measurement('availability'),
    errorRate: measurement('errorRate', { target: 1, want: 'down', value: 0.4 }),
  });
  assert.equal(summary.overall, 'ok');
  assert.deepEqual(summary.gaps, []);
  assert.deepEqual(summary.observedMisses, []);
  assert.equal(summary.unresolvedBreachCount, 0);
});

test('partial window with a bad value is degraded, not ok and not a certified breach', () => {
  // The actual 25/11 shape: 8.06/30 days, value below target, status unknown,
  // breached false. The headline must still refuse to say "ok".
  const summary = summarizeSLOs({
    availability: measurement('availability', {
      value: 92.6428,
      status: 'unknown',
      breached: false,
      partialWindow: true,
      coverageDays: 8.0625,
    }),
  });
  assert.equal(summary.overall, 'degraded');
  assert.deepEqual(summary.observedMisses, ['availability']);
  assert.equal(summary.unresolvedBreachCount, 0, 'the gate keeps its meaning');
});

test('unknown and null values are gaps and degrade the headline', () => {
  const summary = summarizeSLOs({
    latencyP95: measurement('latencyP95', { value: null, status: 'unknown' }),
    testPassRate: measurement('testPassRate', { value: undefined, status: 'unknown' }),
  });
  assert.equal(summary.overall, 'degraded');
  assert.deepEqual(summary.gaps.sort(), ['latencyP95', 'testPassRate']);
});

test('confirmed full-window breach without corrective action stays breach', () => {
  const summary = summarizeSLOs({
    availability: measurement('availability', { value: 83.14, status: 'breach', breached: true }),
  });
  assert.equal(summary.overall, 'breach');
  assert.deepEqual(summary.unresolvedBreaches, ['availability']);
  assert.equal(summary.unresolvedBreachCount, 1);
});

test('a breach with a corrective action on file does not fail the gate but is not ok', () => {
  const measurements = {
    availability: measurement('availability', { value: 83.14, status: 'breach', breached: true }),
  };
  const summary = summarizeSLOs(measurements, { availability: { owner: 'platform-team' } });
  assert.equal(summary.overall, 'degraded');
  assert.equal(summary.unresolvedBreachCount, 0);
  assert.deepEqual(summary.observedMisses, ['availability']);
});
