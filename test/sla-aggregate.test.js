import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The SLA reporter and the SLO reporter used to compute `overall` twice, both
// from `breached` only. A partial window withdraws `breached`, so both said
// "ok" for 92.64% availability against a 99.5% target. The summariser is fixed;
// this contract test keeps the second reporter from growing its own copy.

const root = fileURLToPath(new URL('..', import.meta.url));
const source = await readFile(path.join(root, 'scripts', 'sla-monitor.mjs'), 'utf8');

test('sla-monitor consumes the shared aggregate', () => {
  assert.match(source, /summarizeSLOs/, 'must import the one summariser');
  assert.match(source, /overall:\s*summary\.overall/, 'headline comes from the aggregate');
  assert.doesNotMatch(
    source,
    /overall:\s*Object\.values\(measurements\)\.some/,
    'no second, breached-only definition',
  );
});

test('the aggregate still reports degraded for an observed miss', async () => {
  const { summarizeSLOs } = await import('../scripts/lib/slo.mjs');
  const summary = summarizeSLOs({
    availability: {
      id: 'availability', target: 99.5, want: 'up', value: 92.6428,
      status: 'unknown', breached: false, partialWindow: true,
    },
  });
  assert.equal(summary.overall, 'degraded');
  assert.deepEqual(summary.observedMisses, ['availability']);
});
