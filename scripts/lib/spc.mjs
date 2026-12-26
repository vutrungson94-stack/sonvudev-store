// Pure statistical-process-control rules, shared by the gate and its tests.
// Keeping them free of file I/O / process.exit means a negative control can
// import and exercise the exact code the gate runs, not a copy of it.

// Inventory/size counters: the first block of rows in scripts/metrics.mjs.
// They grow (or stay fixed) by design and are already gated directionally
// there — "up" must not fall, "down" must not rise. Run/trend rules on a
// monotonic count fire permanently once n reaches 25 (tests 461 -> 1039
// tripped eight-points-one-side and froze the series at the boundary), so
// SPC charts only the process metrics metrics.mjs reads from the L5 gates.
export const NON_SPC_METRICS = new Set([
  'tests', 'testFiles', 'routes', 'dependencies',
  'escCopies', 'moneyCopies', 'initialsCopies', 'sizeCopies',
  'i18nKeys', 'indexablePages', 'productPageLocales', 'localizedPages',
  'productPageRenderers',
]);

export const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
export const stdev = (xs) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + Math.pow(b - m, 2), 0) / xs.length);
};

// Eight consecutive points STRICTLY on one side of the mean.
// A point exactly equal to the mean is on neither side and resets the run.
// Using >= / <= makes a perfectly flat series (every value == mean, e.g. a
// duplicated-literal counter that never changes) look like "8 above the mean"
// and trips the gate with no special cause — exactly what happened when the
// 8th daily snapshot turned six constant metrics red on 2026-11-18.
export const hasRunSameSide = (values, meanValue) => {
  let run = 0;
  for (const v of values) {
    if (v > meanValue) run++;
    else run = 0;
    if (run >= 8) return true;
  }
  run = 0;
  for (const v of values) {
    if (v < meanValue) run++;
    else run = 0;
    if (run >= 8) return true;
  }
  return false;
};

// Seven steadily increasing or decreasing POINTS — six consecutive rises or
// falls between them. The count is of points, not gaps: requiring seven gaps
// (eight points) fired the signal one snapshot after the seven-point rule
// documented in spc-control-chart.mjs said it should.
export const hasSteadyTrend = (values) => {
  if (values.length < 7) return false;
  let inc = 0, dec = 0;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] > values[i - 1]) { inc++; dec = 0; }
    else if (values[i] < values[i - 1]) { dec++; inc = 0; }
    else { inc = 0; dec = 0; }
    if (inc >= 6 || dec >= 6) return true;
  }
  return false;
};

// A rebase records a CONFIRMED assignable cause that changed the process (see
// docs/CHANGE-PLAN-2026-12-26-SPC-REBASE-AFTER-CADENCE-SHIFT.md): points before
// it belong to a different process, and a mean pooled across both describes
// neither. After a rebase the chart starts over: limits come from the points
// after the shift and are labelled insufficient until MIN_SAMPLE of them
// accumulate. A rebase is only legitimate with a change plan documenting the
// cause - never to make a bad current process look good.
export const lastRebase = (rebases) => {
  if (!Array.isArray(rebases) || rebases.length === 0) return null;
  return [...rebases].sort().at(-1);
};
export const pointsAfter = (history, rebase) => {
  if (!rebase) return history;
  return history.filter((h) => String(h.timestamp || '') > rebase);
};
