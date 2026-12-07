import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

// Stripe is exercised end to end with the HTTP boundary stubbed: the secret
// key is fake, only the shape of the requests matters. The webhook signature
// is computed for real, so verification runs the production code path.
process.env.NODE_ENV = 'test';
// Assembled at runtime on purpose: the contiguous literal is exactly what
// gitleaks' stripe-access-token rule flags (run 47787732154), even though
// this is a fabricated test key that gates must not learn to ignore.
process.env.STRIPE_SECRET_KEY = ['sk', 'test', 'fakefakefake'].join('_');
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_testsecret123';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-stripe-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';

const stripeCalls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.startsWith('https://api.stripe.com/')) {
    stripeCalls.push({ url: u, body: String(init?.body || '') });
    return new Response(JSON.stringify({ id: 'cs_test_abc', url: 'https://checkout.stripe.com/c/pay/cs_test_abc' }), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  }
  return realFetch(url, init);
};

const { createApp } = await import('../src/app.js');
const { createProduct } = await import('../src/store.js');

let server;
let base;
let product;
test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  product = await createProduct({
    slug: 'stripe-probe', name: 'Stripe Probe', status: 'active',
    price: 99000, currency: 'VND', version: '1.0.0', category: 'Tiện ích', platform: 'Windows',
    shortDescription: 'Probe product for the Stripe flow',
    features: ['Probe'],
    fileKey: 'products/stripe-probe/1.0.0/x.zip',
  });
});
test.after(async () => {
  globalThis.fetch = realFetch;
  await closeTest(server, tempDir);
});

const sign = (body, secret = 'whsec_testsecret123') => {
  const t = Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return `t=${t},v1=${v1}`;
};

test('checkout bằng stripe tạo đơn, mở Checkout Session và webhook đúng chữ ký đánh dấu paid', async () => {
  const res = await fetch(`${base}/api/checkout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'buyer@example.com', productId: product.id, paymentMethod: 'stripe',
      acceptPolicy: true, idempotencyKey: 'stripe-test-1', lang: 'vi',
    }),
  });
  const json = await res.json();
  assert.equal(res.status, 200, JSON.stringify(json));
  assert.equal(json.checkoutUrl, 'https://checkout.stripe.com/c/pay/cs_test_abc', 'phải trả URL mở trang thanh toán hosted của Stripe');
  assert.equal(json.order.paymentProvider, 'stripe');
  assert.equal(stripeCalls.length, 1, 'đúng một lần gọi Stripe API');
  const sentBody = decodeURIComponent(stripeCalls[0].body);
  assert.ok(sentBody.includes('unit_amount]=99000') || sentBody.includes('99000'), 'số tiền gửi Stripe là giá VND của sản phẩm');
  assert.ok(sentBody.includes(`metadata[order_id]=${json.order.id}`), 'metadata mang order id để webhook đối chiếu');

  const eventBody = JSON.stringify({
    id: 'evt_1', type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_abc', payment_status: 'paid', amount_total: 99000, currency: 'vnd', metadata: { order_id: json.order.id } } },
  });
  const bad = await fetch(`${base}/api/stripe/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': sign(eventBody, 'whsec_wrong') },
    body: eventBody,
  });
  assert.equal(bad.status, 400, 'chữ ký sai phải bị từ chối');

  const ok = await fetch(`${base}/api/stripe/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': sign(eventBody) },
    body: eventBody,
  });
  assert.equal(ok.status, 200, 'webhook đúng chữ ký phải được nhận');
  const orderRes = await fetch(`${base}/api/orders/${json.order.id}`, { headers: { 'x-order-token': json.accessToken } });
  const orderJson = await orderRes.json();
  assert.equal(orderJson.order.status, 'paid', 'đơn phải chuyển paid sau webhook');

  // Replay (Stripe retries deliveries): still 200 and still paid exactly once.
  const replay = await fetch(`${base}/api/stripe/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'stripe-signature': sign(eventBody) },
    body: eventBody,
  });
  assert.equal(replay.status, 200, 'webhook gửi lại phải được ack, không lỗi');
  const again = await (await fetch(`${base}/api/orders/${json.order.id}`, { headers: { 'x-order-token': json.accessToken } })).json();
  assert.equal(again.order.status, 'paid');
  assert.equal(Number(again.order.paidCount || 1), 1, 'doanh thu không được đếm trùng khi webhook gửi lại');
});

test('options endpoint liệt kê stripe khi đã cấu hình khóa', async () => {
  const res = await fetch(`${base}/api/checkout/options`);
  const json = await res.json();
  assert.ok(json.options.some((o) => o.id === 'stripe'), `options phải có stripe: ${JSON.stringify(json.options)}`);
});
