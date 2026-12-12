// SLO / SLA monitor — service level objectives for the storefront.
//
// A Level 5 platform does not say "it works" because the build passed; it says
// "it works" because every SLO is green and every breach is explained.
//
//   npm run slo:check        evaluate every SLO against committed evidence
//   npm run slo:baseline     write baseline from current state
//
// Every SLO has a target, a measurement, and a remediation owner. A breach is
// not a build failure by itself — it is a signal that the process must react.
// The gate fails only when an SLO is breached AND no corrective action is on file.
//
// The targets, the units and the measurement live in scripts/lib/slo.mjs,
// because this file and scripts/sla-monitor.mjs each used to carry their own
// copy of them — and the two copies disagreed about the same objective. One
// source, two reporters.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLOS, measureSLOs, summarizeSLOs, evaluateSloEarlyWarnings } from './lib/slo.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sloFile = path.join(root, 'metrics-slo.json');
const baselineFile = path.join(root, 'metrics-slo-baseline.json');
const correctiveFile = path.join(root, 'metrics-slo-corrective.json');

const now = new Date().toISOString();

const readJsonOrDefault = async (file, def) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return def;
  }
};

const measurements = await measureSLOs(root, SLOS);

const corrective = (await readJsonOrDefault(correctiveFile, {}));
const summary = summarizeSLOs(measurements, corrective);
const earlyWarnings = evaluateSloEarlyWarnings(measurements);
const unresolvedBreaches = summary.unresolvedBreaches.map((id) => measurements[id]);
const unresolvedBreachCount = summary.unresolvedBreachCount;

const result = {
  generatedAt: now,
  overall: summary.overall,
  gaps: summary.gaps,
  observedMisses: summary.observedMisses,
  earlyWarnings,
  measurements,
  unresolvedBreachCount,
};

await mkdir(path.dirname(sloFile), { recursive: true });
await writeFile(sloFile, JSON.stringify(result, null, 2) + '\n', 'utf8');

if (earlyWarnings.length > 0) {
  console.log(
    `[slo] EARLY WARNING: ${earlyWarnings.map((w) => w.message).join('; ')}`,
  );
}

let exitCode = 0;
if (unresolvedBreaches.length > 0) {
  console.log(
    `[slo] BREACH: ${unresolvedBreaches.length} SLO breached without corrective action: ${unresolvedBreaches.map((m) => m.id).join(', ')}`,
  );
  exitCode = 1;
} else {
  // A sampled value outside target is evidence even when the window is partial.
  // The headline must say so without turning it into a certified breach.
  if (summary.observedMisses.length > 0) {
    console.log(
      `[slo] DEGRADED: observed value outside target (not a certified breach): ${summary.observedMisses.join(', ')}`,
    );
  }
  // A partial window has a value but no "ok" status (see measureSLOs). Counting
  // gaps by value alone would still report "4/7 measured" while the evidence
  // file says two of those four are unknown — the same false confidence this
  // change exists to remove.
  const unknown = Object.values(measurements).filter(
    (m) => m.status === 'unknown' || m.value === null || m.value === undefined,
  );
  if (unknown.length > 0) {
    console.log(
      `[slo] OK with gaps: ${SLOS.length - unknown.length}/${SLOS.length} SLOs measured and within target; ${unknown.length} unknown: ${unknown.map((m) => m.id).join(', ')}`,
    );
  } else {
    console.log(`[slo] OK: all ${SLOS.length} SLOs measured and within target`);
  }
}

export { result, SLOS, unresolvedBreachCount };
process.exit(exitCode);
