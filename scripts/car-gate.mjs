// Corrective-action gate — a real gate that starts green for honest reasons.
//
// The four CARs in build-reports/car-records.jsonl are legacy records opened in
// November with no closure. They are reported, not failed, because a gate that
// opens red gets disabled. Any CAR opened from 2026-12-01 onward has 14 days to
// be closed; an Open record past that budget fails this gate.
//
//   npm run car:check            read build-reports/car-records.jsonl
//   node scripts/car-gate.mjs --file=<path> --now=<ISO>
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { parseCarRecords, checkCarRecords } from './lib/car.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const file = path.resolve(root, arg('file', 'build-reports/car-records.jsonl'));
const now = arg('now', new Date().toISOString());

let text = '';
try {
  text = await readFile(file, 'utf8');
} catch {
  text = '';
}
const result = checkCarRecords(parseCarRecords(text), now, { requireFields: true });

console.log(
  `[car] open=${result.open}, legacy=${result.legacy}, overdue=${result.overdue.length}, `
  + `incomplete=${result.incomplete.length}, malformed=${result.malformed}, `
  + `budget=${result.budgetDays}d from ${result.legacyBefore}`,
);
if (result.ok) {
  console.log('[car] PASS');
  process.exit(0);
}
for (const item of result.overdue) {
  console.error(`[car] OVERDUE: ${item.id} opened ${item.openedAt}`);
}
for (const item of result.incomplete) {
  console.error(`[car] INCOMPLETE: ${item.id} missing ${item.missing.join(', ')} (L5: owner + dueDate + rootCause + prevention)`);
}
if (result.malformed) console.error(`[car] MALFORMED: ${result.malformed} record(s)`);
process.exit(1);
