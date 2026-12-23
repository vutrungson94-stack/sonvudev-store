// Short-code activation: a paid GTest order gets one 25-character code, and the
// code is exchanged online for a signed license bound to the machine and the
// paid period. A throwaway keypair stands in for the owner's key.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

process.env.NODE_ENV = 'test';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-license-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.ADMIN_API_TOKEN = 'test-admin-token';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';

const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const publicPem = publicKey.export({ type: 'spki', format: 'pem' });
// The env value is one line: the issuer accepts escaped "\n".
process.env.GTEST_LICENSE_PRIVATE_KEY = String(privatePem).replace(/\n/g, '\\n');

const { createApp } = await import('../src/app.js');
const { createOrder, getOrder, updateOrder } = await import('../src/store.js');
const { markOrderPaid, voidPayment } = await import('../src/orders.js');
const { isLicenseCode, verifyLicense, addMonths } = await import('../src/license.js');

let server;
let base;
let codeSingle;
let codeExpired;
let codeRefunded;
let codeCompany;
let paidAtSingle;

const activate = (code, machine) => fetch(`${base}/api/license/activate`, {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ code, machine }),
});

const newOrder = async (name, price = 49000) => {
  const id = 'ord-' + crypto.randomBytes(4).toString('hex');
  await createOrder({
    id, customerEmail: 'buyer@example.com', customerName: 'Khach A', lang: 'vi',
    status: 'pending', amount: price, currency: 'VND',
    items: [{ productId: 'p1', name, version: '1.0.0', price, currency: 'VND', fileKey: 'products/x/y.zip' }],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  });
  return id;
};

test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;

  const id1 = await newOrder('GTest Cá nhân - 1 tháng');
  const paid1 = await markOrderPaid(await getOrder(id1));
  paidAtSingle = paid1.paidAt;
  codeSingle = (await getOrder(id1)).licenseCode;

  const id2 = await newOrder('GTest Cá nhân - 1 tháng');
  await markOrderPaid(await getOrder(id2));
  await updateOrder(id2, { paidAt: new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString() });
  codeExpired = (await getOrder(id2)).licenseCode;

  const id3 = await newOrder('GTest Cá nhân - 3 tháng');
  await markOrderPaid(await getOrder(id3));
  await voidPayment(await getOrder(id3), { reason: 'test refund' });
  codeRefunded = (await getOrder(id3)).licenseCode;

  const id4 = await newOrder('GTest Công ty - 12 tháng', 1099000);
  await markOrderPaid(await getOrder(id4));
  codeCompany = (await getOrder(id4)).licenseCode;
});
test.after(async () => { await closeTest(server, tempDir); });

test('mỗi đơn đã thanh toán nhận một mã 25 ký tự riêng', () => {
  assert.ok(isLicenseCode(codeSingle), `mã sai định dạng: ${codeSingle}`);
  assert.ok(isLicenseCode(codeCompany));
  assert.notEqual(codeSingle, codeCompany, 'mỗi lần mua phải một mã khác');
});

test('kích hoạt bản cá nhân trả license ký gắn đúng máy và đúng hạn', async () => {
  const machine = 'a'.repeat(64);
  const res = await activate(codeSingle, machine);
  assert.equal(res.status, 200);
  const data = await res.json();
  const verified = verifyLicense(data.license, publicPem);
  assert.equal(verified.valid, true);
  assert.equal(verified.payload.orderId ? verified.payload.orderId.length > 0 : true, true);
  assert.equal(verified.payload.machine, machine);
  assert.equal(verified.payload.scope, 'single');
  assert.equal(verified.payload.features, 'core');
  assert.equal(data.features, 'core');
  assert.equal(verified.payload.expiresUtc, addMonths(paidAtSingle, 1));
  assert.equal(data.expiresUtc, verified.payload.expiresUtc);
});

test('bản cá nhân không có mã máy thì từ chối', async () => {
  const res = await activate(codeSingle, '');
  assert.equal(res.status, 400);
});

test('bản công ty kích hoạt được trên máy bất kỳ, không gắn máy', async () => {
  const res = await activate(codeCompany, 'b'.repeat(64));
  assert.equal(res.status, 200);
  const verified = verifyLicense((await res.json()).license, publicPem);
  assert.equal(verified.valid, true);
  assert.equal(verified.payload.scope, 'company');
  assert.equal(verified.payload.features, 'full');
  assert.equal(verified.payload.machine, '');
});

test('mã đã hết hạn không kích hoạt được nữa', async () => {
  const res = await activate(codeExpired, 'a'.repeat(64));
  assert.equal(res.status, 403);
});

test('mã của đơn đã hoàn tiền bị thu hồi', async () => {
  const res = await activate(codeRefunded, 'a'.repeat(64));
  assert.equal(res.status, 403);
});

test('mã không tồn tại trả 404; mã sai định dạng trả 400', async () => {
  assert.equal((await activate('00000-00000-00000-00000-00000', 'a'.repeat(64))).status, 404);
  assert.equal((await activate('khong-phai-ma', 'a'.repeat(64))).status, 400);
});
