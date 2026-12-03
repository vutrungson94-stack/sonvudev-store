// Shared test environment, imported by every test file in this suite. The pure
// helpers under test do not read env, but the contract is one environment for
// the whole suite so a new file cannot pass here and fail on a fresh clone.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { percentile, round, analyzeCapacity } from '../scripts/lib/benchmark.mjs';

// The capacity verdict decides whether the owner spends money on a bigger VM.
// It must therefore be derived from measured levels, never default to green,
// and must say so when the evidence is missing.
test('percentile nearest-rank và round xử lý biên', () => {
  const asc = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  assert.equal(percentile(asc, 50), 50);
  assert.equal(percentile(asc, 95), 100);
  assert.equal(percentile([], 95), null);
  assert.equal(round(1.24), 1.2);
  assert.equal(round(1.25), 1.3);
  assert.equal(round(null), null);
  assert.equal(round(Number.NaN), null);
});

test('không có level nào thì verdict là unknown, không phải headroom', () => {
  const result = analyzeCapacity([]);
  assert.equal(result.verdict, 'unknown');
  assert.equal(result.insufficientData, true);
  assert.equal(result.saturatedAt, null);
});

test('p95 dưới target và rps tăng thì còn headroom', () => {
  const result = analyzeCapacity([
    { concurrency: 1, p95Ms: 40, rps: 100, errors: 0 },
    { concurrency: 2, p95Ms: 60, rps: 190, errors: 0 },
    { concurrency: 4, p95Ms: 90, rps: 360, errors: 0 },
  ], { targetMs: 400 });
  assert.equal(result.verdict, 'headroom');
  assert.equal(result.saturatedAt, null);
  assert.equal(result.plateauAt, null);
  assert.equal(result.insufficientData, false);
});

test('level đầu tiên vượt target p95 được báo đúng concurrency', () => {
  const result = analyzeCapacity([
    { concurrency: 1, p95Ms: 40, rps: 100, errors: 0 },
    { concurrency: 2, p95Ms: 120, rps: 190, errors: 0 },
    { concurrency: 4, p95Ms: 430, rps: 300, errors: 0 },
    { concurrency: 8, p95Ms: 900, rps: 310, errors: 0 },
  ], { targetMs: 400 });
  assert.equal(result.verdict, 'saturated');
  assert.equal(result.saturatedAt, 4, 'phải là level đầu tiên vượt, không phải level cuối');
});

test('lỗi ở bất kỳ level nào cũng là tín hiệu bão hoà', () => {
  const result = analyzeCapacity([
    { concurrency: 1, p95Ms: 40, rps: 100, errors: 0 },
    { concurrency: 2, p95Ms: 80, rps: 180, errors: 2 },
  ], { targetMs: 400 });
  assert.equal(result.verdict, 'saturated');
  assert.equal(result.saturatedAt, 2);
});

test('rps không tăng nữa mà latency đang tăng thì báo plateau', () => {
  const result = analyzeCapacity([
    { concurrency: 1, p95Ms: 40, rps: 100, errors: 0 },
    { concurrency: 2, p95Ms: 60, rps: 190, errors: 0 },
    { concurrency: 4, p95Ms: 80, rps: 192, errors: 0 },
  ], { targetMs: 100 });
  assert.equal(result.verdict, 'plateau');
  assert.equal(result.plateauAt, 4);
  assert.equal(result.saturatedAt, null);
});

test('rps bằng phẳng ở mức latency nhỏ là nhiễu, không phải bão hoà', () => {
  const result = analyzeCapacity([
    { concurrency: 1, p95Ms: 1, rps: 900, errors: 0 },
    { concurrency: 2, p95Ms: 2.1, rps: 1560, errors: 0 },
    { concurrency: 4, p95Ms: 3.9, rps: 1580, errors: 0 },
  ], { targetMs: 400 });
  assert.equal(result.verdict, 'headroom', 'không báo mua thêm VM khi p95 chỉ 4ms trên target 400ms');
  assert.equal(result.plateauAt, null);
});

test('level không có p95 thì vẫn đo lỗi nhưng đánh dấu thiếu dữ liệu', () => {
  const result = analyzeCapacity([
    { concurrency: 1, p95Ms: null, rps: 0, errors: 10 },
  ], { targetMs: 400 });
  assert.equal(result.verdict, 'saturated');
  assert.equal(result.saturatedAt, 1);
  assert.equal(result.insufficientData, true, 'phải nói rõ phần latency bị thiếu');
});
