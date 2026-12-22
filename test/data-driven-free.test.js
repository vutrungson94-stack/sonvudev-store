import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

process.env.NODE_ENV = 'test';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-free-catalog-'));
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
// This file checks the permanent trial-once rule, not the 15-minute throttle:
// raise the per-email limit so the second request reaches that rule.
process.env.FREE_DOWNLOAD_EMAIL_LIMIT = '50';
process.env.FREE_DOWNLOAD_IP_LIMIT = '200';

const { createApp } = await import('../src/app.js');
const { createProduct, listProducts } = await import('../src/store.js');
const { renderFreeProductsFeed } = await import('../src/pages.js');

let server;
let base;
const post = (body) => fetch(`${base}/api/free-download`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await createProduct({
    slug: 'spark-capacity-tester-pro', name: 'Spark Capacity Tester', status: 'active',
    price: 0, free: true, currency: 'VND', fileKey: 'products/spark-capacity-tester-pro/1.5.0/test.zip',
  });
  // The admin only uploads this product and sets price 0 — no code or template edit.
  await createProduct({
    slug: 'second-free-tool', name: 'Second Free Tool', status: 'active',
    price: 0, currency: 'VND', fileKey: 'products/second-free-tool/1.0/tool.zip',
  });
  await createProduct({
    slug: 'paid-tool', name: 'Paid Tool', status: 'active',
    price: 99000, currency: 'VND', fileKey: 'products/paid-tool/1.0/tool.zip',
  });
  await createProduct({
    slug: 'gtest-trial', name: 'GTest - Dùng thử 30 ngày', status: 'active',
    price: 0, free: true, currency: 'VND', fileKey: 'products/gtest-trial/1.0/GTest.zip',
  });
});
test.after(async () => { await closeTest(server, tempDir); });

test('/free lists every free product from the catalogue, locale prefix preserved', async () => {
  const html = await (await fetch(`${base}/free`)).text();
  assert.ok(!html.includes('{{'), 'the products token must be filled');
  assert.ok(html.includes('Second Free Tool'), 'a newly uploaded free product appears without a template edit');
  assert.match(html, /href="[^"]*\/free\?product=second-free-tool"/);
  const de = await (await fetch(`${base}/de/free`)).text();
  assert.match(de, /href="[^"]*\/de\/free\?product=second-free-tool"/);
  assert.ok(!de.includes('{{'));
});

test('the chosen product gets its own file, and the lead records which one', async () => {
  const res = await post({ email: 'one@example.com', consent: true, slug: 'free', productSlug: 'second-free-tool', lang: 'vi' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.fileName, 'Second Free Tool');
  assert.match(data.url, /second-free-tool/i, 'must hand out the selected product, not the legacy USB one');
  const leads = await fs.readFile(path.join(tempDir, 'data', 'outbox', 'free-leads.jsonl'), 'utf8');
  assert.match(leads, /"productSlug":"second-free-tool"/);
});

test('a paid or invented product is refused — no free download by changing a slug', async () => {
  const paid = await post({ email: 'two@example.com', consent: true, slug: 'free', productSlug: 'paid-tool' });
  assert.equal(paid.status, 503);
  const missing = await post({ email: 'three@example.com', consent: true, slug: 'free', productSlug: 'does-not-exist' });
  assert.equal(missing.status, 503);
});

test('GET /api/products carries the short public cache header the edge relies on', async () => {
  const res = await fetch(`${base}/api/products`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'public, max-age=60, stale-while-revalidate=300',
    'catalogue JSON is the one cacheable API route (worker edge cache + stale fallback)');
  await res.json();
});

test('the legacy no-product request still serves the original tool', async () => {
  const res = await post({ email: 'four@example.com', consent: true, slug: 'free', lang: 'vi' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).fileName, 'Spark Capacity Tester');
});

test('the free feed points each item at its own /free?product= link', async () => {
  const feed = renderFreeProductsFeed(await listProducts());
  assert.match(feed, /\/free\?product=spark-capacity-tester-pro/);
  assert.match(feed, /\/free\?product=second-free-tool/);
  assert.doesNotMatch(feed, /\/free\?product=paid-tool/);
});

test('a trial is handed out once per email; other free tools stay re-downloadable', async () => {
  const trial = { email: 'trial@example.com', consent: true, slug: 'free', productSlug: 'gtest-trial', lang: 'vi' };
  const first = await post(trial);
  assert.equal(first.status, 200, 'lần tải trial đầu tiên phải được cấp');
  const second = await post(trial);
  assert.equal(second.status, 403, 'đã nhận trial rồi thì không cấp lại - phải mua license');
  assert.match((await second.json()).error, /dùng thử/);

  // Một email khác vẫn nhận được trial.
  const other = await post({ ...trial, email: 'khac@example.com' });
  assert.equal(other.status, 200);

  // Sản phẩm miễn phí không phải trial vẫn tải lại được nhiều lần.
  const magnet = { email: 'trial@example.com', consent: true, slug: 'free', productSlug: 'spark-capacity-tester-pro', lang: 'vi' };
  assert.equal((await post(magnet)).status, 200);
  assert.equal((await post(magnet)).status, 200);
});
