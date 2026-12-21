// Negative controls for the SPC gate. On 2026-11-18 the 8th daily snapshot
// made six perfectly constant metrics go red: hasRunSameSide used >=/<=, so a
// flat series (every value == mean) counted as "8 points above the mean".
// That was a gate bug, not a process signal — these tests hold the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { mean, stdev, hasRunSameSide, hasSteadyTrend, NON_SPC_METRICS } from '../scripts/lib/spc.mjs';

// Inventory counters (the first block of rows in scripts/metrics.mjs) grow by
// design; their direction is already gated there. Charting them made the run
// rules fire permanently once n reached 25 - metrics-trends failed on 19/12
// and 20/12 and the daily snapshot (the thing that grows the series) was lost.
test('inventory counters are excluded from SPC', () => {
  for (const key of ['tests', 'testFiles', 'routes', 'dependencies', 'i18nKeys', 'indexablePages', 'localizedPages']) {
    assert.ok(NON_SPC_METRICS.has(key), `${key} phai bi loai khoi SPC`);
  }
});

test('process metrics stay charted', () => {
  for (const key of ['deploymentFrequency', 'changeFailureRate', 'leadTimeDays', 'duplicateFunctions', 'orphanModules']) {
    assert.ok(!NON_SPC_METRICS.has(key), `${key} la chi so quy trinh, khong duoc loai`);
  }
});

test('a perfectly flat series is NOT out of control', () => {
  const flat = [2, 2, 2, 2, 2, 2, 2, 2, 2];
  assert.equal(mean(flat), 2);
  assert.equal(stdev(flat), 0);
  assert.equal(hasRunSameSide(flat, mean(flat)), false,
    'constant values sit on the mean, never strictly on one side');
});

test('eight strictly-above points ARE a run signal', () => {
  // mean of [1..8 plus one low] is still below the eight high points.
  const values = [0, 5, 5, 5, 5, 5, 5, 5, 5];
  assert.equal(hasRunSameSide(values, mean(values)), true);
});

test('eight strictly-below points ARE a run signal', () => {
  const values = [10, 5, 5, 5, 5, 5, 5, 5, 5];
  assert.equal(hasRunSameSide(values, mean(values)), true);
});

test('a flat series never triggers the steady-trend rule', () => {
  assert.equal(hasSteadyTrend([2, 2, 2, 2, 2, 2, 2, 2]), false);
});

test('a real steady increase still triggers the trend rule', () => {
  assert.equal(hasSteadyTrend([1, 2, 3, 4, 5, 6, 7, 8]), true);
});

// The documented rule (spc-control-chart.mjs) is SEVEN POINTS steadily
// increasing — six rises between seven points. The old code required seven
// rises (eight points), so the signal fired one snapshot late against its
// own specification.
test('exactly seven steadily increasing points trigger the trend rule', () => {
  assert.equal(hasSteadyTrend([1, 2, 3, 4, 5, 6, 7]), true);
});

test('six steadily increasing points do not yet trigger the trend rule', () => {
  assert.equal(hasSteadyTrend([1, 2, 3, 4, 5, 6]), false);
});

test('a flat step breaks a steady trend', () => {
  assert.equal(hasSteadyTrend([1, 2, 3, 4, 5, 5, 6]), false);
});

test('seven steadily decreasing points trigger the trend rule', () => {
  assert.equal(hasSteadyTrend([7, 6, 5, 4, 3, 2, 1]), true);
  // Reversal symmetry: negating a series must not change the verdict.
  const up = [3, 5, 6, 9, 10, 11, 15];
  assert.equal(hasSteadyTrend(up), hasSteadyTrend(up.map((v) => -v)));
});
