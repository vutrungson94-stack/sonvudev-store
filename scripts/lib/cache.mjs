// One definition of what a cache reading means.
//
// scripts/cache-hit-check.mjs used to compute hitRate inline. A 502 response
// counted as "missing" and the headline said "HIT 2/8" without saying that
// three of those eight were server errors, so a broken edge looked like a slow
// cache. This module owns the arithmetic so the CLI and its tests share it.
//
// A response is a HIT only when the edge says so. An error is never a hit, and
// an error in the steady-state (last) reading is worse than a cold MISS: a
// repeat visitor got a 5xx, not just an uncached page.

/**
 * Summarise per-path readings from the edge cache.
 *
 * @param {Array<{path: string, readings: Array<{cache?: string, status?: number}>}>} results
 * @returns {{hitRate: number|null, hits: number, total: number, errors: number,
 *   steadyStateHitRate: number|null, steadyStateHits: number,
 *   steadyStateTotal: number, steadyStateErrors: number, status: string}}
 */
export function summarizeCacheResults(results) {
  const perPath = Array.isArray(results) ? results : [];
  const readings = perPath.flatMap((r) => (Array.isArray(r.readings) ? r.readings : []));
  const hits = readings.filter((x) => x.cache === 'HIT').length;
  const errors = readings.filter((x) => Number(x.status) >= 500).length;
  const total = readings.length;

  const steady = perPath
    .map((r) => (Array.isArray(r.readings) && r.readings.length ? r.readings[r.readings.length - 1] : null))
    .filter(Boolean);
  const steadyHits = steady.filter((x) => x.cache === 'HIT').length;
  const steadyErrors = steady.filter((x) => Number(x.status) >= 500).length;

  const status = errors > 0
    ? 'error'
    : (steady.length === 0 || steadyHits < steady.length ? 'degraded' : 'ok');

  return {
    hitRate: total ? Number((hits / total).toFixed(3)) : null,
    hits,
    total,
    errors,
    steadyStateHitRate: steady.length ? Number((steadyHits / steady.length).toFixed(3)) : null,
    steadyStateHits: steadyHits,
    steadyStateTotal: steady.length,
    steadyStateErrors: steadyErrors,
    status,
  };
}
