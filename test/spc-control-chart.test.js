// Negative controls for the SPC gate. On 2026-11-18 the 8th daily snapshot
// made six perfectly constant metrics go red: hasRunSameSide used >=/<=, so a
// flat series (every value == mean) counted as "8 points above the mean".
// That was a gate bug, not a process signal — these tests hold the fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { mean, stdev, hasRunSameSide, hasSteadyTrend, NON_SPC_METRICS, lastRebase, pointsAfter } from '../scripts/lib/spc.mjs';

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

// Rebase rules (2026-12-26, docs/CHANGE-PLAN-2026-12-26-SPC-REBASE-AFTER-CADENCE-SHIFT.md):
// the 22/12 deploy-cadence shift (deploymentFrequency 12.21 -> 23.02) made the
// pooled full-history mean describe nobody's process, so the chart rebases at
// the confirmed shift. These tests hold the rebased gate to its promises.
test('lastRebase picks the newest rebase; empty/absent means no rebase', () => {
  assert.equal(lastRebase(null), null);
  assert.equal(lastRebase([]), null);
  assert.equal(lastRebase(undefined), null);
  assert.equal(lastRebase(['2026-12-22T00:00:00.000Z']), '2026-12-22T00:00:00.000Z');
  assert.equal(
    lastRebase(['2026-12-22T00:00:00.000Z', '2026-12-01T00:00:00.000Z']),
    '2026-12-22T00:00:00.000Z',
    'mốc mới nhất thắng khi có nhiều rebase');
});

test('pointsAfter keeps only strictly-newer snapshots; no rebase keeps everything', () => {
  const history = [
    { timestamp: '2026-12-20T00:00:00.000Z', measurements: { a: 1 } },
    { timestamp: '2026-12-22T00:00:00.000Z', measurements: { a: 1 } },
    { timestamp: '2026-12-23T00:00:00.000Z', measurements: { a: 2 } },
  ];
  assert.equal(pointsAfter(history, null).length, 3, 'không rebase: toàn bộ history');
  const after = pointsAfter(history, '2026-12-22T00:00:00.000Z');
  assert.equal(after.length, 1, 'điểm NGAY tại mốc rebase thuộc quy trình cũ');
  assert.equal(after[0].timestamp, '2026-12-23T00:00:00.000Z');
});

test('a rebased shifted series is in control while the pooled series fires the run rule', () => {
  // The real shape of the 22/12 shift: a long old period around 12, then a
  // stable new period around 23. Pooled, every new point sits above the mean;
  // rebased, the new process is flat on its own mean.
  const oldPoints = Array.from({ length: 25 }, (_, i) => ({
    timestamp: `2026-11-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`,
    measurements: { deploymentFrequency: 12.21 },
  }));
  const newPoints = Array.from({ length: 6 }, (_, i) => ({
    timestamp: `2026-12-${String(23 + i).padStart(2, '0')}T00:00:00.000Z`,
    measurements: { deploymentFrequency: 23.02 },
  }));
  const history = [...oldPoints, ...newPoints];
  const pooled = history.map((h) => h.measurements.deploymentFrequency);
  assert.equal(hasRunSameSide(pooled, mean(pooled)), true,
    'trộn hai quy trình: gate đỏ vĩnh viễn — đúng chẩn đoán của 26/12');
  const rebased = pointsAfter(history, '2026-12-22T00:00:00.000Z')
    .map((h) => h.measurements.deploymentFrequency);
  assert.equal(hasRunSameSide(rebased, mean(rebased)), false,
    'cửa sổ sau rebase: quy trình mới ổn định quanh mean của chính nó');
  assert.equal(rebased.length, 6, 'cửa sổ mới chưa đủ MIN_SAMPLE — gate chỉ cảnh báo, không kết luận');
});

test('a rebase does not silence a genuinely out-of-control post-rebase process', () => {
  const values = Array.from({ length: 9 }, (_, i) => i + 1); // 1..9, steady rise
  assert.equal(hasSteadyTrend(values), true,
    'quy trình mới tự vượt giới hạn vẫn bị bắt: xu hướng tăng liên tục vẫn bắn tín hiệu');
  assert.equal(hasRunSameSide([0, 5, 5, 5, 5, 5, 5, 5, 5], mean([0, 5, 5, 5, 5, 5, 5, 5, 5])), true,
    'run rule vẫn hoạt động trên cửa sổ sau rebase');
});
