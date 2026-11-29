import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The shop's test environment must be applied before src/ is imported: config.js
// reads the environment once at load. See helpers/env.mjs for why a missing entry
// used to make 26 tests pass only on the author's machine.
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

// The archive job used to write a GitHub Release and stop there, so the Supabase
// free-tier database kept growing. These cover the endpoint that actually removes
// a row and the workflow ordering that makes the removal safe: release first,
// delete second, and only for orders that are really finished.
process.env.NODE_ENV = 'test';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-archive-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.BANK_NAME = 'Test Bank';
process.env.BANK_ACCOUNT_NAME = 'SonVuDev Test';
process.env.BANK_ACCOUNT_NUMBER = '0123456789';
process.env.BANK_BIN = '970436';
process.env.ADMIN_API_TOKEN = 'test-admin-token';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';
process.env.ORDER_SWEEP_DISABLED = '1';
process.env.APP_URL = 'http://127.0.0.1:4181';

const { createApp } = await import('../src/app.js');
const { getOrder } = await import('../src/store.js');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let server;
let base;
let product;
let seq = 0;
const auth = { 'content-type': 'application/json', 'x-admin-token': 'test-admin-token' };

const makeOrder = async () => {
  seq += 1;
  const response = await fetch(`${base}/api/checkout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      productId: product.id,
      email: `archive${seq}@example.com`,
      customerName: 'Archive Test',
      acceptPolicy: 'on',
      paymentMethod: 'bank_transfer',
    }),
  });
  return (await response.json()).order;
};

test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const response = await fetch(`${base}/api/admin/products`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify({ name: 'Archive Tester', price: 99000, currency: 'VND', fileKey: 'products/archive-tester/1.0.0/p.exe', status: 'active' }),
  });
  product = (await response.json()).product;
});

test.after(async () => { await closeTest(server, tempDir); });

test('không có admin token thì không xoá được đơn', async () => {
  const order = await makeOrder();
  const response = await fetch(`${base}/api/admin/orders/${order.id}`, { method: 'DELETE' });
  assert.equal(response.status, 401, 'xoá đơn phải đi qua middleware admin');
  assert.ok(await getOrder(order.id), 'đơn vẫn còn sau khi bị từ chối');
});

test('xoá đúng một đơn, đơn khác nguyên vẹn, xoá lần hai trả 404', async () => {
  const target = await makeOrder();
  const keeper = await makeOrder();
  const first = await fetch(`${base}/api/admin/orders/${target.id}`, { method: 'DELETE', headers: auth });
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { ok: true, id: target.id });
  // getOrder() trả undefined ở nhánh local-JSON và null ở nhánh Supabase; cả hai
  // đều có nghĩa "không còn". Chỉ khẳng định điều đó, không ép kiểu về null.
  assert.ok(!(await getOrder(target.id)), 'đơn đích phải biến mất khỏi store');
  assert.ok(await getOrder(keeper.id), 'đơn khác không được đụng tới');

  const second = await fetch(`${base}/api/admin/orders/${target.id}`, { method: 'DELETE', headers: auth });
  assert.equal(second.status, 404, 'xoá lần hai phải idempotent');
});

test('workflow archive đăng release trước, phân trang, lọc theo deliveredAt, rồi mới xoá', async () => {
  const workflow = await fs.readFile(path.join(root, '.github/workflows/archive-orders.yml'), 'utf8');
  assert.match(workflow, /hasMore/, 'phải đi hết các trang của /api/admin/orders');
  assert.match(workflow, /offset=/, 'phải truyền offset cho mỗi trang');
  assert.match(workflow, /deliveredAt/, 'đơn đã giao có status pending — phải lọc theo deliveredAt');
  assert.match(workflow, /gh release create/, 'phải có bản lưu trữ trước khi xoá');
  const releaseAt = workflow.indexOf('gh release create');
  const deleteAt = workflow.indexOf('-X DELETE');
  assert.ok(releaseAt >= 0 && deleteAt > releaseAt, 'không được xoá trước khi Release upload thành công');
});
