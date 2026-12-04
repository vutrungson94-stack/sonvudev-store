// The shop's test environment, applied before anything imports src/ - config.js
// reads the environment once at load, so this has to come first.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFile(path.join(root, relative), 'utf8');

// No third-party analytics by DEFAULT.
//
// Cloudflare Web Analytics was 10 KB of third-party JavaScript with legacy
// polyfills, cached for a day. GA4's gtag.js is blocked by every tracker blocker
// (ERR_BLOCKED_BY_CLIENT). Own measurement is the reliable floor: the RUM
// beacon in public/quality.js posts Core Web Vitals + errors to same-origin
// /api/quality via navigator.sendBeacon, plus OTEL.
//
// GA4 is OPT-IN, not a default: with GA4_MEASUREMENT_ID unset nothing
// third-party loads and CSP stays strict. (User explicitly asked to wire GA4;
// this no longer asserts the source contains no GA4 string - it asserts it is
// conditional and inactive by default.)
test('không có analytics bên thứ ba khi GA4_MEASUREMENT_ID chưa đặt', async () => {
  const { analyticsMeta } = await import('../src/pages.js');
  assert.equal(analyticsMeta(), '', 'GA4 off -> không chèn tag nào');
  const app = await read(path.join('src', 'app.js'));
  // No unconditional third-party analytics host.
  assert.ok(!/static\.cloudflareinsights\.com/.test(app), 'không mở CSP cho Cloudflare insights');
  assert.ok(!/cloudflareinsights\.com/.test(await read(path.join('src', 'pages.js'))), 'không nạp Cloudflare beacon');
  // Google hosts are opened only inside the conditional GA4 block.
  assert.match(app, /if \(String\(env\.site\.ga4MeasurementId \|\| ""\)\.trim\(\)\)[\s\S]*?googletagmanager/, 'CSP chỉ mở Google khi có GA4 id');
});

test('GA4 opt-in: gtag + đúng 1 page_view + conversions, không PII', async () => {
  const pages = await read(path.join('src', 'pages.js'));
  // Conditional render guard.
  assert.match(pages, /if \(!id\) return "";/, 'không id -> không render');
  // gtag snippet + no double page_view.
  assert.match(pages, /googletagmanager\.com\/gtag\/js\?id=/, 'gtag official snippet');
  assert.match(pages, /send_page_view:false/, 'không dùng auto page_view -> không đúp');
  assert.match(pages, /__svdGA4PV/, 'guard đúng 1 page_view');
  // GA4 events external (CSP-safe), no inline analytics script beyond gtag config.
  assert.match(pages, /ga4-events\.js/, 'conversions qua file external');
  const events = await read(path.join('public', 'ga4-events.js'));
  for (const ev of ['view_item', 'select_item', 'begin_checkout', 'add_to_cart', 'affiliate_click', 'generate_lead', 'free_download', 'purchase']) {
    assert.ok(events.includes(ev), `event ${ev}`);
  }
  assert.ok(!/email|phone|address|password/i.test(events.replace(/PII not sent/g, '')), 'không gửi PII');
});

// The RUM beacon is the site's own measurement, and it must stay on the page.
test('RUM của chính site vẫn được nạp trên mọi trang', async () => {
  const index = await read(path.join('public', 'index.html'));
  assert.ok(index.includes('/quality.js'), 'trang chủ phải nạp public/quality.js');
  const quality = await read(path.join('public', 'quality.js'));
  assert.ok(quality.includes('/api/quality'), 'RUM phải gửi về /api/quality (cùng origin)');
  assert.ok(quality.includes('sendBeacon'), 'RUM phải dùng navigator.sendBeacon để an toàn khi trang kết thúc');
});
