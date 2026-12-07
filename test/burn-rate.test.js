import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { summarizeErrorBudget } from '../scripts/lib/slo.mjs';

const availability = (value, extra = {}) => ({
  id: 'availability', name: 'Service availability', target: 99.5, measure: 'percentage',
  want: 'up', unit: '%', basis: 'window', value, status: 'ok', breached: false,
  partialWindow: false, coverageDays: 30, windowDays: 30, ...extra,
});
const errorRate = (value, extra = {}) => ({
  id: 'errorRate', name: 'API error rate', target: 1, measure: 'percentage',
  want: 'down', unit: '%', basis: 'window', value, status: 'ok', breached: false,
  partialWindow: false, coverageDays: 30, windowDays: 30, ...extra,
});

test('non-window objectives carry no error budget', () => {
  const { items } = summarizeErrorBudget({ testPassRate: { id: 'testPassRate', basis: 'last-run', target: 100, want: 'up', value: 100 } });
  assert.equal(items.length, 0);
});

test('perfect availability consumes 0% of budget', () => {
  const { overall, items } = summarizeErrorBudget({ availability: availability(99.5) });
  assert.equal(overall, 'ok');
  assert.equal(items[0].consumed, 0);
  assert.equal(items[0].status, 'ok');
});

test('half the availability budget consumed is an alert (>=50%)', () => {
  // target 99.5 -> full budget 0.5; value 99.25 -> spent 0.25 -> 50% consumed
  const { overall, items } = summarizeErrorBudget({ availability: availability(99.25) });
  assert.equal(items[0].consumed, 0.5);
  assert.equal(items[0].status, 'alert');
  assert.equal(overall, 'alert');
});

test('a quarter of the budget consumed warns', () => {
  const { items } = summarizeErrorBudget({ availability: availability(99.375) }); // spent 0.125 of 0.5
  assert.equal(items[0].consumed, 0.25);
  assert.equal(items[0].status, 'warn');
});

test('spending the whole budget is consumed >=1 and alert', () => {
  const { items } = summarizeErrorBudget({ availability: availability(99.0) }); // spent 0.5 of 0.5
  assert.equal(items[0].consumed, 1);
  assert.equal(items[0].status, 'alert');
});

test('error rate down-objective: value == target is 0, double target is 100%', () => {
  assert.equal(summarizeErrorBudget({ errorRate: errorRate(1) }).items[0].consumed, 0);
  const doubled = summarizeErrorBudget({ errorRate: errorRate(2) }).items[0];
  assert.equal(doubled.consumed, 1);
  assert.equal(doubled.status, 'alert');
});

test('a zero-budget down objective with any overage is unbounded alert', () => {
  const m = { id: 'latencyP95', name: 'p95', target: 0, measure: 'milliseconds', want: 'down', unit: 'ms', basis: 'window', value: 5, partialWindow: false, coverageDays: 30, windowDays: 30 };
  const { items } = summarizeErrorBudget({ latencyP95: m });
  assert.equal(items[0].consumedUnbounded, true);
  assert.equal(items[0].consumed, null);
  assert.equal(items[0].status, 'alert');
});

test('unknown value is unknown, never ok; partial window cannot certify', () => {
  const noValue = summarizeErrorBudget({ availability: availability(null) });
  assert.equal(noValue.items[0].status, 'unknown');
  assert.equal(noValue.items[0].consumed, null);
  assert.equal(noValue.overall, 'unknown');

  const partial = summarizeErrorBudget({ availability: availability(50, { partialWindow: true }) });
  assert.equal(partial.items[0].status, 'unknown'); // huge miss, but window not full
  assert.equal(partial.items[0].partialWindow, true);
});

test('short coverage is reported as insufficient history, not hidden', () => {
  const { items } = summarizeErrorBudget({ availability: availability(99.5, { coverageDays: 2 }) });
  assert.equal(items[0].insufficientHistory, true);
  assert.equal(items[0].status, 'ok'); // still measured & on target, just short history
});

test('impossible evidence is unknown, never ok, however good it looks', () => {
  // A percentage above 100 or below 0 cannot be a measurement of anything;
  // reading it as "better than target, budget untouched" would let corrupted
  // evidence file a perfect report.
  const over = summarizeErrorBudget({ availability: availability(101) });
  assert.equal(over.items[0].status, 'unknown');
  assert.equal(over.items[0].consumed, null);

  const negative = summarizeErrorBudget({ errorRate: errorRate(-1) });
  assert.equal(negative.items[0].status, 'unknown');

  const negativeLatency = summarizeErrorBudget({
    latencyP95: { id: 'latencyP95', target: 400, measure: 'milliseconds', want: 'down', unit: 'ms', basis: 'window', value: -5, partialWindow: false, coverageDays: 30, windowDays: 30 },
  });
  assert.equal(negativeLatency.items[0].status, 'unknown');
  assert.equal(negativeLatency.overall, 'unknown');
});

test('no measurable window objectives is unknown, not ok', () => {
  assert.equal(summarizeErrorBudget({}).overall, 'unknown');
  assert.equal(summarizeErrorBudget({}).items.length, 0);
});

test('alert outranks warn outranks unknown outranks ok in overall', () => {
  const mixed = summarizeErrorBudget({
    availability: availability(99.5),         // ok
    errorRate: errorRate(null),               // unknown
  });
  assert.equal(mixed.overall, 'unknown');
  const worse = summarizeErrorBudget({
    availability: availability(99.5),
    errorRate: errorRate(2),                  // alert
  });
  assert.equal(worse.overall, 'alert');
});
