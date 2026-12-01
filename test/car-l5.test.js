import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCarRecords, lintCarRecords } from '../scripts/lib/car.mjs';

const NOW = '2026-12-20T00:00:00.000Z';
// A NEW record (opened at/after cutover 2026-12-01).
const newRecord = (extra = {}) => ({ Id: 'n1', Timestamp: '2026-12-10T00:00:00Z', Status: 'Open', ...extra });

test('lintCarRecords grandfathers legacy records', () => {
  const legacy = { Id: 'old', Timestamp: '2026-11-20T00:00:00Z', Status: 'Open' };
  assert.equal(lintCarRecords([legacy]).ok, true);
});

test('lintCarRecords ignores non-open records', () => {
  assert.equal(lintCarRecords([newRecord({ Status: 'Resolved' })]).ok, true);
});

test('a new CAR without owner/due/rootCause/prevention is incomplete', () => {
  const { ok, incomplete } = lintCarRecords([newRecord()]);
  assert.equal(ok, false);
  assert.deepEqual(incomplete[0].missing.sort(), ['dueDate', 'owner', 'prevention', 'rootCause'].sort());
});

test('a complete new CAR passes', () => {
  const complete = newRecord({
    Owner: 'platform-team',
    DueDate: '2026-12-30',
    RootCause: 'gate did not check X',
    Prevention: 'add check + test so X cannot recur',
  });
  assert.equal(lintCarRecords([complete]).ok, true);
});

test('aliases are accepted (owner/assignee, due, cause, action, remediation)', () => {
  const r = newRecord({ assignee: 'x', due: '2026-12-30', cause: 'c', remediation: 'fix + test' });
  assert.equal(lintCarRecords([r]).ok, true);
});

test('requireEvidence adds an evidence requirement', () => {
  const complete = newRecord({ Owner: 'x', DueDate: 'd', RootCause: 'c', Prevention: 'p' });
  assert.equal(lintCarRecords([complete], { requireEvidence: true }).ok, false);
  assert.equal(lintCarRecords([{ ...complete, Evidence: 'test + link' }], { requireEvidence: true }).ok, true);
});

test('checkCarRecords only enforces fields when requireFields is set', () => {
  const bare = [newRecord()]; // complete enough for the 14-day budget, inside window
  assert.equal(checkCarRecords(bare, NOW).ok, true); // budget-only
  const strict = checkCarRecords(bare, NOW, { requireFields: true });
  assert.equal(strict.ok, false);
  assert.equal(strict.incomplete.length, 1);
});
