// DORA metrics — deployment frequency, lead time, change failure rate, MTTR.
//
// Computed from git history only, so a fresh clone reproduces them offline.
// The four numbers are defined here, and only here:
//
//   deploymentFrequency  tags per week over the trailing 90-day window
//                        (total tags ever is a vanity number, not a frequency)
//   leadTimeDays         mean days from the first commit in a release range to
//                        the tag that shipped it - i.e. how long a change takes
//                        to reach production, which is what DORA's lead time
//                        for changes means
//   changeFailureRate    share of tags whose tagged commit (or its immediate
//                        parent) carries a fix:/hotfix:/bug: subject - a release
//                        that shipped a fix for something that had just broken
//   mttrDays             mean days from such a failed tag to the next tag that
//                        ships the fix - null until there is at least one pair
//
//   npm run dora:metrics        compute and write metrics-dora.json (+ history)
//   npm run dora:check          same, but exit 1 when change failure rate rose
//
// --check is the gate. It compares against the previously committed
// metrics-dora.json, so a release that regresses the rate fails the job.
import { execFileSync } from 'node:child_process';
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isFailedReleaseSubject, changeFailureRateOf, meanDaysToNextTag } from './lib/dora.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const doraFile = path.join(root, 'metrics-dora.json');
const doraHistoryFile = path.join(root, 'metrics-dora-history.json');
const CHECK = process.argv.includes('--check');
const WINDOW_DAYS = 90;
const WINDOW_WEEKS = WINDOW_DAYS / 7;
const git = (args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};

const now = new Date();
const nowMs = now.getTime();
const cutoff = new Date(nowMs - WINDOW_DAYS * 24 * 60 * 60 * 1000);

// All tags with their creation dates, newest first.
//
// `git for-each-ref`, not `git tag --creatordate`: the listing form of
// --creatordate is not available on every git this repository is opened with,
// and the failure is silent — the helper returns an empty string, every tag
// disappears, and the metrics report "no deployments" for a repository that has
// deployed hundreds of times. A measurement that cannot tell the difference
// between "no tags" and "wrong git flag" is not a measurement.
const tagLines = git(['for-each-ref', '--sort=-creatordate', '--format=%(creatordate:iso-strict) %(refname:short)', 'refs/tags']);
const allTags = tagLines
  ? tagLines
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const at = line.indexOf(' ');
        return { date: new Date(line.slice(0, at)), tag: line.slice(at + 1).trim() };
      })
      .filter((t) => Number.isFinite(t.date.getTime()))
  : [];
const tagsInWindow = allTags.filter((t) => t.date >= cutoff);

const deploymentFrequency = tagsInWindow.length > 0
  ? Number((tagsInWindow.length / WINDOW_WEEKS).toFixed(2))
  : null;

// Lead time: for each tag, the age of the oldest commit in the range since the
// previous tag (or the start of history for the oldest tag in the window).
//
// The first release is the exception, and it is a real one. With no previous
// tag there is no "this release" to measure: the range would be every commit
// since the repository began, and the number would be the age of the project
// wearing the name of a lead time. It is reported as unknown until there is a
// second release to measure against.
let leadTimeDays = 0;
let leadTimeSamples = 0;
let leadTimeBasis = 'previous-tag';
for (let i = allTags.length - 1; i >= 0; i -= 1) {
  const current = allTags[i];
  if (current.date < cutoff) continue;
  const prevTag = allTags[i + 1];
  if (!prevTag) {
    leadTimeBasis = 'needs-a-previous-tag';
    continue;
  }
  const oldest = git(['log', '--format=%cI', '--reverse', `${prevTag.tag}..${current.tag}`]).split('\n').find((line) => line.trim());
  if (oldest) {
    const days = (current.date.getTime() - new Date(oldest.trim()).getTime()) / (1000 * 60 * 60 * 24);
    leadTimeDays += days;
    leadTimeSamples += 1;
  }
}
if (leadTimeSamples > 0) leadTimeDays = leadTimeDays / leadTimeSamples;

// Change failure rate over the trailing window: a tag whose tagged commit or
// its immediate parent carries a conventional fix subject is counted as
// failed. This is a commit-subject PROXY (named as such in the output), not a
// count of production incidents — the classification lives in lib/dora.mjs so
// its test exercises the same code this gate runs.
const failedTags = [];
for (const t of tagsInWindow) {
  const subjects = [git(['log', '-1', '--format=%s', t.tag]), git(['log', '-2', '--format=%s', t.tag]).split('\n')[1] || ''];
  if (subjects.some(isFailedReleaseSubject)) failedTags.push(t);
}
const changeFailureRate = changeFailureRateOf(failedTags.length, tagsInWindow.length);

// MTTR: days from a failed tag to the NEXT tag, averaged over the window.
// `allTags` is newest-first (for-each-ref --sort=-creatordate), so the next
// tag must be selected chronologically — the previous `.find(date > t.date)`
// returned the newest tag in the whole list and inflated MTTR with the age
// of the window (10.11 days reported while releases landed <1 day apart).
const { mttrDays, samples: mttrSampleCount } = meanDaysToNextTag(failedTags, allTags);

const metrics = {
  generatedAt: now.toISOString(),
  windowDays: WINDOW_DAYS,
  // Where the numbers come from, and how much data they are made of.
  //
  // A number without its sample size is a claim; a number with one is a
  // measurement. When there is nothing to measure — no release has been
  // tagged, which is the normal state of a repository that never tags its
  // deploys — the value is null, not 0. Zero says "we deployed and failed
  // every time"; null says "we do not know", which is what is true.
  source: 'git tags (one tag per release, created by CI after a deploy)',
  sampleSize: tagsInWindow.length,
  deploymentFrequency,
  deploymentsInWindow: tagsInWindow.length,
  totalDeployments: allTags.length,
  leadTimeDays: leadTimeSamples > 0 ? Number(leadTimeDays.toFixed(2)) : null,
  leadTimeSamples,
  leadTimeBasis,
  changeFailureRate: changeFailureRate == null ? null : Number(changeFailureRate.toFixed(4)),
  failedChanges: failedTags.length,
  totalChanges: tagsInWindow.length,
  // The two fields above are a commit-subject proxy, and the file must say so
  // where a reader meets the number — a CFR without its basis reads as a
  // production-incident rate, which this repository does not measure.
  changeFailureRateBasis: 'proxy: tagged commit or its parent matches ^(fix|hotfix|bug)(scope)?: — not a production-incident count',
  mttrDays: mttrDays == null ? null : Number(mttrDays.toFixed(2)),
  mttrBasis: 'proxy: mean days from a failed tag (above) to the chronologically next tag',
  mttrSamples: mttrSampleCount,
};

const history = await (async () => {
  try {
    return JSON.parse(await readFile(doraHistoryFile, 'utf8'));
  } catch {
    return { schema: 1, history: [] };
  }
})();
history.history.push(metrics);
// Keep roughly a year of weekly snapshots.
if (history.history.length > 104) history.history = history.history.slice(-104);

// Read the previous snapshot *before* overwriting it, so --check has a baseline.
let previous = null;
try {
  previous = JSON.parse(await readFile(doraFile, 'utf8'));
} catch {
  previous = null;
}

await mkdir(path.dirname(doraFile), { recursive: true });
await writeFile(doraFile, JSON.stringify(metrics, null, 2) + '\n', 'utf8');
await writeFile(
  doraHistoryFile,
  JSON.stringify(history, null, 2) + '\n',
  'utf8',
);

const show = (value, suffix = '') => (value == null ? 'n/a' : `${value}${suffix}`);
console.log(
  `[dora] window=${WINDOW_DAYS}d deploymentFrequency=${show(metrics.deploymentFrequency)}/week deployments=${metrics.deploymentsInWindow} `
  + `leadTimeDays=${show(metrics.leadTimeDays)} changeFailureRate=${show(metrics.changeFailureRate == null ? null : (metrics.changeFailureRate * 100).toFixed(1) + '%')} `
  + `mttrDays=${show(metrics.mttrDays == null ? null : metrics.mttrDays.toFixed(1))} samples=${metrics.sampleSize}`,
);

if (CHECK) {
  // The gate: a change failure rate that is not below the previous snapshot fails.
  // Without a prior snapshot there is nothing to regress against, so the gate passes
  // and says so - it does not invent a baseline.
  //
  // A snapshot with no samples is not a baseline either. Comparing a rate of
  // zero releases against a rate of two releases is not a measurement of a
  // regression; it is comparing the absence of data with the presence of it.
  const prev = previous && typeof previous.changeFailureRate === 'number' ? previous.changeFailureRate : null;
  if (prev == null || metrics.changeFailureRate == null) {
    console.log('[dora:check] no previous snapshot to compare against - baseline recorded');
    process.exit(0);
  }
  if (metrics.changeFailureRate > prev) {
    console.log(
      `[dora:check] change failure rate regressed: ${(prev * 100).toFixed(1)}% -> ${(metrics.changeFailureRate * 100).toFixed(1)}%`,
    );
    process.exit(1);
  }
  console.log('[dora:check] change failure rate did not regress');
}

export { metrics, deploymentFrequency, leadTimeDays, changeFailureRate, mttrDays };
