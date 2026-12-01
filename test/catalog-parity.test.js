import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { compareCatalogParity } from '../scripts/verify-catalog-parity.mjs';

const local = [
  { slug: 'a', status: 'active', fileKey: 'x', price: 99000 },
  { slug: 'b', status: 'active', fileKey: 'x', price: 0 },
  { slug: 'draft', status: 'draft', fileKey: 'x', price: 10 },
];

test('matching prices pass and inactive products are ignored', () => {
  const result = compareCatalogParity(local, [
    { slug: 'a', price: 99000 },
    { slug: 'b', price: 0 },
    { slug: 'draft', price: 999 },
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.compared, 2);
});

test('a stale live price fails with the slug and both numbers', () => {
  const result = compareCatalogParity(local, [
    { slug: 'a', price: 99000 },
    { slug: 'b', price: 99000 }, // repo says 0/free
  ]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.mismatched, [{ slug: 'b', local: 0, live: 99000 }]);
});

test('a missing live product fails', () => {
  const result = compareCatalogParity(local, [{ slug: 'a', price: 99000 }]);
  assert.equal(result.ok, false);
  assert.deepEqual(result.missing, ['b']);
});

test('an empty or malformed live list never passes', () => {
  assert.equal(compareCatalogParity(local, null).ok, false);
  assert.equal(compareCatalogParity(local, []).ok, false);
  assert.equal(compareCatalogParity([], [{ slug: 'a', price: 1 }]).ok, false);
});

test('non-numeric live price is a mismatch, not a number coercion', () => {
  const result = compareCatalogParity([local[1]], [{ slug: 'b', price: 'free' }]);
  assert.equal(result.ok, false);
  assert.equal(result.mismatched[0].slug, 'b');
});
