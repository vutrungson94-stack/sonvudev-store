// The free origin balancer has no local runtime, so its decisions are pure
// functions tested here. These are the negative controls: a selection that
// always returns the first origin, or one that never drops a cooling-down host,
// re-opens the exact incident that suspended the workspace — all traffic lands
// on one free host and burns its 5 GB.
import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import {
  parseOrigins,
  isDown, markDown, markUp,
  pickOrigin, orderOrigins,
  isCacheable, isSuspension, staleKey,
  clientAddress, apexRedirect, secureRedirect,
  localeOf, maintenanceUntil, retryAfterSeconds, formatReturnDate,
  maintenancePage, rateLimitPage, isRateLimited, browserNavigation,
  languagePathRedirect, isBotUserAgent, upstreamTimeoutMs,
} from '../cloudflare/origin-balancer/worker.js';
import worker from '../cloudflare/origin-balancer/worker.js';

const ORIGINS = ['https://alpha.example', 'https://beta.example', 'https://gamma.example'];

test('parseOrigins accepts urls, dedupes, trims slashes and rejects junk', () => {
  assert.deepEqual(
    parseOrigins(' https://a.example/ , https://b.example  https://a.example  not-a-url '),
    ['https://a.example', 'https://b.example'],
  );
  assert.deepEqual(parseOrigins(''), []);
  assert.deepEqual(parseOrigins(undefined), []);
});

test('visits spread across origins instead of piling on one', () => {
  const counts = new Map(ORIGINS.map((origin) => [origin, 0]));
  for (let visitor = 0; visitor < 3000; visitor += 1) {
    counts.set(pickOrigin(ORIGINS, `${visitor}.1.2.3|/`), counts.get(pickOrigin(ORIGINS, `${visitor}.1.2.3|/`)) + 1);
  }
  // A constant-first implementation would leave beta/gamma at zero.
  for (const [origin, count] of counts) {
    assert.ok(count > 300 && count < 1700, `${origin} got ${count} of 3000 visits — not balanced`);
  }
});

test('a cooling-down origin is skipped and tried last, restored after cooldown', () => {
  const now = 1_000_000;
  markDown(ORIGINS[0], 120_000, now);
  assert.equal(isDown(ORIGINS[0], now), true);
  assert.equal(isDown(ORIGINS[0], now + 120_001), false);
  assert.equal(pickOrigin(ORIGINS, 'fixed|/', now), ORIGINS[1], 'dead origin must not receive traffic');
  const order = orderOrigins(ORIGINS, 'fixed|/', now);
  assert.equal(order[0], ORIGINS[1]);
  assert.equal(order[order.length - 1], ORIGINS[0], 'dead origin tried last when nothing healthy');
  markUp(ORIGINS[0]);
  assert.equal(isDown(ORIGINS[0], now), false);
});

test('all-cooling rotation still probes an origin rather than returning nothing', () => {
  const now = 2_000_000;
  ORIGINS.forEach((origin) => markDown(origin, 120_000, now));
  assert.ok(ORIGINS.includes(pickOrigin(ORIGINS, 'x|/', now)));
  assert.equal(orderOrigins(ORIGINS, 'x|/', now).length, ORIGINS.length);
  ORIGINS.forEach(markUp);
});

test('cache policy: GET pages cached, catalogue API cached, other API/admin never', () => {
  assert.equal(isCacheable('GET', '/'), true);
  assert.equal(isCacheable('GET', '/product/pc-cleanup'), true);
  assert.equal(isCacheable('GET', '/api/products'), true, 'catalogue JSON is the one cacheable API route (60s edge + stale fallback)');
  assert.equal(isCacheable('POST', '/api/products'), false);
  assert.equal(isCacheable('GET', '/api/orders'), false);
  assert.equal(isCacheable('GET', '/api/health'), false);
  assert.equal(isCacheable('GET', '/blog.json'), false, 'locale feed must not serve stale extension fields');
  assert.equal(isCacheable('GET', '/admin'), false);
  assert.equal(isCacheable('POST', '/'), false);
});

test('www redirects to the apex before the upstream host is rewritten', () => {
  const apex = process.env.APP_URL.replace(/\/$/, '');
  const host = new URL(apex).hostname;
  const www = `https://www.${host}`;
  assert.equal(apexRedirect(`${www}/product/pc-cleanup?buy=1`), `${apex}/product/pc-cleanup?buy=1`);
  assert.equal(apexRedirect(`${apex}/`), null);
  assert.equal(apexRedirect(`${www}:443/`), `${apex}/`);
  // Cloudflare may rewrite the URL to the apex before the Worker runs; the
  // original Host header is then the only signal that the buyer typed www.
  assert.equal(apexRedirect(`${apex}/`, `www.${host}`), `${apex}/`);
  assert.equal(apexRedirect(`${apex}/`, 'www.evil.example'), null, 'a spoofed Host must not redirect');
  assert.equal(apexRedirect(`${apex}/`, host), null);
});

test('http is upgraded to https in one permanent redirect', () => {
  const apex = process.env.APP_URL.replace(/\/$/, '');
  const host = new URL(apex).hostname;
  assert.equal(secureRedirect(`http://${host}/free?x=1`), `https://${host}/free?x=1`);
  assert.equal(secureRedirect(`http://www.${host}/`), `https://www.${host}/`);
  assert.equal(secureRedirect(`${apex}/`), null, 'https must pass through untouched');
  // The two redirects compose: http+www lands on the https apex in one hop.
  assert.equal(apexRedirect(secureRedirect(`http://www.${host}/a?b=1`), `www.${host}`), `${apex}/a?b=1`);
});

test('the routing identity uses the edge header, never a forged forwarded chain', () => {
  const incoming = new Headers({
    'cf-connecting-ip': '203.0.113.9',
    'x-forwarded-for': '10.0.0.1, 10.0.0.2',
    'cf-ray': 'a5ccfabdcdc95ddc-HKG',
  });
  assert.equal(clientAddress(incoming), '203.0.113.9');
});

test('client address falls back honestly when the edge sent none', () => {
  assert.equal(clientAddress(new Headers()), 'anon');
  assert.equal(clientAddress(new Headers({ 'x-forwarded-for': '198.51.100.7, 10.0.0.1' })), '198.51.100.7');
});

test('origin timeout applies to reads only, never to mutations', () => {
  assert.equal(upstreamTimeoutMs('GET'), 5000, 'a hung origin must not stall a read past 5s');
  assert.equal(upstreamTimeoutMs('HEAD'), 5000);
  assert.equal(upstreamTimeoutMs('POST'), 0, 'checkout/webhook POSTs are never timed out into a blind retry');
  assert.equal(upstreamTimeoutMs('PUT'), 0);
  assert.equal(upstreamTimeoutMs('DELETE'), 0);
});

test('suspension detection covers 5xx and the provider page, not a normal 404', () => {
  assert.equal(isSuspension(503, ''), true);
  assert.equal(isSuspension(200, 'This service has been suspended by its owner'), true);
  assert.equal(isSuspension(200, 'Our service is spinning up'), true, 'Render spin-up page must fail over, not render');
  assert.equal(isSuspension(200, 'This service is waking up. Please wait a moment'), true);
  assert.equal(isSuspension(404, 'page not found'), false);
  assert.equal(isSuspension(200, 'Welcome'), false);
});

test('stale key is distinct from the live key and stable', () => {
  const url = `${process.env.APP_URL}/?buy=abc`;
  const key = staleKey(url);
  assert.notEqual(key, url);
  assert.equal(key, staleKey(url));
  assert.equal(new URL(key).searchParams.get('buy'), 'abc', 'original query preserved');
});

test('maintenance flag is parsed only when it is in the future', () => {
  const now = 1_800_000_000_000;
  assert.equal(maintenanceUntil({ MAINTENANCE_UNTIL: new Date(now + 60_000).toISOString() }, now), now + 60_000);
  assert.ok(maintenanceUntil({ MAINTENANCE_UNTIL: new Date(now - 60_000).toISOString() }, now) <= now, 'expired flag must not degrade the shop');
  assert.equal(maintenanceUntil({}, now), 0);
  assert.equal(maintenanceUntil({ MAINTENANCE_UNTIL: 'not-a-date' }, now), 0);
  assert.ok(retryAfterSeconds(now + 90_000, now) >= 90);
});

test('URL prefix picks the locale before Accept-Language', () => {
  const base = process.env.APP_URL.replace(/\/$/, '');
  const req = (path, language = 'en-US,en;q=0.9') => new Request(`${base}${path}`, { headers: { 'accept-language': language } });
  assert.equal(localeOf(req('/de/product/x')), 'de');
  assert.equal(localeOf(req('/', 'vi-VN,vi;q=0.9')), 'vi');
  assert.equal(localeOf(req('/')), 'en', 'Accept-Language is the fallback when the URL has no prefix');
  assert.equal(localeOf(req('/zh-CN/product/x')), 'zh-CN', 'shipped Chinese URL prefix maps to zh-CN');
  assert.equal(localeOf(req('/', 'zh-CN,zh;q=0.9')), 'zh-CN', 'Accept-Language zh-CN maps to zh-CN');
  assert.equal(localeOf(req('/', 'zh-TW,zh;q=0.9')), 'zh-CN', 'zh base alias maps to zh-CN');
});

test('maintenance page is localized, dated and non-cacheable', async () => {
  const until = Date.parse('2026-12-01T10:00:00+07:00');
  const body = maintenancePage({ locale: 'vi', until, reason: 'nâng cấp hạ tầng' });
  assert.match(body, /SonVuDev đang bảo trì/);
  assert.match(body, /nâng cấp hạ tầng/);
  assert.match(body, /noindex,follow/);
  assert.match(body, /<html lang="vi">/);
  assert.match(formatReturnDate('vi', until), /2026/);
  assert.match(rateLimitPage({ locale: 'en' }), /A little too fast/);
});

test('zh-CN maintenance and rate-limit pages use shipped Chinese locale strings', () => {
  const until = Date.parse('2026-12-01T10:00:00+07:00');
  const body = maintenancePage({ locale: 'zh-CN', until, reason: '基础设施升级' });
  assert.match(body, /<html lang="zh-CN">/);
  assert.match(body, /SonVuDev 正在维护/);
  assert.doesNotMatch(body, /SonVuDev đang bảo trì/, 'must not fall back to Vietnamese');
  assert.match(formatReturnDate('zh-CN', until), /2026/);
  assert.match(rateLimitPage({ locale: 'zh-CN' }), /请求稍快/);
});

test('only browser navigations get an HTML rate-limit page', () => {
  assert.equal(isRateLimited(429), true);
  assert.equal(isRateLimited(200), false);
  assert.equal(browserNavigation(new Headers({ accept: 'text/html', 'sec-fetch-mode': 'navigate' })), true);
  assert.equal(browserNavigation(new Headers({ accept: 'application/json' })), false);
});

// Device-language negotiation (owner request 2026-12-09): a human following a
// search-result link to /product/<slug> lands in their device language; a
// device language the shop does not ship lands in English. The negative
// controls matter as much as the redirects: a bot, a Vietnamese device, a
// header-less request and an already-prefixed URL must all stay put, or the
// Vietnamese page stops being the auditable x-default edition.
test('negotiation: device language picks the prefixed product URL, unsupported falls back to English', () => {
  const base = process.env.APP_URL.replace(/\/$/, '');
  const nav = (path, language, ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36') =>
    new Request(`${base}${path}`, {
      headers: {
        accept: 'text/html,application/xhtml+xml',
        'sec-fetch-mode': 'navigate',
        'user-agent': ua,
        ...(language === null ? {} : { 'accept-language': language }),
      },
    });
  assert.equal(languagePathRedirect(nav('/product/dotnet-sdk-portable-updater?srsltid=x', 'en-US,en;q=0.9')),
    '/en/product/dotnet-sdk-portable-updater?srsltid=x', 'en device -> /en/, query preserved');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', 'de-DE,de;q=0.9')), '/de/product/pc-cleanup');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', 'zh-TW,zh;q=0.9')), '/zh-CN/product/pc-cleanup', 'zh alias maps to zh-CN');
  assert.equal(languagePathRedirect(nav('/', 'fr-FR,fr;q=0.9')), '/fr/', 'homepage negotiates too');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', 'pt-BR,pt;q=0.9,en-US;q=0.8')),
    '/en/product/pc-cleanup', 'unshipped device language -> English, not the source page');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', 'ko-KR,ko;q=0.9')), '/en/product/pc-cleanup');
});

test('negotiation: Vietnamese device, missing header, bot and prefixed URL are never redirected', () => {
  const base = process.env.APP_URL.replace(/\/$/, '');
  const nav = (path, headers) => new Request(`${base}${path}`, {
    headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate', ...headers },
  });
  const human = { 'user-agent': 'Mozilla/5.0 Chrome/131.0', 'accept-language': 'vi-VN,vi;q=0.9' };
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', human)), null, 'vi device stays unprefixed');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', { 'user-agent': human['user-agent'] })), null,
    'no Accept-Language header -> serve Vietnamese, never guess English');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', { ...human, 'accept-language': '*' })), null,
    'bare * is no preference at all');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', {
    'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    'accept-language': 'en-US',
  })), null, 'a crawler keeps the indexed Vietnamese page');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', {
    'user-agent': 'Mozilla/5.0 Chrome-Lighthouse',
    'accept-language': 'en-US',
  })), null, 'Lighthouse keeps the auditable page');
  assert.equal(languagePathRedirect(nav('/en/product/pc-cleanup', { ...human, 'accept-language': 'de-DE' })), null,
    'a prefixed URL answers for itself');
  assert.equal(languagePathRedirect(nav('/blog/con-lan-chuot-vba', { ...human, 'accept-language': 'en-US' })), null,
    'blog keeps its stored-choice rule — negotiation scope is / and /product/*');
  assert.equal(languagePathRedirect(new Request(`${base}/product/pc-cleanup`, {
    headers: { accept: 'application/json', 'accept-language': 'en-US', 'user-agent': human['user-agent'] },
  })), null, 'non-navigations are never redirected');
  assert.ok(isBotUserAgent('Mozilla/5.0 (compatible; bingbot/2.0)'));
  assert.ok(!isBotUserAgent(human['user-agent']));
});

test('negotiation: cookie lựa chọn của người đọc thắng ngôn ngữ thiết bị', () => {
  const base = process.env.APP_URL.replace(/\/$/, '');
  const nav = (path, headers) => new Request(`${base}${path}`, {
    headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate', 'user-agent': 'Mozilla/5.0 Chrome/131.0', ...headers },
  });
  assert.equal(languagePathRedirect(nav('/', { 'accept-language': 'en-US', cookie: 'svd_lang=vi' })), null,
    'đã chọn vi thì edge không đẩy về /en/');
  assert.equal(languagePathRedirect(nav('/product/pc-cleanup', { 'accept-language': 'en-US', cookie: 'a=1; svd_lang=de' })),
    '/de/product/pc-cleanup', 'đã chọn de thì đi đúng prefix de');
  assert.equal(languagePathRedirect(nav('/en/product/pc-cleanup', { 'accept-language': 'de-DE', cookie: 'svd_lang=de' })), null,
    'URL có prefix vẫn thắng cookie');
  assert.equal(languagePathRedirect(nav('/', { 'accept-language': 'en-US', cookie: 'svd_lang=xx-YY' })), '/en/',
    'cookie lạ bị bỏ qua, quay lại luật Accept-Language');
});

test('negotiation short-circuits the Worker with a non-cacheable 302 before any origin fetch', async () => {
  const base = process.env.APP_URL.replace(/\/$/, '');
  const request = new Request(`${base}/product/dotnet-sdk-portable-updater`, {
    headers: {
      accept: 'text/html',
      'sec-fetch-mode': 'navigate',
      'user-agent': 'Mozilla/5.0 Chrome/131.0',
      'accept-language': 'en-US,en;q=0.9',
    },
  });
  const response = await worker.fetch(request, { ORIGINS: 'https://unused.example' }, { waitUntil() {} });
  assert.equal(response.status, 302, 'temporary: a permanent redirect would pin the device language forever');
  assert.equal(response.headers.get('location'), '/en/product/dotnet-sdk-portable-updater');
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('vary'), 'Accept-Language');
  assert.equal(response.headers.get('x-svd-origin'), 'language-negotiation');
});

test('an active maintenance flag short-circuits the Worker before any origin fetch', async () => {
  const until = Date.now() + 600_000;
  const request = new Request(`${process.env.APP_URL.replace(/\/$/, '')}/en/`, { headers: { accept: 'text/html', 'sec-fetch-mode': 'navigate' } });
  const response = await worker.fetch(request, {
    ORIGINS: 'https://unused.example',
    MAINTENANCE_UNTIL: new Date(until).toISOString(),
    MAINTENANCE_REASON: 'bảo trì định kỳ',
  }, { waitUntil() {} });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-svd-origin'), 'maintenance');
  assert.ok(Number(response.headers.get('retry-after')) > 0);
  assert.match(await response.text(), /SonVuDev is under maintenance/);
});
