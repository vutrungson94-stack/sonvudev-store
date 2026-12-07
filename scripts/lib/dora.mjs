// Pure DORA calculations, shared by scripts/dora-metrics.mjs and its tests.
//
// Keeping them free of git/process I/O means a negative control can exercise
// the exact code the gate runs — the same reason scripts/lib/spc.mjs and
// scripts/lib/benchmark.mjs exist. dora-metrics.mjs used to define this logic
// inline and run its whole main() on import, so none of it was testable and a
// wrong MTTR could ship silently into the trend series.

/**
 * A release is counted as "failed" (proxy) when its tagged commit subject
 * follows the repository's conventional-commit fix prefix:
 * `fix:`, `fix(scope):`, `hotfix:`, `bug:` (with optional `!`).
 *
 * The separator is required: `fixture: rename` and `bugfix stuff` are not fix
 * releases. This matches the basis defect-escape.mjs already declares for its
 * commit-subject proxy (`^(fix|hotfix|bug):`), plus the scoped form this
 * repository actually writes (`fix(ci): ...`).
 */
export const isFailedReleaseSubject = (subject) =>
  /^(fix|hotfix|bug)(\([^)]*\))?!?:\s/i.test(String(subject ?? '').trim());

/** Change failure rate over a set of tagged releases; null when nothing was tagged. */
export function changeFailureRateOf(failedCount, totalCount) {
  return totalCount > 0 ? failedCount / totalCount : null;
}

/**
 * Days from `tag` to the NEXT tag after it (chronologically), or null when no
 * later tag exists. The result must not depend on the order tags are listed
 * in — a newest-first listing (git for-each-ref --sort=-creatordate) is a
 * presentation order, not a chronology.
 */
export function daysToNextTag(allTags, tag) {
  const later = (Array.isArray(allTags) ? allTags : [])
    .filter((other) => other && other.date > tag.date)
    .sort((a, b) => a.date - b.date);
  return later.length > 0 ? (later[0].date - tag.date) / (1000 * 60 * 60 * 24) : null;
}

/**
 * Mean days from each failed tag to the next tag. Failed tags with no later
 * tag contribute no sample (their recovery is not yet observable), never a 0.
 *
 * @returns {{mttrDays: number|null, samples: number}}
 */
export function meanDaysToNextTag(failedTags, allTags) {
  const samples = [];
  for (const tag of Array.isArray(failedTags) ? failedTags : []) {
    const days = daysToNextTag(allTags, tag);
    if (days !== null) samples.push(days);
  }
  return {
    mttrDays: samples.length > 0 ? samples.reduce((a, b) => a + b, 0) / samples.length : null,
    samples: samples.length,
  };
}
