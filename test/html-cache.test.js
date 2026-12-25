// Edge failover + freshness: public HTML must revalidate in the browser so a
// deploy reaches every reader without a hard refresh (owner decision
// 2026-12-23, superseding the 2026-11-18 one-day browser TTL), while the EDGE
// keeps a short shared TTL with stale-while-revalidate/stale-if-error so
// Cloudflare can keep serving the storefront while the Render origin is
// suspended. Anything under /api/* stays no-store. ETag makes the browser
// revalidation a 304, not a page download.
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

process.env.NODE_ENV = 'test';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-cache-'));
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
process.env.APP_URL = 'http://127.0.0.1:4183';

const { createApp } = await import('../src/app.js');

let server;
let base;
test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { await closeTest(server, tempDir); });

test('public HTML revalidates in the browser, is edge-cached briefly and survives an origin error', async () => {
  for (const route of ['/', '/en/', '/404.html']) {
    const response = await fetch(`${base}${route}`);
    const cc = response.headers.get('cache-control') || '';
    assert.match(cc, /public/, `${route} must be a shared cache`);
    assert.match(cc, /max-age=0/, `${route} must revalidate in the browser so a deploy reaches readers at once`);
    assert.doesNotMatch(cc, /no-cache/, `${route} must let shared caches serve within s-maxage (Tiered Cache aggregation)`);
    assert.match(cc, /s-maxage=300/, `${route} keeps a short edge TTL`);
    assert.match(cc, /stale-while-revalidate/, `${route} must refresh in the background`);
    assert.match(cc, /stale-if-error=2592000/, `${route} must serve cached HTML when the origin is suspended`);
    // JSD is disabled at the zone, so the edge is allowed to Brotli-compress this
    // HTML. `no-transform` would block that (115 KB instead of ~27 KB); if JSD is
    // ever re-enabled, BP falls and the header has to come back.
    assert.doesNotMatch(cc, /no-transform/, `${route} must stay compressible at the edge`);
  }
});

test('API responses stay no-store while HTML is cached', async () => {
  const response = await fetch(`${base}/api/health`);
  const cc = response.headers.get('cache-control') || '';
  assert.match(cc, /no-store/, 'order/token/health data must never be shared-cached');
});

test('CSP nonce is still per response so caching HTML does not freeze one nonce globally', async () => {
  const first = (await fetch(`${base}/`)).headers.get('content-security-policy') || '';
  const second = (await fetch(`${base}/`)).headers.get('content-security-policy') || '';
  const nonce = (csp) => (csp.match(/'nonce-([^']+)'/) || [])[1];
  assert.ok(nonce(first), 'CSP must carry a nonce');
  assert.notEqual(nonce(first), nonce(second), 'each origin response must get a fresh nonce');
});

test('deferred loader forwards its build version to i18n.js and app.js', async () => {
  const loader = await fs.readFile(new URL('../public/hydrate-storefront.js', import.meta.url), 'utf8');
  assert.match(loader, /document\.currentScript/, 'loader must read its own script element to get its version');
  assert.match(loader, /\[\?&\]v=/, 'loader must read the ?v= the build put on its own URL');
  assert.match(loader, /s\.src = src \+ version/, 'both deferred scripts must receive that version');
  assert.match(loader, /load\('\/i18n\.js'\)\.then\(function \(\) \{ return load\('\/app\.js'\); \}\)/,
    'i18n.js must still load before app.js');
  // Product pages opt into intent loading: the 145 KB dictionary is fetched
  // only when a buy CTA is hovered/clicked (owner 23/12: load felt slow).
  assert.match(loader, /data-on-intent/, 'the loader supports an intent mode');
  const { renderProductPage } = await import('../src/pages.js');
  const product = renderProductPage({ id: 'p1', slug: 'p1', name: 'P1', shortDescription: 'x', description: 'x',
    category: 'Công cụ', platform: 'Windows', version: '1', price: 1000, currency: 'VND', fileKey: 'k', status: 'active' }, 'vi');
  assert.match(product, /hydrate-storefront\.js[^"]*"[^>]*data-on-intent/, 'the product page defers the heavy scripts to buy intent');
});

test('build hashes the hydration loader over itself and the two scripts it loads', async () => {
  const build = await fs.readFile(new URL('../scripts/build-web.mjs', import.meta.url), 'utf8');
  assert.match(build, /const loaderKey = '\/hydrate-storefront\.js';/,
    'build must name the hydration loader');
  assert.match(build, /const loaderParts = \[loaderKey, '\/i18n\.js', '\/app\.js', '\/checkout\.js', '\/blog-cards\.js', '\/search\.js'\]/,
    'loader version must cover the scripts it loads and the lazy chunks app.js loads');
  assert.match(build, /assetManifest\[loaderKey\] = createHash\('sha256'\)/,
    'loader manifest entry must become the combined hash');
});
