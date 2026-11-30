// Artifact byte budget — a real gate, not a report that says 100%.
//
// The repo used to commit 20 MB of release zips and 12 MB of experimental
// Lighthouse JSON. They are not deploy inputs (ARTIFACT_PATH is publish-output/node),
// but every clone and push carried them. This script measures the bytes on disk
// against config/capacity.json and fails when a group grows past its budget.
//
//   npm run capacity:check   print the active tier and lock provider only
//   npm run artifact:budget  measure and fail on over-budget groups
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCapacity, isPaid, lockProvider } from './lib/capacity.mjs';
import { measureArtifactBytes, checkArtifactBudget } from './lib/artifact.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const capacity = await loadCapacity(root);
const paid = isPaid(capacity);

if (process.argv.includes('--capacity')) {
  console.log(
    `[capacity] tier=${capacity.tier} paid=${paid} lock=${lockProvider(capacity)} source=${capacity.source}`,
  );
  process.exit(0);
}

const measured = await measureArtifactBytes(root);
const result = checkArtifactBudget(measured, capacity.artifactBudgetKB);

console.log(
  `[artifact] release ${measured.releaseTrackedKB} KiB (${measured.releaseFiles} files), `
  + `lighthouse ${measured.lighthouseJsonTrackedKB} KiB (${measured.lighthouseFiles} files), `
  + `shipped assets ${measured.shippedAssetsKB} KiB`,
);

if (result.ok) {
  console.log('[artifact] PASS: all groups within budget');
  process.exit(0);
}

for (const v of result.violations) {
  console.error(`[artifact] OVER BUDGET: ${v.key} ${v.actualKB} KiB > ${v.limitKB} KiB`);
}
process.exit(1);
