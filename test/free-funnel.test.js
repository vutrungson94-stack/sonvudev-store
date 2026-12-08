import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// The shop's environment must be set before src/ is imported: config.js reads
// process.env once, and a real .env must never turn this into a live download.
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

process.env.NODE_ENV = 'test';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-free-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';
process.env.ADMIN_API_TOKEN = 'test-admin-token';

const { createApp } = await import('../src/app.js');
const { createProduct, listOrders } = await import('../src/store.js');
const { validFreeRequest } = await import('../src/freebies.mjs');
let server;
let base;

test.before(async () => {
  // createApp() calls ensureSeed(), which creates DATA_DIR/data before any
  // product write. Creating the product first writes into a missing directory.
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await createProduct({
    slug: 'spark-capacity-tester-pro',
    name: 'Spark Capacity Tester',
    status: 'active',
    // The free funnel now verifies the product really is free before serving a
    // download. The old 99000 fixture only passed because the endpoint ignored
    // the catalogue; a "free download" test must use a free product.
    price: 0,
    free: true,
    currency: 'VND',
    fileKey: 'products/spark-capacity-tester-pro/1.5.0/test.zip',
  });
});
test.after(async () => { await closeTest(server, tempDir); });

const post = (body) => fetch(`${base}/api/free-download`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

test('validation requires a real email and explicit consent', () => {
  assert.equal(validFreeRequest({ email: 'a@b.co', consent: true, slug: 'free' }).email, 'a@b.co');
  assert.equal(validFreeRequest({ email: 'not-an-email', consent: true, slug: 'free' }), null);
  assert.equal(validFreeRequest({ email: 'a@b.co', consent: 'on', slug: 'free' }), null);
  assert.equal(validFreeRequest({ email: 'a@b.co', consent: true, slug: 'other' }), null);
});

test('the free landing and its localized route render', async () => {
  const vi = await fetch(`${base}/free`);
  assert.equal(vi.status, 200);
  const html = await vi.text();
  assert.match(html, /id="free-form"/);
  assert.match(html, /href="https:\/\/shop\.example\/blog\/kiem-tra-dung-luong-usb"/, '/free phải dẫn tới bài hướng dẫn USB');
  assert.ok(!html.includes('{{'), 'tokens must be filled by the renderer');
  const en = await fetch(`${base}/en/free`);
  assert.equal(en.status, 200);
  const enHtml = await en.text();
  assert.match(enHtml, /id="free-form"/);
  assert.match(enHtml, /href="https:\/\/shop\.example\/en\/blog\/kiem-tra-dung-luong-usb"/, 'route /en/free phải giữ prefix');
  assert.ok(!enHtml.includes('{{'), 'tokens must be filled on localized routes too');
});

test('the free form has its own stacked layout in styles.css', async () => {
  // Regression: #free-form once had no CSS at all, so label + narrow input +
  // checkbox + long consent + submit button all squeezed onto one line and
  // the button was pushed off the edge (owner screenshot 2026-12-08).
  const css = await fs.readFile(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.match(css, /#free-form\{display:grid/, 'form phải xếp dọc theo hàng, không chen một hàng');
  assert.match(css, /#free-form>label\[for="free-email"\]/, 'nhãn email phải là khối riêng phía trên ô nhập');
  assert.match(css, /\.free-consent\{display:flex/, 'dòng đồng ý phải căn checkbox với chữ nhiều dòng');
  assert.match(css, /#free-form \.button-primary\{justify-self:start\}/, 'nút gửi phải canh trái dưới các hàng trên');
  // The /free catalogue cards sit closer to their border than product-page
  // feature lists (owner screenshot 2026-12-08: first line indented too much).
  assert.match(css, /\.free-products \.feature-grid li\{padding:12px 14px\}/, 'thẻ /free phải thụt ít hơn .feature-grid gốc');
  assert.match(css, /\.free-products \.feature-grid li::before\{margin-right:6px\}/, 'dấu ✓ ở thẻ /free phải sát tên hơn');
  // Owner's final guide-line image (2026-12-08): 10px per level — h1 0,
  // h2 10, ordinary content (lead/form/closing) 20, sub-content (hero
  // bullets and the catalogue cards) 30. The earlier pass wrongly left the
  // lead and bullets at the h2 column (10px). Legal pages keep their ladder.
  assert.match(css, /\.free-page h1 ~ \*\{padding-left:20px\}/, 'đoạn dẫn phải thụt bậc content 20px, không cùng cột h2');
  assert.match(css, /\.free-page h1 ~ ul\{padding-left:30px\}/, 'bullet phải thụt bậc sub-content 30px theo ảnh hướng dẫn');
  assert.match(css, /\.free-page \.free-products h2\{padding-left:10px\}/, 'h2 phải thụt 10px so với h1');
  assert.match(css, /\.free-page \.free-products \.feature-grid\{padding-left:30px\}/, 'khung thẻ phải thụt bậc sub-content 30px');
  assert.match(css, /\.free-page #free-form\{padding-left:20px\}/, 'form phải thụt bậc content 20px');
  assert.match(css, /\.free-page #free-form ~ p\{padding-left:20px\}/, 'các đoạn cuối /free phải cùng cột 20px với form');
  assert.match(css, /\.free-page p, \.free-page li\{text-align:left\}/, 'văn bản /free căn trái trang giới thiệu, không căn đều như văn bản pháp lý');
});

test('the USB guide carries a crawlable free CTA, not a buy link', async () => {
  const res = await fetch(`${base}/blog/kiem-tra-dung-luong-usb`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /href="\/free\?product=spark-capacity-tester-pro"/, 'CTA miễn phí mang slug Spark để /free hiện đúng hero');
});

test('invalid requests never create an order', async () => {
  const badEmail = await post({ email: 'bad', consent: true, slug: 'free' });
  assert.equal(badEmail.status, 400);
  const noConsent = await post({ email: 'buyer@example.com', consent: false, slug: 'free' });
  assert.equal(noConsent.status, 400);
  assert.equal((await listOrders()).length, 0);
});

test('a valid request returns a presigned URL and records the lead honestly', async () => {
  const res = await post({ email: 'BUYER@Example.com', consent: true, slug: 'free', lang: 'vi' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.match(data.url, /^https:\/\/test-private-bucket\.test-account\.r2\.cloudflarestorage\.com\//);
  assert.equal(data.leadVia, 'outbox', 'without Supabase the lead must be recorded in the outbox, not invented');
  assert.equal((await listOrders()).length, 0, 'a free download is not an order');
  const leads = await fs.readFile(path.join(tempDir, 'data', 'outbox', 'free-leads.jsonl'), 'utf8');
  assert.match(leads, /"email":"buyer@example\.com"/, 'email is normalized before storage');
  assert.match(leads, /"consent":true/);
});
