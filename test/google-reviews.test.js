import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

// Google Customer Reviews opt-in (owner decision 2026-12-09). The contract:
// nothing Google loads until a paid order confirms AND the merchant id is
// configured; when it does load, the payload is exactly the five fields
// Google's integration requires, with the merchant id from config — never
// from markup a template typed by hand.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => readFile(path.join(root, name), 'utf8');

function loadGcr(merchantId) {
  const appended = [];
  const window = {};
  const document = {
    querySelector: () => (merchantId ? { dataset: { gcrMerchantId: merchantId } } : null),
    createElement: (tag) => ({ tagName: tag, src: '', async: false }),
    head: { appendChild: (node) => appended.push(node) },
  };
  return read('public/gcr-optin.js').then((code) => {
    vm.runInNewContext(code, { window, document, console });
    return { window, appended };
  });
}

const VALID = {
  order_id: 'SVD-TEST-1',
  email: 'buyer@example.com',
  delivery_country: 'US',
  estimated_delivery_date: '2026-12-09',
};

test('gcr-optin: hợp lệ thì tải platform.js một lần và render đúng payload', async () => {
  const { window, appended } = await loadGcr('1234567890');
  window.renderGcrSurvey(VALID);
  window.renderGcrSurvey(VALID);
  assert.equal(appended.length, 1, 'platform.js chỉ tải một lần');
  assert.equal(appended[0].src, 'https://apis.google.com/js/platform.js?onload=renderOptIn');

  let loadedModule = null;
  let rendered = null;
  window.gapi = {
    load: (name, cb) => { loadedModule = name; cb(); },
    surveyoptin: { render: (payload) => { rendered = payload; } },
  };
  window.renderOptIn();
  assert.equal(loadedModule, 'surveyoptin');
  assert.deepEqual({ ...rendered }, {
    merchant_id: '1234567890',
    order_id: 'SVD-TEST-1',
    email: 'buyer@example.com',
    delivery_country: 'US',
    estimated_delivery_date: '2026-12-09',
  });
});

test('gcr-optin: thiếu merchant id / email / nước / ngày hợp lệ thì không tải gì', async () => {
  const noMerchant = await loadGcr('');
  noMerchant.window.renderGcrSurvey(VALID);
  assert.equal(noMerchant.appended.length, 0, 'chưa cấu hình merchant id thì không tải script Google');

  for (const bad of [
    { ...VALID, email: '' },
    { ...VALID, order_id: '' },
    { ...VALID, delivery_country: 'USA' },
    { ...VALID, delivery_country: '' },
    { ...VALID, estimated_delivery_date: '09/12/2026' },
    null,
  ]) {
    const { window, appended } = await loadGcr('1234567890');
    window.renderGcrSurvey(bad);
    assert.equal(appended.length, 0, `payload hỏng (${JSON.stringify(bad)}) không được tải platform.js`);
  }
});

test('gcrOptInScript và CSP chỉ mở cho Google khi merchant id được cấu hình', async () => {
  const { env } = await import('../src/config.js');
  const { gcrOptInScript } = await import('../src/pages.js');
  const original = env.site.googleReviewsMerchantId;
  try {
    env.site.googleReviewsMerchantId = '';
    assert.equal(gcrOptInScript(), '', 'chưa cấu hình thì không có thẻ script nào');
    env.site.googleReviewsMerchantId = 'không-phải-số';
    assert.equal(gcrOptInScript(), '', 'merchant id không phải số thì không có thẻ script');
    env.site.googleReviewsMerchantId = '1234567890';
    assert.match(gcrOptInScript(), /src="\/gcr-optin\.js" data-gcr-merchant-id="1234567890"/,
      'đã cấu hình thì thẻ loader mang merchant id từ config');

    const { createApp } = await import('../src/app.js');
    const app = await createApp();
    const server = app.listen(0);
    const { port } = server.address();
    try {
      env.site.googleReviewsMerchantId = '';
      const off = await fetch(`http://127.0.0.1:${port}/paypal-return.html`);
      const offHtml = await off.text();
      assert.ok(!offHtml.includes('gcr-optin.js'), 'chưa cấu hình: trang xác nhận không nhắc loader');
      assert.ok(!(off.headers.get('content-security-policy') || '').includes('apis.google.com'),
        'chưa cấu hình: CSP không mở host Google nào');

      env.site.googleReviewsMerchantId = '1234567890';
      const on = await fetch(`http://127.0.0.1:${port}/paypal-return.html`);
      const onHtml = await on.text();
      assert.ok(onHtml.includes('data-gcr-merchant-id="1234567890"'), 'đã cấu hình: trang xác nhận mang merchant id');
      const csp = on.headers.get('content-security-policy') || '';
      assert.match(csp, /script-src[^;]*https:\/\/apis\.google\.com/, 'CSP mở apis.google.com cho script khi đã cấu hình');
      assert.match(csp, /frame-src[^;]*https:\/\/www\.google\.com/, 'CSP mở www.google.com cho frame khảo sát khi đã cấu hình');
    } finally {
      server.close();
    }
  } finally {
    env.site.googleReviewsMerchantId = original;
  }
});

test('trang xác nhận gọi khảo sát một lần từ đường thanh toán đã trả tiền, và privacy công khai việc này', async () => {
  const ret = await read('public/paypal-return.js');
  assert.match(ret, /renderGcrSurvey/, 'paypal-return.js phải gọi renderGcrSurvey sau khi trả tiền');
  assert.match(ret, /customerEmail/, 'payload lấy email người mua từ đơn');
  assert.match(ret, /\/api\/checkout\/options/, 'nước giao lấy từ resolver địa lý của checkout, không đoán');

  const html = await read('public/paypal-return.html');
  assert.ok(html.indexOf('{{gcrOptInScript}}') > -1
    && html.indexOf('{{gcrOptInScript}}') < html.indexOf('/paypal-return.js'),
  'token loader nằm trước paypal-return.js để hàm luôn sẵn sàng khi đơn đã trả');

  const privacy = await read('public/privacy.html');
  assert.ok(privacy.includes('legal.privacy.v8'), 'privacy phải công khai việc gửi dữ liệu đơn cho Google');
  const i18n = await read('public/i18n.js');
  assert.ok((i18n.match(/'legal\.privacy\.v8'/g) || []).length >= 2, 'khóa v8 tồn tại ở cả vi và en');
});
