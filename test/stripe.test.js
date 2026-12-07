import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import './helpers/env.mjs';

const { verifyStripeSignature, buildCheckoutSessionParams } = await import('../src/stripe.js');
const { paymentOptions } = await import('../src/payments.js');

const SECRET = 'whsec_testsecret123';
const sign = (body, t) => {
  const ts = t ?? Math.floor(Date.now() / 1000);
  const v1 = crypto.createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');
  return { header: `t=${ts},v1=${v1}`, ts };
};

test('verifyStripeSignature accepts a correctly signed payload', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const { header, ts } = sign(body);
  assert.equal(verifyStripeSignature(body, header, SECRET, { nowSeconds: ts }), true);
});

test('verifyStripeSignature rejects tampered body, wrong secret and expired timestamp', () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const { header, ts } = sign(body);
  assert.equal(verifyStripeSignature(body.replace('evt_1', 'evt_2'), header, SECRET, { nowSeconds: ts }), false,
    'body bị sửa sau khi ký phải trượt');
  assert.equal(verifyStripeSignature(body, header, 'whsec_other', { nowSeconds: ts }), false);
  assert.equal(verifyStripeSignature(body, header, SECRET, { nowSeconds: ts + 3600 }), false,
    'chữ ký quá hạn 300s phải trượt');
  assert.equal(verifyStripeSignature(body, 'garbage', SECRET, { nowSeconds: ts }), false);
  assert.equal(verifyStripeSignature(body, '', SECRET, { nowSeconds: ts }), false);
  assert.equal(verifyStripeSignature(body, header, '', { nowSeconds: ts }), false,
    'chưa cấu hình webhook secret thì không bao giờ khớp');
});

test('buildCheckoutSessionParams mang đúng tiền VND, metadata đơn và callback', () => {
  const params = buildCheckoutSessionParams({
    orderId: 'ORDER-1',
    product: { name: 'PC Cleanup', version: '1.0.0', price: 99000, currency: 'VND' },
    customerEmail: 'buyer@example.com',
    successUrl: 'https://shop.example/stripe-return.html',
    cancelUrl: 'https://shop.example/?buy=p1',
  });
  const get = (k) => params.get(k);
  assert.equal(get('mode'), 'payment');
  assert.equal(get('line_items[0][price_data][currency]'), 'vnd');
  assert.equal(get('line_items[0][price_data][unit_amount]'), '99000');
  assert.equal(get('line_items[0][quantity]'), '1');
  assert.equal(get('metadata[order_id]'), 'ORDER-1');
  assert.equal(get('client_reference_id'), 'ORDER-1');
  assert.equal(get('customer_email'), 'buyer@example.com');
  assert.equal(get('success_url'), 'https://shop.example/stripe-return.html');
  assert.equal(get('cancel_url'), 'https://shop.example/?buy=p1');
  assert.match(get('line_items[0][price_data][product_data][name]') || '', /PC Cleanup/);
});

test('paymentOptions chỉ thêm stripe khi được cấu hình và ưu tiên nó cho khách quốc tế', () => {
  const without = paymentOptions('US', { paypal: true });
  assert.ok(!without.some((o) => o.id === 'stripe'), 'chưa cấu hình thì không hiện stripe');
  assert.equal(without[0].id, 'paypal', 'giữ nguyên ưu tiên PayPal cho khách quốc tế khi không có stripe');

  const withStripe = paymentOptions('US', { paypal: true, stripe: true });
  assert.ok(withStripe.some((o) => o.id === 'stripe'));
  assert.equal(withStripe[0].id, 'stripe', 'khách quốc tế: stripe đứng đầu');

  const domestic = paymentOptions('VN', { bank: true, paypal: true, stripe: true });
  assert.equal(domestic[0].id, 'bank_transfer', 'khách trong nước: chuyển khoản vẫn đứng đầu');
  assert.ok(domestic.some((o) => o.id === 'stripe'), 'nhưng thẻ vẫn là một lựa chọn chọn được');
});
