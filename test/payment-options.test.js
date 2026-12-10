import test from 'node:test';
import assert from 'node:assert/strict';
// Shared test environment first, like every other suite.
import './helpers/env.mjs';

const { paymentOptions } = await import('../src/payments.js');

// Stripe was removed on 2026-12-10 (owner decision, see
// docs/CHANGE-PLAN-2026-12-10-REMOVE-STRIPE-GEMINI.md): no caller input may
// resurrect a card option, and the remaining rails keep their order.
test('không còn tuỳ chọn stripe ở bất kỳ cấu hình nào', () => {
  for (const country of ['VN', 'US', null]) {
    const options = paymentOptions(country, { bank: true, paypal: true, stripe: true });
    assert.ok(!options.some((o) => o.id === 'stripe'), `${country}: stripe phải vắng mặt`);
  }
});

test('thứ tự ưu tiên giữ nguyên: khách nội địa lên đầu là chuyển khoản, quốc tế là PayPal', () => {
  const domestic = paymentOptions('VN', { bank: true, paypal: true });
  assert.equal(domestic[0].id, 'bank_transfer');
  const intl = paymentOptions('US', { bank: true, paypal: true });
  assert.equal(intl[0].id, 'paypal');
  const unknown = paymentOptions(null, { bank: true, paypal: true });
  assert.equal(unknown[0].id, 'bank_transfer', 'quốc gia lạ giữ mặc định nội địa');
});
