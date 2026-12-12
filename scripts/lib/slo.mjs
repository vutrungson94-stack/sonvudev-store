// One definition of the service level objectives, one way to measure them.
//
// scripts/slo-monitor.mjs and scripts/sla-monitor.mjs each carried their own
// copy of the target list, and the two copies disagreed: one reported build and
// deploy success as "unknown" because there was no evidence, the other
// reported them as 100 because a report file existed. The same objective
// therefore had two answers, both of them committed, and the 100 was the kind
// of number that looks like evidence and is not — the metric AGENTS.md calls a
// self-certifying one.
//
// This module owns the targets, the units and the measurement. The two scripts
// differ only in what they do with the result: one writes the gate file the
// metrics read, the other writes the SLA report.
//
// The targets come from docs/SLO.md, which is the document a reader trusts. If
// the two disagree, this file is wrong and docs/SLO.md is right.
//
// Every objective names the evidence it is measured from, and an objective with
// no evidence is "unknown" — never 0 and never 100.
import { readFile } from "node:fs/promises";
import path from "node:path";

/**
 * The objectives. One list, used by both reporters.
 *
 *   target   the number to reach
 *   measure  'percentage' | 'milliseconds' | 'count' | 'boolean'
 *   want     'up' (higher is better) | 'down' (lower is better)
 *   basis    'window' (a rate over a period) | 'last-run' (one observation)
 *   source   the file the value is read from — the thing a reader checks when
 *            they want to know whether the number is real
 */
export const SLOS = [
  {
    id: 'availability',
    name: 'Service availability',
    target: 99.5,
    measure: 'percentage',
    want: 'up',
    unit: '%',
    basis: 'window',
    source: 'logs/last-availability.json — edge request window from the configured source (windowDays/coverageDays recorded in the file)',
    owner: 'platform-team',
    remediation: 'Check the deploy history and the incident log; runbook at docs/RUNBOOK.md',
  },
  {
    id: 'errorRate',
    name: 'API error rate',
    target: 1.0,
    measure: 'percentage',
    want: 'down',
    unit: '%',
    basis: 'window',
    source: 'logs/last-error-report.json',
    owner: 'backend-team',
    remediation: 'Check /api/health failures; roll back if the rate holds for 15 minutes',
  },
  {
    id: 'latencyP95',
    name: 'API p95 latency',
    target: 400,
    measure: 'milliseconds',
    want: 'down',
    unit: 'ms',
    basis: 'window',
    source: 'logs/last-latency.json (p95Seconds, converted to milliseconds)',
    owner: 'backend-team',
    remediation: 'Profile the slow endpoints; add caching or scale the instances',
  },
  {
    id: 'testPassRate',
    name: 'Test suite pass rate',
    target: 100.0,
    measure: 'percentage',
    want: 'up',
    unit: '%',
    basis: 'last-run',
    source: 'test_output.log',
    owner: 'engineering-team',
    remediation: 'A red test must block the merge; fix it before the next deploy',
  },
  {
    id: 'buildSuccessRate',
    name: 'Build success rate',
    target: 100.0,
    measure: 'percentage',
    want: 'up',
    unit: '%',
    basis: 'last-run',
    source: 'build-reports/web-build.json — the outcome of the last build, not a rate',
    owner: 'platform-team',
    remediation: 'A failed build blocks the deploy; read the CI log',
  },
  {
    id: 'deploySuccessRate',
    name: 'Deploy success rate',
    target: 100.0,
    measure: 'percentage',
    want: 'up',
    unit: '%',
    basis: 'last-run',
    source: 'logs/last-deploy.json — written by the deploy step after it finishes',
    owner: 'platform-team',
    remediation: 'A failed deploy must be rolled back within 15 minutes',
  },
  {
    id: 'escapeRate',
    name: 'Escaped defect rate',
    target: 5.0,
    measure: 'percentage',
    want: 'down',
    unit: '%',
    basis: 'window',
    source: 'metrics-defect-escape.json',
    owner: 'engineering-team',
    remediation: 'Every escaped defect gets a root cause; see docs/CMMI-L5-ROADMAP.md',
  },
];

const readJson = async (file) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
};

/**
 * Measures every objective from the evidence on disk.
 *
 * A value that cannot be measured is null, and null is reported as "unknown".
 * Zero is a measurement; null is the absence of one.
 *
 * @param {string} root the project root
 * @param {typeof SLOS} slos the objectives to measure
 * @returns {Promise<Record<string, object>>}
 */
export async function measureSLOs(root, slos = SLOS) {
  const measurements = {};
  for (const slo of slos) {
    let value = null;
    let sampleSize = 0;
    // Window metadata travels with the value so a 20-minute sample cannot be
    // read as a month-long SLO when the evidence file is opened next to it.
    let coverage = null;

    const coverageOf = (report) => {
      if (!report || report.coverageDays == null) return null;
      const coverageDays = Number(report.coverageDays);
      const windowDays = Number(report.windowDays) || null;
      // A coverage span that cannot be read as a finite, non-negative number
      // of days is not a full window — it is no window statement at all.
      // NaN comparisons are all false, so the previous finite-guard silently
      // turned garbage metadata (coverageDays: "abc") into partialWindow=false
      // and let the sample certify the objective. Unknown span ⇒ partial,
      // the same direction as every other missing-evidence case in this file.
      const spanReadable = Number.isFinite(coverageDays) && coverageDays >= 0;
      return {
        coverageDays: spanReadable ? coverageDays : null,
        windowDays,
        observedFrom: report.observedFrom || null,
        observedTo: report.observedTo || null,
        // Partial is relative to the DECLARED window, not to one day. A 3-day
        // Cloudflare sample of a 30-day objective (edge switched on 17/11) is
        // still a partial window. 95% allows a few missing trailing buckets in
        // an otherwise complete window — measured spans end at the last real
        // request, never exactly at the requested boundary.
        partialWindow: !spanReadable || (
          (windowDays != null && coverageDays < windowDays * 0.95)
          || (windowDays == null && coverageDays < 1)
        ),
      };
    };

    // A percentage outside [0, 100] or a negative duration is not a
    // measurement of anything — corrupted evidence must degrade to unknown,
    // not read as "better than target" (availability 150% used to pass).
    const validPercentage = (v) => Number.isFinite(v) && v >= 0 && v <= 100;
    const validNonNegative = (v) => Number.isFinite(v) && v >= 0;

    switch (slo.id) {
      case 'availability': {
        // A sampled window from the Render app log, not a 30-day census. The
        // evidence file carries coverageDays and sampled so a short window cannot
        // be presented as a month. The health probe is a different question —
        // "is it up right now" — and is not availability; conflating the two is
        // how a perfect rate survives on the back of one green probe.
        const report = await readJson(path.join(root, 'logs', 'last-availability.json'));
        if (report && typeof report.availability === 'number' && validPercentage(report.availability)) {
          value = report.availability;
          sampleSize = Number(report.samples) || 0;
          coverage = coverageOf(report);
        }
        break;
      }
      case 'errorRate': {
        const report = await readJson(path.join(root, 'logs', 'last-error-report.json'));
        if (report && typeof report.errorRate === 'number' && validPercentage(report.errorRate)) {
          value = report.errorRate;
          sampleSize = Number(report.samples) || 0;
          coverage = coverageOf(report);
        }
        break;
      }
      case 'latencyP95': {
        const report = await readJson(path.join(root, 'logs', 'last-latency.json'));
        if (report && typeof report.p95Seconds === 'number' && validNonNegative(report.p95Seconds)) {
          // The evidence is in seconds; the objective is in milliseconds. The
          // two used to be the same number with different names, which made a
          // 500 ms objective look like a 500 second one.
          value = Math.round(report.p95Seconds * 1000);
          sampleSize = Number(report.samples) || 0;
          coverage = coverageOf(report);
        }
        break;
      }
      case 'testPassRate': {
        // test_output.log is plain text: count the passes and the failures
        // ourselves instead of JSON.parsing it, which used to throw on every
        // run and leave this objective at unknown.
        let text = null;
        try {
          text = await readFile(path.join(root, 'test_output.log'), 'utf8');
        } catch {
          text = null;
        }
        if (text) {
          const passMatch = text.match(/pass (\d+)/i);
          const failMatch = text.match(/fail (\d+)/i);
          if (passMatch) {
            const passes = Number(passMatch[1]);
            const failures = failMatch ? Number(failMatch[1]) : 0;
            sampleSize = passes + failures;
            if (sampleSize > 0) value = (passes / sampleSize) * 100;
          }
        }
        break;
      }
      case 'buildSuccessRate': {
        // The outcome of the last build, and it says so: a build report that
        // exists proves the build finished, not that builds succeed 100% of
        // the time. The basis field carries that distinction to the reader.
        const report = await readJson(path.join(root, 'build-reports', 'web-build.json'));
        if (report && report.status) {
          value = report.status === 'passed' ? 100 : 0;
          sampleSize = 1;
        }
        break;
      }
      case 'deploySuccessRate': {
        const report = await readJson(path.join(root, 'logs', 'last-deploy.json'));
        if (report && typeof report.ok === 'boolean') {
          value = report.ok ? 100 : 0;
          sampleSize = 1;
        }
        break;
      }
      case 'escapeRate': {
        const report = await readJson(path.join(root, 'metrics-defect-escape.json'));
        // escapeRate in that file is a fraction in [0, 1], not a percentage.
        if (report && typeof report.escapeRate === 'number' && validPercentage(report.escapeRate * 100)) {
          value = report.escapeRate * 100;
          sampleSize = Number(report.total) || 0;
        }
        break;
      }
      default:
        break;
    }

    let status = 'unknown';
    let breached = false;
    if (value !== null) {
      const meets = slo.want === 'up' ? value >= slo.target : value <= slo.target;
      status = meets ? 'ok' : 'breach';
      breached = !meets;
    }

    // A window objective measured from a short sample is evidence, not a pass
    // — and not a breach either. On 17/11 a 20-minute sample printed "100%"
    // with only a partialWindow note beside it; on 20/11 a 3-day Cloudflare
    // sample was called a 30-day breach for 1,850 5xx. Both are the same
    // mistake: a number measured over less than the declared window cannot
    // certify the objective in either direction. Keep the value visible (a
    // reader can see what was sampled) and withdraw BOTH statuses until the
    // full window is measured. No target is changed; a full window with a bad
    // value still breaches and still fails the gate.
    if (slo.basis === 'window' && coverage?.partialWindow === true) {
      status = 'unknown';
      breached = false;
    }

    measurements[slo.id] = {
      ...slo,
      value,
      status,
      breached,
      sampleSize,
      ...(coverage || {}),
      measuredAt: new Date().toISOString(),
    };
  }
  return measurements;
}

/**
 * Aggregate individual measurements into a report-level state.
 *
 * The reporter used to set `overall` from `unresolvedBreachCount` alone. A
 * partial window withdraws `breached` by design, so 92.64% availability against
 * a 99.5% target printed "ok" — evidence was visible in the measurements but
 * invisible in the headline. That is the same false confidence this module was
 * written to remove (see the header comment).
 *
 * Three states, in increasing severity:
 *   ok        every objective is measured and within target
 *   degraded  a gap (unknown/null) or an observed miss exists, but no confirmed
 *             unresolved breach — a signal to investigate, not a gate failure
 *   breach    a full-window breach has no corrective action on file
 *
 * An observed miss compares the sampled value with the target even when the
 * window is partial. The measurement status stays `unknown` (the window cannot
 * certify a breach); the aggregate still refuses to call it `ok`.
 *
 * @param {Record<string, object>} measurements output of measureSLOs
 * @param {Record<string, unknown>} corrective corrective-action file
 * @returns {{overall: string, gaps: string[], observedMisses: string[], unresolvedBreaches: string[], unresolvedBreachCount: number}}
 */
export function summarizeSLOs(measurements, corrective = {}) {
  const values = Object.values(measurements || {});

  const gaps = values
    .filter((m) => m.status === 'unknown' || m.value === null || m.value === undefined)
    .map((m) => m.id);

  const observedMisses = values
    .filter((m) => {
      if (m.value === null || m.value === undefined) return false;
      const numeric = Number(m.value);
      if (!Number.isFinite(numeric)) return false;
      return m.want === 'up' ? numeric < m.target : numeric > m.target;
    })
    .map((m) => m.id);

  const unresolvedBreaches = values
    .filter((m) => m.breached && !corrective[m.id])
    .map((m) => m.id);

  const overall = unresolvedBreaches.length > 0
    ? 'breach'
    : (gaps.length > 0 || observedMisses.length > 0 ? 'degraded' : 'ok');

  return {
    overall,
    gaps,
    observedMisses,
    unresolvedBreaches,
    unresolvedBreachCount: unresolvedBreaches.length,
  };
}

/**
 * Early-warning view (docs/SLO.md §2, the "cảnh báo sớm" column): fires
 * BEFORE a certified breach, on the sampled value, so a degrading window
 * is visible in the daily snapshot instead of at month end.
 *
 * Thresholds are the document's early-warning column, not the targets:
 *   availability  < 99.7% warning, < 99% critical
 *   errorRate     > 2% warning, > 5% critical
 *   latencyP95    > 700ms warning (API early warning; no critical defined)
 * A partial window still warns — the flag rides along on each item — but a
 * warning never certifies a breach and never changes the gate exit code;
 * summarizeSLOs keeps owning that decision. Corrupted evidence (null,
 * non-finite, impossible percentages, negative latency) warns about
 * nothing, same honesty rule as summarizeErrorBudget.
 *
 * @param {Record<string, object>} measurements output of measureSLOs
 * @returns {Array<{id: string, level: string, value: number, unit: string, threshold: number, criticalThreshold: number|null, partialWindow: boolean, message: string}>}
 */
export function evaluateSloEarlyWarnings(measurements) {
  const thresholds = {
    availability: { warnBelow: 99.7, criticalBelow: 99 },
    errorRate: { warnAbove: 2, criticalAbove: 5 },
    latencyP95: { warnAbove: 700, criticalAbove: null },
  };
  const warnings = [];
  for (const [id, t] of Object.entries(thresholds)) {
    const m = measurements?.[id];
    if (!m) continue;
    const value = m.value === null || m.value === undefined ? null : Number(m.value);
    if (value === null || !Number.isFinite(value)) continue;
    if (value < 0 || (m.measure === 'percentage' && value > 100)) continue;
    let level = null;
    let threshold = null;
    if (t.warnBelow !== undefined && value < t.warnBelow) {
      level = t.criticalBelow !== undefined && value < t.criticalBelow ? 'critical' : 'warning';
      threshold = level === 'critical' ? t.criticalBelow : t.warnBelow;
    } else if (t.warnAbove !== undefined && value > t.warnAbove) {
      level = t.criticalAbove !== null && value > t.criticalAbove ? 'critical' : 'warning';
      threshold = level === 'critical' ? t.criticalAbove : t.warnAbove;
    }
    if (!level) continue;
    const unit = m.unit || '';
    warnings.push({
      id,
      level,
      value,
      unit,
      threshold,
      criticalThreshold: t.criticalBelow ?? t.criticalAbove ?? null,
      partialWindow: m.partialWindow === true,
      message: `${id} ${value}${unit} crossed the ${level === 'critical' ? 'critical' : 'early-warning'} threshold ${threshold}${unit} (docs/SLO.md)`,
    });
  }
  return warnings;
}

/**
 * Error-budget / burn-rate view of the window objectives (CMMI L4 evidence,
 * docs/CMMI-L5-ROADMAP.md §3.1: signal when >50% of the error budget is
 * consumed).
 *
 * Honesty rules, same as measureSLOs:
 *   - only `basis === 'window'` objectives have an error budget;
 *   - an objective with no value is `unknown`, never 0 and never `ok`;
 *   - a partial window cannot certify ANY consumption, so it is `unknown`;
 *   - the budget fraction is reported, not invented; `Infinity` (any breach on
 *     a zero-budget objective) becomes `alert`, and `consumed` is null when
 *     nothing was measured.
 *
 * `consumed` is the fraction of the full-window error budget already spent:
 *   0 = perfectly on target, 0.5 = half the budget gone, >=1 = budget spent.
 *
 * @param {Record<string, object>} measurements output of measureSLOs
 * @param {{warnAt?: number, alertAt?: number, minCoverageDays?: number}} [options]
 *   warnAt/alertAt are budget fractions; minCoverageDays marks history shorter
 *   than this as insufficient for a real burn-rate (still reported, not hidden)
 * @returns {{overall: string, items: object[]}}
 */
export function summarizeErrorBudget(measurements, options = {}) {
  const warnAt = Number.isFinite(options.warnAt) ? options.warnAt : 0.25;
  const alertAt = Number.isFinite(options.alertAt) ? options.alertAt : 0.5;
  const minCoverageDays = Number.isFinite(options.minCoverageDays) ? options.minCoverageDays : 7;

  const items = [];
  for (const m of Object.values(measurements || {})) {
    if (!m || m.basis !== 'window') continue;
    const target = Number(m.target);
    const rawValue = m.value;
    const value = rawValue === null || rawValue === undefined ? null : Number(rawValue);
    const partialWindow = m.partialWindow === true;
    const coverageDays = m.coverageDays == null ? null : Number(m.coverageDays);
    const windowDays = m.windowDays == null ? null : Number(m.windowDays);
    const insufficientHistory = coverageDays != null && Number.isFinite(coverageDays) && coverageDays < minCoverageDays;

    let consumed = null;
    let status = 'unknown';

    // Defense in depth at the pure-function level: an impossible value
    // (negative rate/latency, percentage above 100) is corrupted evidence,
    // not a perfect score. It stays in `value` for the reader to see, but it
    // consumes and certifies nothing.
    const impossible = value !== null && (value < 0 || (m.measure === 'percentage' && value > 100));
    const measurable = value !== null && Number.isFinite(value) && Number.isFinite(target) && !impossible;
    if (measurable && !partialWindow) {
      if (m.want === 'up') {
        // e.g. availability: full budget is what is allowed to go missing.
        const fullBudget = m.measure === 'percentage' ? (100 - target) : target;
        const spent = Math.max(0, target - value);
        consumed = fullBudget > 0 ? spent / fullBudget : (spent > 0 ? Infinity : 0);
      } else {
        // want 'down': full budget is how far above target is allowed.
        const fullBudget = target;
        const spent = Math.max(0, value - target);
        consumed = fullBudget > 0 ? spent / fullBudget : (spent > 0 ? Infinity : 0);
      }
      status = consumed >= alertAt ? 'alert' : (consumed >= warnAt ? 'warn' : 'ok');
    }

    items.push({
      id: m.id,
      name: m.name || m.id,
      unit: m.unit || '',
      target: Number.isFinite(target) ? target : null,
      value: value === null || Number.isNaN(value) ? null : value,
      consumed: consumed === Infinity ? null : consumed,
      consumedUnbounded: consumed === Infinity,
      status,
      partialWindow,
      coverageDays: Number.isFinite(coverageDays) ? coverageDays : null,
      windowDays: Number.isFinite(windowDays) ? windowDays : null,
      // Honest: a short sample is evidence, not a certified 7-day burn-rate.
      insufficientHistory,
    });
  }

  const rank = { ok: 0, unknown: 1, warn: 2, alert: 3 };
  let overall = 'ok';
  for (const it of items) {
    if (rank[it.status] > rank[overall]) overall = it.status;
  }
  // "unknown" must not read as success; but it is not a confirmed breach either.
  if (items.length === 0) overall = 'unknown';

  return { overall, items };
}
