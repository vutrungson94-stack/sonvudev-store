import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';
import TEST_ENV from './helpers/env.mjs';

// The server has to answer with pages whose own words belong to the language in
// the URL. Before these routes existed, /en/ 404'd, /de/ served a Vietnamese
// page, and the legal pages existed in no language but Vietnamese - the build
// passed and every gate was green while the shop was monolingual at the edges.

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-static-i18n-'));
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';
// Fly builds carry the release sha as a build arg because the image has no .git.
// Set it before app.js is imported: DEPLOYED_COMMIT is read once at load.
process.env.GIT_COMMIT = '0123456789abcdef0123456789abcdef01234567';

const { createApp } = await import('../src/app.js');
const APP = TEST_ENV.APP_URL.replace(/\/$/, '');
let server;
let base;
test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  await closeTest(server, tempDir);
});

const get = async (pathname, headers = {}) => {
  const res = await fetch(base + pathname, { headers, redirect: 'manual' });
  return { status: res.status, body: await res.text(), location: res.headers.get('location') };
};
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('every locale answers its own homepage with its own words', async () => {
  const cases = [
    ['/', 'vi', 'kiểm tra dung'],
    ['/en/', 'en', 'real USB capacity'],
    ['/de/', 'de', 'echte USB-Kapazität'],
    ['/es/', 'es', 'capacidad real'],
    ['/fr/', 'fr', 'vraie capacité'],
    ['/ja/', 'ja', 'USB容量'],
    ['/zh-CN/', 'zh-CN', '真实容量'],
  ];
  for (const [pathname, lang, needle] of cases) {
    const { status, body } = await get(pathname);
    assert.equal(status, 200, `GET ${pathname} must answer 200`);
    assert.match(body, new RegExp(`<html lang="${escapeRe(lang)}">`), `GET ${pathname} must carry its own html lang`);
    // The templates once used href="styles.css", which a prefixed URL resolves
    // to /de/styles.css and /en/styles.css - both 404. Absolute is the only
    // shape that survives a language prefix.
    // The stylesheet travels inside the page (src/lib/inline-styles.mjs), so
    // there is no stylesheet link to check — what has to be true is that the
    // page carries the styles, and that nothing asset-shaped is relative: a
    // prefixed page would resolve a relative URL to /de/<asset> and 404.
    assert.ok(body.includes('<style id="site-styles">') || body.includes('<link rel="stylesheet" href="/styles.min.css"'),
      `GET ${pathname} must carry the stylesheet (inline or as an absolute link)`);
    assert.ok(!/href="(?!\/|#|https?:)[^"]+\.(css|js)"/.test(body),
      `GET ${pathname} must not use a relative asset URL`);
    assert.ok(body.includes(needle), `GET ${pathname} must carry its own head copy (looking for "${needle}")`);
    assert.match(body, new RegExp(`<link rel="canonical" href="${escapeRe(APP)}/?(${escapeRe(lang)}/?)?"`),
      `GET ${pathname} canonical must name its own URL`);
    assert.ok(body.includes('hreflang="vi"'), `GET ${pathname} must declare the full hreflang set (vi)`);
    assert.ok(body.includes('hreflang="zh-CN"'), `GET ${pathname} must declare the full hreflang set (zh-CN)`);
    assert.match(body, /hreflang="x-default"/, `GET ${pathname} must declare x-default`);
  }
});

test('/en/ exists - the redirect target cannot be a dead end', async () => {
  const { status, body } = await get('/en');
  assert.equal(status, 200, '/en must answer (or /en/ must at least exist)');
  // and its sibling form answers too
  const { status: slash } = await get('/en/');
  assert.equal(slash, 200);
  assert.match(body, /<html lang="en">/);
  assert.ok(!body.includes('Kiểm tra dung'), '/en/ must not ship the Vietnamese title');
});

test('the legal pages exist in every locale, server-rendered in that language', async () => {
  const cases = [
    ['/en/terms', 'en', 'Terms of use'],
    ['/de/terms', 'de', 'Sie lesen die Bedingungen'],
    ['/fr/terms', 'fr', 'Vous lisez les conditions'],
    ['/ja/terms', 'ja', 'これは'],
    ['/zh-CN/terms', 'zh-CN', '您正在阅读'],
    ['/es/terms', 'es', 'Está leyendo los términos'],
    ['/en/privacy', 'en', 'We respect your data'],
    ['/fr/privacy', 'fr', 'Nous respectons vos données'],
    ['/de/privacy', 'de', 'Wir respektieren Ihre Daten'],
    ['/en/refund', 'en', 'Refund'],
    ['/fr/refund', 'fr', 'remboursement'],
    ['/de/refund', 'de', 'Rückerstattung'],
    ['/en/about', 'en', 'About SonVuDev'],
    ['/ja/about', 'ja', 'このソフトを作ったか'],
  ];
  for (const [pathname, lang, needle] of cases) {
    const { status, body } = await get(pathname);
    assert.equal(status, 200, `GET ${pathname} must answer 200`);
    assert.match(body, new RegExp(`<html lang="${escapeRe(lang)}">`), `GET ${pathname} html lang`);
    assert.ok(body.includes(needle), `GET ${pathname} must carry the ${lang} copy (looking for "${needle}")`);
    assert.match(body, new RegExp(`rel="canonical" href="${escapeRe(APP + '/' + lang + '/' + pathname.split('/').pop())}"`),
      `GET ${pathname} canonical`);
  }
});

test('chrome links on a localized legal page stay in the language', async () => {
  const { body } = await get('/de/terms');
  // Footer links point at the localized legal routes, not the Vietnamese ones,
  // and they are labelled in German.
  assert.match(body, /href="\/de\/privacy"/, 'footer must link to /de/privacy');
  assert.match(body, /href="\/de\/refund"/, 'footer must link to /de/refund');
  assert.match(body, /href="\/de\/about"/, 'footer must link to /de/about');
  // The current page's own link is excluded from its footer (a footer linking
  // back at the page the reader is on is a wasted click).
  assert.ok(!/class="footer-links"[^>]*>[\s\S]*?href="\/de\/terms"/.test(body), 'the footer must not link back to itself');
  // The Vietnamese words must not survive anywhere on the German page.
  assert.ok(!body.includes('Điều khoản'), 'the German terms page must not ship Vietnamese chrome');
});

test('the about page contact block speaks the language of the URL', async () => {
  // This block used to be the one part of /en/about still in Vietnamese: its
  // heading and paragraph had no data-i18n keys, so the server-localized page
  // ended with Vietnamese prose above an English contact block.
  const about = [
    ['/about', 'vi', 'Thông tin liên hệ', 'Chúng tôi cung cấp sản phẩm phần mềm số'],
    ['/en/about', 'en', 'Contact information', 'We provide digital software products'],
    ['/de/about', 'de', 'Kontaktinformationen', 'Wir liefern digitale Softwareprodukte'],
    ['/es/about', 'es', 'Información de contacto', 'Ofrecemos productos de software digital'],
    ['/fr/about', 'fr', 'Informations de contact', 'Nous fournissons des logiciels numériques'],
    ['/ja/about', 'ja', '連絡先情報', 'デジタルソフトウェア製品を提供しています'],
    ['/zh-CN/about', 'zh-CN', '联系信息', '我们提供数字软件产品'],
  ];
  const vietnamese = 'Chúng tôi cung cấp sản phẩm phần mềm số';
  for (const [pathname, lang, heading, paragraph] of about) {
    const { status, body } = await get(pathname);
    assert.equal(status, 200, `GET ${pathname} must answer 200`);
    assert.ok(body.includes(heading), `GET ${pathname} must localize the contact heading`);
    assert.ok(body.includes(paragraph), `GET ${pathname} must localize the contact paragraph`);
    if (lang !== 'vi') {
      assert.ok(!body.includes(vietnamese), `GET ${pathname} must not ship the Vietnamese paragraph`);
    }
  }
});

test('localized lookup routes answer and are rendered in their own language', async () => {
  // Every localized footer links to /<lang>/lookup. Only the bare /lookup route
  // existed, so "Order lookup" on an English page landed on the 404 page.
  const cases = [
    ['/lookup', 'vi', 'Tra cứu đơn hàng'],
    ['/en/lookup', 'en', 'Order lookup'],
    ['/de/lookup', 'de', 'Suchen Sie nach Bestellungen'],
    ['/es/lookup', 'es', 'buscar pedidos'],
    ['/fr/lookup', 'fr', 'Rechercher des commandes'],
    ['/ja/lookup', 'ja', '注文照会'],
    ['/zh-CN/lookup', 'zh-CN', '订单查询'],
  ];
  for (const [pathname, lang, heading] of cases) {
    const { status, body } = await get(pathname);
    assert.equal(status, 200, `GET ${pathname} must answer 200, not the 404 page`);
    assert.match(body, new RegExp(`<html lang="${escapeRe(lang)}">`), `GET ${pathname} html lang`);
    assert.match(body, new RegExp(`<h1[^>]*>[\\s\\S]*?${escapeRe(heading)}`),
      `GET ${pathname} must carry the ${lang} heading in the server bytes`);
  }
  const en = (await get('/en/lookup')).body;
  assert.ok(!en.includes('>Tra cứu đơn hàng</h1>'), 'the English route must not ship the Vietnamese heading');
  assert.match(en, /<title[^>]*>Order lookup/, 'the title must be localized too');
});

test('the sitemap lists every locale homepage with hreflang, not the legal pages', async () => {
  const { status, body } = await get('/sitemap.xml');
  assert.equal(status, 200);
  for (const loc of ['/', '/en/', '/de/', '/es/', '/fr/', '/ja/', '/zh-CN/']) {
    assert.ok(body.includes(`<loc>${APP}${loc}</loc>`), `sitemap must list ${APP}${loc}`);
  }
  // Sitemap review 23/12: legal/about/contact are linked in the footer, not
  // submitted - the sitemap is not a mirror of every route.
  for (const loc of ['/terms', '/en/terms', '/privacy', '/ja/refund', '/zh-CN/about']) {
    assert.ok(!body.includes(`<loc>${APP}${loc}</loc>`), `sitemap must not list ${APP}${loc}`);
  }
  assert.ok(body.includes('hreflang="x-default"'), 'sitemap must carry x-default');
  assert.ok(!body.includes('<changefreq>') && !body.includes('<priority>'), 'Google ignores changefreq/priority');
});

test('legal pages carry the shared policy nav with the current page marked', async () => {
  for (const [path, route] of [['/terms', '/terms'], ['/privacy', '/privacy'], ['/refund', '/refund'], ['/about', '/about'], ['/contact', '/contact']]) {
    const { body } = await get(path);
    const nav = body.match(/<nav class="legal-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0] || '';
    assert.ok(nav, `${path} phải có legal-nav dùng chung`);
    assert.equal((nav.match(/<a href=/g) || []).length, 5, `${path}: đủ 5 link chính sách`);
    assert.ok(nav.includes(`aria-current="page"`), `${path}: trang hiện tại phải được đánh dấu`);
    assert.ok(!body.includes('{{legalNav}}'), `${path}: token phải được điền, không lộ ra HTML`);
  }
  const en = await get('/en/terms');
  assert.match(en.body, /<nav class="legal-nav"[^>]*>[\s\S]*?href="\/en\/privacy"/, 'bản tiếng Anh giữ prefix locale');
  assert.match(en.body, /Terms|Terms of Service/i, 'nhãn tiếng Anh');
});

test('/api/health reports the deployed commit', async () => {
  const { status, body } = await get('/api/health');
  assert.equal(status, 200);
  const json = JSON.parse(body);
  assert.equal(json.commit, process.env.GIT_COMMIT, 'the CI gate matches github.sha against this field');
});
