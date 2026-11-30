import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCapacity, isPaid, lockProvider, DEFAULT_CAPACITY } from '../scripts/lib/capacity.mjs';

// Paid must be a declared adapter, never an accident. A missing config, an
// operator who sets tier:paid without enabled:true, and a malformed value all
// have to land on the free tier or fail loudly — never on a paid service call.

test('missing config falls back to the free tier', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-capacity-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  const capacity = await loadCapacity(root);
  assert.equal(capacity.tier, 'free');
  assert.equal(capacity.source, 'default:free');
  assert.equal(isPaid(capacity), false);
  assert.equal(lockProvider(capacity), 'supabase-table');
});

test('tier paid with enabled false stays free in behaviour', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-capacity-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'config'), { recursive: true });
  await fs.writeFile(path.join(root, 'config', 'capacity.json'), JSON.stringify({
    tier: 'paid',
    paid: { enabled: false },
  }), 'utf8');
  const capacity = await loadCapacity(root);
  assert.equal(capacity.tier, 'paid', 'the declared tier is still visible');
  assert.equal(isPaid(capacity), false, 'but no paid path is active');
  assert.equal(lockProvider(capacity), 'supabase-table');
});

test('explicit paid opt-in selects the Redis adapter', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-capacity-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'config'), { recursive: true });
  await fs.writeFile(path.join(root, 'config', 'capacity.json'), JSON.stringify({
    tier: 'paid',
    paid: { enabled: true, redisUrlEnv: 'REDIS_URL' },
  }), 'utf8');
  const capacity = await loadCapacity(root);
  assert.equal(isPaid(capacity), true);
  assert.equal(lockProvider(capacity), 'redis');
});

test('unsupported tier and non-positive budget fail loudly', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-capacity-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'config'), { recursive: true });
  const file = path.join(root, 'config', 'capacity.json');
  await fs.writeFile(file, JSON.stringify({ tier: 'enterprise' }), 'utf8');
  await assert.rejects(() => loadCapacity(root), /unsupported tier/);
  await fs.writeFile(file, JSON.stringify({ tier: 'free', artifactBudgetKB: { shippedAssetsKB: 0 } }), 'utf8');
  await assert.rejects(() => loadCapacity(root), /positive number/);
});

test('defaults keep free values and do not mutate on load', async () => {
  assert.equal(DEFAULT_CAPACITY.tier, 'free');
  assert.equal(DEFAULT_CAPACITY.paid.enabled, false);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-capacity-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  const capacity = await loadCapacity(root);
  capacity.paid.enabled = true; // the loaded copy is mutable, the default is not
  assert.equal(DEFAULT_CAPACITY.paid.enabled, false);
});
