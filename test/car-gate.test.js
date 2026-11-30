import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCarRecords, checkCarRecords } from '../scripts/lib/car.mjs';

// A gate that opens red on four legacy records gets switched off. The cutover
// grandfathers them; every NEW Open CAR past 14 days must fail loudly.

const NOW = '2026-12-20T00:00:00.000Z';
const record = (id, timestamp, status = 'Open') => ({ Id: id, Timestamp: timestamp, Status: status });

test('legacy open records are reported but do not fail the gate', () => {
  const result = checkCarRecords([record('legacy', '2026-11-08T21:51:10Z')], NOW);
  assert.equal(result.ok, true);
  assert.equal(result.legacy, 1);
  assert.equal(result.overdue.length, 0);
});

test('a new CAR left Open past its budget fails with its id', () => {
  const result = checkCarRecords([record('new-1', '2026-12-01T00:00:00Z')], NOW);
  assert.equal(result.ok, false);
  assert.equal(result.overdue.length, 1);
  assert.equal(result.overdue[0].id, 'new-1');
});

test('a new CAR inside its budget passes', () => {
  const result = checkCarRecords([record('new-2', '2026-12-10T00:00:00Z')], NOW);
  assert.equal(result.ok, true);
  assert.equal(result.open, 1);
});

test('resolved records never count as open, whatever their age', () => {
  const result = checkCarRecords([record('done', '2026-12-01T00:00:00Z', 'Resolved')], NOW);
  assert.equal(result.ok, true);
  assert.equal(result.open, 0);
});

test('malformed records fail instead of being silently skipped', () => {
  const result = checkCarRecords([{ Id: 'bad', Timestamp: 'not-a-date', Status: 'Open' }], NOW);
  assert.equal(result.ok, false);
  assert.equal(result.malformed, 1);
});

test('JSONL parsing drops bad lines but keeps valid records', () => {
  const parsed = parseCarRecords('{bad\n' + JSON.stringify(record('good', '2026-12-10T00:00:00Z')) + '\n');
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].Id, 'good');
});
