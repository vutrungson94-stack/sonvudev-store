#!/usr/bin/env node
// L4 error-budget / burn-rate signal (docs/CMMI-L5-ROADMAP.md §3.1).
//
// Reads the SLO measurements (metrics-slo.json if present, otherwise measured
// live from the evidence on disk via scripts/lib/slo.mjs) and prints the error
// budget consumed per window objective. Never invents a number: an objective
// with no evidence, or a partial window, is `unknown`, not `ok`.
//
// Exit codes: 0 normally; 1 only with `--strict` AND a confirmed `alert`
// (>=50% of the full-window error budget spent on a measured, full window).
// `unknown`/`degraded` data is reported, never silently passed and never a
// self-certified green.
//
//   node scripts/burn-rate.mjs [--json] [--strict] [--root <dir>]
//     [--warn=0.25] [--alert=0.5] [--min-coverage-days=7]
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureSLOs, summarizeSLOs, summarizeErrorBudget, SLOS } from './lib/slo.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDefault = path.resolve(here, '..');

function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--')) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.split('=').slice(1).join('=') : fallback;
}
const has = (name) => process.argv.includes(`--${name}`);

async function readJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
}

async function main() {
  const root = path.resolve(arg('root', rootDefault));
  const num = (name, fallback) => {
    const v = Number(arg(name, fallback));
    return Number.isFinite(v) ? v : fallback;
  };
  const options = {
    warnAt: num('warn', 0.25),
    alertAt: num('alert', 0.5),
    minCoverageDays: num('min-coverage-days', 7),
  };

  // Prefer a committed snapshot; fall back to measuring from evidence.
  const snapshot = await readJson(path.join(root, 'metrics-slo.json'));
  const measurements = (snapshot && snapshot.measurements)
    ? snapshot.measurements
    : await measureSLOs(root, SLOS);

  const corrective = await readJson(path.join(root, 'build-reports', 'corrective-actions.json')) || {};
  const aggregate = summarizeSLOs(measurements, corrective);
  const budget = summarizeErrorBudget(measurements, options);

  const report = {
    generatedAt: new Date().toISOString(),
    source: snapshot && snapshot.measurements ? 'metrics-slo.json' : 'measured-from-evidence',
    thresholds: options,
    aggregate,        // ok / degraded / breach from summarizeSLOs
    errorBudget: budget, // per-window-objective burn-rate
  };

  if (has('json')) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('[burn-rate] error budget per window SLO (unknown != ok; partial window != certified)');
    console.log(`[burn-rate] aggregate=${aggregate.overall} gaps=${aggregate.gaps.length} observedMisses=${aggregate.observedMisses.length} unresolvedBreaches=${aggregate.unresolvedBreachCount}`);
    if (budget.items.length === 0) {
      console.log('[burn-rate] no window SLOs to measure -> unknown');
    }
    for (const it of budget.items) {
      const consumed = it.consumedUnbounded ? 'unbounded' : (it.consumed == null ? 'n/a' : `${(it.consumed * 100).toFixed(1)}%`);
      const cov = it.coverageDays == null ? '?' : `${it.coverageDays.toFixed(2)}d`;
      const flags = [
        it.partialWindow ? 'partial' : null,
        it.insufficientHistory ? 'insufficient-history' : null,
      ].filter(Boolean).join(',');
      console.log(`  ${it.status.padEnd(7)} ${String(it.id).padEnd(14)} budget=${consumed} target=${it.target}${it.unit} value=${it.value ?? 'null'} coverage=${cov}${flags ? ` [${flags}]` : ''}`);
    }
    console.log(`[burn-rate] overall=${budget.overall} (alert>=${(options.alertAt * 100).toFixed(0)}%, warn>=${(options.warnAt * 100).toFixed(0)}%)`);
  }

  if (has('strict') && budget.overall === 'alert') process.exit(1);
}

main().catch((err) => { console.error('[burn-rate] failed:', err.message); process.exit(2); });
