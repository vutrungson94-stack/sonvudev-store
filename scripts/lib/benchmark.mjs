// Pure helpers shared by scripts/benchmark.mjs and its tests.
//
// They live in scripts/lib/ for the same reason scripts/lib/slo.mjs does: the
// measurement logic must be checkable without starting a server or issuing a
// request. benchmark.mjs used to define percentile/round at module scope and
// run its whole main() on import, so none of it could be unit tested and a
// wrong percentile would have shipped silently into the capacity verdict.

/** Nearest-rank percentile of an ASCENDING sorted array; null when empty. */
export const percentile = (sorted, pct) => {
  if (!Array.isArray(sorted) || sorted.length === 0) return null;
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((pct / 100) * sorted.length)));
  return sorted[rank - 1];
};

/** One decimal place, or null for a missing/non-finite value. */
export const round = (value) => (value === null || value === undefined || !Number.isFinite(Number(value))
  ? null
  : Math.round(Number(value) * 10) / 10);

/**
 * Decide what a concurrency ramp showed.
 *
 * Input is the array of measured levels in ramp order. Each level needs
 * `concurrency`, `p95Ms`, `rps` and `errors`. The verdict is deliberately
 * conservative and honest:
 *   saturated  a level breached the p95 target or produced errors;
 *   plateau    throughput stopped growing AND latency was already material and
 *              still climbing — an RPS-only plateau on a 3 ms route is client
 *              or measurement noise, not a reason to buy a bigger VM;
 *   headroom   neither happened across the measured levels;
 *   unknown    no levels were measured — never a green result by default.
 *
 * A level with no p95 (all requests failed) cannot breach by latency, but its
 * errors still count; `insufficientData` is set so a reader knows the latency
 * side of that level is missing.
 *
 * @param {Array<object>} levels
 * @param {{targetMs?: number, minRpsGain?: number, maxErrors?: number,
 *          minP95Growth?: number, minP95Fraction?: number}} [options]
 */
export function analyzeCapacity(levels, options = {}) {
  const targetMs = Number.isFinite(options.targetMs) ? options.targetMs : 400;
  const minRpsGain = Number.isFinite(options.minRpsGain) ? options.minRpsGain : 0.05;
  const maxErrors = Number.isFinite(options.maxErrors) ? options.maxErrors : 0;
  const minP95Growth = Number.isFinite(options.minP95Growth) ? options.minP95Growth : 0.2;
  const minP95Fraction = Number.isFinite(options.minP95Fraction) ? options.minP95Fraction : 0.25;
  const list = Array.isArray(levels) ? levels.filter(Boolean) : [];

  if (list.length === 0) {
    return {
      verdict: 'unknown', targetMs, saturatedAt: null, plateauAt: null,
      levels: 0, insufficientData: true,
    };
  }

  let saturatedAt = null;
  let insufficientData = false;
  for (const level of list) {
    const rawP95 = level.p95Ms;
    const p95 = Number(rawP95);
    const errors = Number(level.errors) || 0;
    // Number(null) is 0, so a null/empty p95 must be detected before coercion —
    // otherwise a level whose every request failed reads as a 0 ms measurement.
    const noLatency = rawP95 == null || rawP95 === '' || !Number.isFinite(p95);
    if (noLatency) insufficientData = true;
    const breached = Number.isFinite(p95) && p95 > targetMs;
    if (saturatedAt == null && (breached || errors > maxErrors)) {
      saturatedAt = level.concurrency ?? null;
    }
  }

  let plateauAt = null;
  for (let i = 1; i < list.length; i += 1) {
    const prev = Number(list[i - 1].rps);
    const current = Number(list[i].rps);
    const prevP95 = Number(list[i - 1].p95Ms);
    const currentP95 = Number(list[i].p95Ms);
    const throughputFlat = Number.isFinite(prev) && Number.isFinite(current) && prev > 0
      && (current - prev) / prev < minRpsGain;
    // A plateau is only about saturation when latency is material relative to
    // the target and still climbing. A 2 -> 4 ms change on a 400 ms objective
    // is noise; treating it as a capacity limit would mislead the owner.
    const latencyClimbing = Number.isFinite(prevP95) && Number.isFinite(currentP95) && prevP95 > 0
      && (currentP95 - prevP95) / prevP95 >= minP95Growth;
    const latencyMaterial = Number.isFinite(currentP95) && currentP95 >= targetMs * minP95Fraction;
    if (throughputFlat && latencyClimbing && latencyMaterial) {
      plateauAt = list[i].concurrency ?? null;
      break;
    }
  }

  const verdict = saturatedAt != null ? 'saturated' : (plateauAt != null ? 'plateau' : 'headroom');
  return { verdict, targetMs, saturatedAt, plateauAt, levels: list.length, insufficientData };
}
