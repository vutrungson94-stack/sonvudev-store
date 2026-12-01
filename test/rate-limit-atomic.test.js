import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';
import { createMemoryStore, createSupabaseStore, createRateLimiter } from '../src/rate-limit.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('memory store exposes an atomic in-process touch', () => {
  const store = createMemoryStore();
  const now = Date.now();
  assert.equal(store.touch('k', now, 1000), 1);
  assert.equal(store.touch('k', now + 1, 1000), 2);
  assert.equal(store.touch('k', now + 2, 1000), 3);
  // outside the window entries are dropped
  assert.equal(store.touch('k', now + 5000, 1000), 1);
});

test('createRateLimiter uses atomic touch when available', async () => {
  let touches = 0;
  const store = {
    ...createMemoryStore(),
    touch: (key, now, windowMs) => { touches += 1; return touches; },
  };
  const { tooMany } = createRateLimiter({ store });
  await tooMany('k', 5);
  await tooMany('k', 5);
  assert.equal(touches, 2);
});

test('falls back to non-atomic read-modify-write when touch throws', async () => {
  const mem = createMemoryStore();
  const store = { ...mem, touch: async () => { throw new Error('rpc unavailable'); } };
  const { tooMany } = createRateLimiter({ store, windowMs: 1000 });
  assert.equal(await tooMany('k', 1), false); // 1 <= limit
  assert.equal(await tooMany('k', 1), true);  // 2 > limit, via fallback
});

test('falls back when a custom store has no touch', async () => {
  const store = createMemoryStore();
  delete store.touch;
  const { tooMany } = createRateLimiter({ store, windowMs: 1000 });
  assert.equal(await tooMany('k', 1), false);
  assert.equal(await tooMany('k', 1), true);
});

test('supabase store exposes touch (RPC rate_limit_touch)', () => {
  const store = createSupabaseStore();
  assert.equal(typeof store.touch, 'function');
});

test('schema.sql ships an atomic rate_limit_touch RPC, service-role only', async () => {
  const sql = await readFile(path.join(root, 'supabase', 'schema.sql'), 'utf8');
  assert.match(sql, /create or replace function public\.rate_limit_touch\(/);
  assert.match(sql, /for update/);
  assert.match(sql, /on conflict \(key\) do update set hits = excluded\.hits/);
  assert.match(sql, /revoke all on function public\.rate_limit_touch\(text, bigint, integer\) from public, anon, authenticated/);
});
