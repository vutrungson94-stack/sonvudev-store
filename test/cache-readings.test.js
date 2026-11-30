import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeCacheResults } from '../scripts/lib/cache.mjs';

// Negative control for 25/11: metrics-cache-hit.json said HIT 2/8 while three
// of the eight readings were 502. A 5xx is not a cache miss, it is an error.

const reading = (cache, status = 200) => ({ cache, status });

test('cold miss then hit is a working cache', () => {
  const s = summarizeCacheResults([
    { path: '/', readings: [reading('MISS'), reading('HIT')] },
  ]);
  assert.equal(s.hitRate, 0.5);
  assert.equal(s.steadyStateHitRate, 1);
  assert.equal(s.errors, 0);
  assert.equal(s.status, 'ok');
});

test('5xx counts as an error and degrades the status even when errors are not hits', () => {
  const s = summarizeCacheResults([
    { path: '/', readings: [reading('HIT'), reading('HIT')] },
    { path: '/en/', readings: [reading('missing', 502), reading('missing', 502)] },
  ]);
  assert.equal(s.status, 'error');
  assert.equal(s.errors, 2);
  assert.equal(s.steadyStateErrors, 1);
  assert.equal(s.hitRate, 0.5);
});

test('steady-state miss without an error is degraded', () => {
  const s = summarizeCacheResults([
    { path: '/', readings: [reading('MISS'), reading('MISS')] },
  ]);
  assert.equal(s.status, 'degraded');
  assert.equal(s.errors, 0);
  assert.equal(s.steadyStateHitRate, 0);
});

test('no readings is degraded instead of reporting a perfect zero', () => {
  const s = summarizeCacheResults([]);
  assert.equal(s.hitRate, null);
  assert.equal(s.steadyStateHitRate, null);
  assert.equal(s.status, 'degraded');
});
