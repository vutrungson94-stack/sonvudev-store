// One place for the capacity tier. Free is active; paid is a declared adapter.
//
// The repository used to express capacity only in deployment YAML and free-tier
// limits scattered across docs. That made "we are ready to scale" impossible to
// answer without reading four files, and it gave an operator no safe switch to
// turn later. This module owns the switch: no code path reaches Redis, a queue
// or an autoscale API while tier is free and paid.enabled is false.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_CAPACITY = Object.freeze({
  version: 1,
  tier: 'free',
  free: Object.freeze({
    origins: 3,
    sweeperLock: 'supabase-table',
    cacheSamples: 3,
    autoscale: false,
  }),
  paid: Object.freeze({
    enabled: false,
    redisUrlEnv: 'REDIS_URL',
    emailQueueUrlEnv: 'EMAIL_QUEUE_URL',
    autoscale: Object.freeze({ enabled: false, minMachines: 1, maxMachines: 2, metric: 'cpu' }),
    premiumOrigins: Object.freeze([]),
  }),
  artifactBudgetKB: Object.freeze({
    releaseTrackedKB: 3072,
    lighthouseJsonTrackedKB: 1024,
    // 5250 since 2026-12-07: the square 1200x1200 GMC covers for paid
    // products (~68 KiB each) pushed shipped assets past the old 5000, which
    // had only ~311 KiB of headroom when it was set. Deliberate re-baseline,
    // recorded in docs/CHANGE-PLAN-2026-12-07-GMC-QUALITY.md — not a silent
    // widening to make a gate pass.
    // 5450 since 2026-12-08: two WebP terminal recordings (860px, q80,
    // 134 KiB total after optimization from 411 KiB of single-frame GIFs)
    // embedded in the .NET SDK install guide. They are lazy-loaded content
    // images with reserved dimensions, not render assets, but they ship in
    // public/ like every other blog image, so the measured total is
    // ~5309 KiB against this limit. Recorded here rather than squeezed to
    // an illegible size to fit the old number.
    // 5750 since 2026-12-09: three animated GIF captures (389 KiB total,
    // 1043px wide) embedded in the SolidWorks batch-export guide. They are
    // lazy-loaded content images with reserved dimensions, not render
    // assets; measured total 5720.1 KiB against this limit. Recorded
    // rather than squeezed illegible, same as the lines above.
    // 5850 later on 2026-12-09: two YouTube facade thumbnails (22 KiB) for
    // the SolidWorks guide videos left only ~4 KiB of headroom at 5750
    // (clean-tree measurement 5745.7 KiB). Recorded, same pattern as above.
    shippedAssetsKB: 5850,
  }),
});

/**
 * Load the capacity config. A missing or malformed file falls back to the free
 * tier — never to "paid by accident", and never to a self-certified number.
 *
 * @param {string} root project root
 * @param {string} file path relative to root
 */
export async function loadCapacity(root, file = 'config/capacity.json') {
  const full = path.join(root, file);
  let parsed = null;
  try {
    parsed = JSON.parse(await readFile(full, 'utf8'));
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ...DEFAULT_CAPACITY,
      free: { ...DEFAULT_CAPACITY.free },
      paid: { ...DEFAULT_CAPACITY.paid },
      artifactBudgetKB: { ...DEFAULT_CAPACITY.artifactBudgetKB },
      source: 'default:free',
    };
  }
  if (!['free', 'paid'].includes(parsed.tier)) {
    throw new Error(`[capacity] unsupported tier: ${String(parsed.tier)}`);
  }
  const paid = { ...DEFAULT_CAPACITY.paid, ...(parsed.paid || {}) };
  if (typeof paid.enabled !== 'boolean') {
    throw new Error('[capacity] paid.enabled must be a boolean');
  }
  const budgets = { ...DEFAULT_CAPACITY.artifactBudgetKB, ...(parsed.artifactBudgetKB || {}) };
  for (const [key, value] of Object.entries(budgets)) {
    if (!Number.isFinite(Number(value)) || Number(value) <= 0) {
      throw new Error(`[capacity] artifactBudgetKB.${key} must be a positive number`);
    }
    budgets[key] = Number(value);
  }
  return {
    ...DEFAULT_CAPACITY,
    ...parsed,
    free: { ...DEFAULT_CAPACITY.free, ...(parsed.free || {}) },
    paid,
    artifactBudgetKB: budgets,
    source: file,
  };
}

/** True only when the operator explicitly opted into the paid tier. */
export function isPaid(capacity) {
  return capacity?.tier === 'paid' && capacity?.paid?.enabled === true;
}

/** Which shared lock backend the sweeper should use. Redis is paid-tier only. */
export function lockProvider(capacity) {
  return isPaid(capacity) && capacity.paid.redisUrlEnv ? 'redis' : 'supabase-table';
}
