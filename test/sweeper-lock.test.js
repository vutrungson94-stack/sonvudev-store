import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { withLease } from '../src/lease.mjs';

// Negative control for three origins running one sweeper: without a shared
// lease the same unpaid order can be warned and cancelled three times. The
// lock is off by default, so a single-origin shop is unchanged.

test('disabled lease never runs the work and never calls acquire', async () => {
  let acquired = 0;
  let ran = 0;
  const outcome = await withLease('order-sweeper', async () => { ran += 1; }, {
    enabled: false,
    acquire: async () => { acquired += 1; return true; },
  });
  assert.equal(outcome.ran, false);
  assert.equal(outcome.reason, 'disabled');
  assert.equal(acquired, 0);
  assert.equal(ran, 0);
});

test('lease held by another origin skips the work', async () => {
  let ran = 0;
  const outcome = await withLease('order-sweeper', async () => { ran += 1; }, {
    enabled: true,
    acquire: async () => false,
  });
  assert.equal(outcome.ran, false);
  assert.equal(outcome.reason, 'held-by-another-origin');
  assert.equal(ran, 0);
});

test('acquired lease runs the work once and returns its result', async () => {
  let ran = 0;
  const outcome = await withLease('order-sweeper', async () => {
    ran += 1;
    return { expired: ['o1'] };
  }, { enabled: true, acquire: async () => true });
  assert.equal(outcome.ran, true);
  assert.equal(ran, 1);
  assert.deepEqual(outcome.result, { expired: ['o1'] });
});

test('lock source failure propagates so the caller can skip instead of duplicate', async () => {
  await assert.rejects(
    () => withLease('order-sweeper', async () => 'should not run', {
      enabled: true,
      acquire: async () => { throw new Error('Supabase 503'); },
    }),
    /Supabase 503/,
  );
});
