import test from 'node:test';
import assert from 'node:assert/strict';
// Test env before anything imports src/ (config reads env once at load).
import './helpers/env.mjs';

const { stripSensitive, buildSnapshotDocs } = await import('../scripts/backup-to-mongo.mjs');

test('stripSensitive removes credential-shaped keys at any depth, keeps the rest', () => {
  const out = stripSensitive({
    id: 'o1',
    email: 'a@example.com',
    accessToken: 'tok-123',
    nested: { apiKey: 'k', keep: 1, list: [{ password: 'p', v: 2 }] },
    notifications: { paid: { status: 'sent' } },
  });
  assert.deepEqual(out, {
    id: 'o1',
    email: 'a@example.com',
    nested: { keep: 1, list: [{ v: 2 }] },
    notifications: { paid: { status: 'sent' } },
  });
});

test('buildSnapshotDocs keys documents deterministically and stamps them', () => {
  const docs = buildSnapshotDocs({
    orders: [{ id: 'ord-1', total: 99000, downloadToken: 'x' }],
    leads: [{ email: 'a@example.com', product_slug: 'spark-capacity-tester-pro', created_at: '2026-12-01T00:00:00Z' }],
    products: [{ slug: 'pc-cleanup', name: 'PC Cleanup Pro' }],
    searches: [{ q_norm: 'dọn ram', lang: 'vi', results: 0, created_at: '2026-12-10T01:00:00Z' }],
  }, '2026-12-10T00:00:00.000Z');
  assert.equal(docs.orders[0]._id, 'order:ord-1');
  assert.equal(docs.orders[0].snapshotAt, '2026-12-10T00:00:00.000Z');
  assert.equal(docs.orders[0].data.downloadToken, undefined, 'token không được vào mirror');
  assert.equal(docs.leads[0]._id, 'lead:a@example.com|spark-capacity-tester-pro|2026-12-01T00:00:00Z');
  assert.equal(docs.products[0]._id, 'product:pc-cleanup');
  assert.equal(docs.products[0].kind, 'product');
  assert.equal(docs.searches[0]._id, 'search:dọn ram|vi|2026-12-10T01:00:00Z');
  assert.equal(docs.searches[0].kind, 'site_search');
});
