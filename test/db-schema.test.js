// Pins the database field contract: the snapshot must keep the columns that
// broke live on 22/12, and the offline checker must stay green on this tree.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const snapshot = JSON.parse(readFileSync('docs/db-schema.json', 'utf8'));

test('snapshot schema giữ các cột từng làm hỏng live ngày 22/12', () => {
  // checkout hỏng từ 03/11 vì orders.lang; license và gom họ cũng vì thiếu cột.
  assert.ok(snapshot.tables.orders.includes('lang'), 'orders.lang phải có trong snapshot');
  assert.ok(snapshot.tables.orders.includes('license_code'), 'orders.license_code phải có trong snapshot');
  assert.ok(snapshot.tables.products.includes('item_group_id'), 'products.item_group_id phải có trong snapshot');
});

test('check-db-schema xanh trên cây hiện tại', () => {
  const result = spawnSync(process.execPath, ['scripts/check-db-schema.mjs'], { encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(result.stdout, /\[schema\] OK/);
});
