// Bounded, in-process request-latency recorder.
//
// The server already knows the real duration of every request: app.js computes
// `ms` in its access-log middleware, then prints the line and forgets the
// number. /api/status therefore reported latencyP95 as null on a fresh host,
// even though the host was serving requests and measuring them all along.
//
// This module keeps a small, bounded sample of those real durations so a
// running instance can report an honest p95 without credentials or a paid
// metrics plan. It measures only what the instance actually served.
//
// Honesty rules, deliberately the same as scripts/lib/slo.mjs:
//   - every value comes from a finished request's measured duration;
//   - no constant, no fallback number, no self-certifying 100;
//   - the window is "since this process started", never a 30-day SLO;
//   - monitor probes (/api/health, /api/status) are excluded — they are the
//     measurement instrument, not buyer traffic, and slo-ingest --render-logs
//     excludes /api/health for exactly this reason;
//   - only ms and a timestamp are kept — no headers, ids, tokens or paths.
//
// The buffer is capped so a long-lived free-tier VM (1 CPU / 256 MB) cannot
// grow this structure without limit. Recording is O(1).

const CAPACITY = 4096;
const EXCLUDED_PATHS = new Set(["/api/health", "/api/status"]);

const buffer = [];
let nextSlot = 0;
let recorded = 0;
let startedAt = Date.now();

/** Reset all samples. Exported for tests and for a process that reconfigures itself. */
export function resetLatency() {
  buffer.length = 0;
  nextSlot = 0;
  recorded = 0;
  startedAt = Date.now();
}

/**
 * Record one finished request's duration.
 *
 * @param {number} ms measured wall-clock duration in milliseconds
 * @param {{path?: string}} [meta] request path, used only to exclude probes
 * @returns {boolean} true when the sample was kept
 */
export function recordLatency(ms, meta = {}) {
  const duration = Number(ms);
  if (!Number.isFinite(duration) || duration < 0) return false;
  const path = String(meta?.path ?? "");
  if (EXCLUDED_PATHS.has(path)) return false;

  const sample = { ms: duration, at: Date.now() };
  if (buffer.length < CAPACITY) {
    buffer.push(sample);
  } else {
    buffer[nextSlot] = sample;
    nextSlot = (nextSlot + 1) % CAPACITY;
  }
  recorded += 1;
  return true;
}

/**
 * Nearest-rank percentile of an ASCENDING sorted array.
 * `pct` is 0..100. `null` for an empty input.
 */
export const percentile = (sorted, pct) => {
  if (!Array.isArray(sorted) || sorted.length === 0) return null;
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((pct / 100) * sorted.length)));
  return sorted[rank - 1];
};

const round1 = (value) => (value === null || !Number.isFinite(value) ? null : Math.round(value * 10) / 10);

/**
 * Current summary of the live window. Never returns a fabricated number:
 * an instance that has served no buyer requests reports null percentiles.
 */
export function latencyStats() {
  const samples = buffer.length;
  const base = {
    samples,
    recorded,
    since: new Date(startedAt).toISOString(),
    window: "since process start",
    excluded: [...EXCLUDED_PATHS],
  };
  if (samples === 0) {
    return { ...base, p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null };
  }
  const sorted = buffer.map((s) => s.ms).sort((a, b) => a - b);
  return {
    ...base,
    p50Ms: round1(percentile(sorted, 50)),
    p95Ms: round1(percentile(sorted, 95)),
    p99Ms: round1(percentile(sorted, 99)),
    maxMs: round1(sorted[sorted.length - 1]),
  };
}
