import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { isFailedReleaseSubject, changeFailureRateOf, daysToNextTag, meanDaysToNextTag } from '../scripts/lib/dora.mjs';

// Negative controls for the DORA numbers. The MTTR test is the important one:
// the pre-fix script listed tags newest-first and took `.find(date > failed)`,
// which returns the NEWEST tag, not the next one — so MTTR measured "days to
// the latest release" and inflated with the age of the window. A measurement
// must not change when the same tags are listed in a different order.

const day = (d) => ({ date: new Date(Date.UTC(2026, 0, d)), tag: `v${d}` });

test('MTTR is measured to the NEXT tag, not the newest tag in the list', () => {
  const failed = day(1);
  const next = day(2);
  const newest = day(11);
  // Ascending order first…
  assert.equal(daysToNextTag([failed, next, newest], failed), 1);
  // …then the order git for-each-ref -creatordate actually returns (newest first),
  // which is the order that used to produce 10 days for the same history.
  assert.equal(daysToNextTag([newest, next, failed], failed), 1,
    'listing order must not change the measurement');
  assert.equal(daysToNextTag([next, failed, newest], failed), 1);
});

test('meanDaysToNextTag averages per-failed-tag gaps to the next tag', () => {
  const tags = [day(1), day(2), day(11), day(13)];
  const failed = [tags[0], tags[2]]; // gaps: 1 day, then 2 days
  assert.deepEqual(meanDaysToNextTag(failed, tags), { mttrDays: 1.5, samples: 2 });
  // Same history, tags listed newest-first (the gate's real input order).
  assert.deepEqual(meanDaysToNextTag(failed, [...tags].reverse()), { mttrDays: 1.5, samples: 2 });
});

test('a failed tag with no later tag contributes no sample, never 0', () => {
  const tags = [day(1), day(2)];
  const result = meanDaysToNextTag([tags[1]], tags);
  assert.equal(result.mttrDays, null);
  assert.equal(result.samples, 0);
  assert.equal(daysToNextTag(tags, tags[1]), null);
});

test('no tags at all is null, not a 0% failure rate', () => {
  assert.deepEqual(meanDaysToNextTag([], []), { mttrDays: null, samples: 0 });
  assert.equal(changeFailureRateOf(0, 0), null);
  assert.equal(changeFailureRateOf(1, 4), 0.25);
});

test('failed-release subjects follow the repo convention, separator required', () => {
  assert.equal(isFailedReleaseSubject('fix: correct the parser'), true);
  assert.equal(isFailedReleaseSubject('fix(ci): shard the coverage job'), true);
  assert.equal(isFailedReleaseSubject('hotfix: rollback the release'), true);
  assert.equal(isFailedReleaseSubject('bug: null in the cart'), true);
  assert.equal(isFailedReleaseSubject('Fix(Blog): sticky language bar'), true);
  // The old loose prefix /^(fix|hotfix|bug)/i counted all of these as failures:
  assert.equal(isFailedReleaseSubject('fixture: rename the test data'), false);
  assert.equal(isFailedReleaseSubject('bugfix stuff in passing'), false);
  assert.equal(isFailedReleaseSubject('fix the parser someday'), false);
  assert.equal(isFailedReleaseSubject('docs: fix a typo in the guide'), false);
  assert.equal(isFailedReleaseSubject(''), false);
  assert.equal(isFailedReleaseSubject(null), false);
});

test('re-measurement is deterministic: same input, same numbers, twice', () => {
  const tags = [day(1), day(4), day(9)];
  const first = meanDaysToNextTag([tags[0]], tags);
  const second = meanDaysToNextTag([tags[0]], tags);
  assert.deepEqual(first, second);
  assert.equal(first.mttrDays, 3);
});
