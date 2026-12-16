// Monetag Multitag fetches its configuration from rotating hosts before it can
// inject any ad. The 14/12 regression was silent: the tag sat in the HTML, the
// loader returned 200, but headless Edge logged `connect-src ... 6opo.com ...
// blocked`, so nothing ever rendered. These tests pin the fix at the HTTP
// boundary: only a response carrying the tag may receive the widened policy.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';

const { env } = await import('../src/config.js');
const { monetagMeta } = await import('../src/pages.js');
const { createApp } = await import('../src/app.js');
const server = (await createApp()).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const original = env.site.monetagZoneId;

const get = async (url) => {
  const response = await fetch(`${base}${url}`);
  return { status: response.status, csp: response.headers.get('content-security-policy') || '', body: await response.text() };
};
const directive = (csp, name) => csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name} `)) || '';
const adDirectives = (csp) => ['script-src', 'connect-src', 'img-src', 'frame-src'].map((name) => directive(csp, name));
// A bare `https:` scheme token, not the `https://host` literals already present
// in the strict policy — matching those would make every assertion pass blindly.
const hasAllHttps = (value) => /(^|\s)https:(\s|$)/.test(value);

test.after(async () => {
  env.site.monetagZoneId = original;
  await new Promise((resolve) => server.close(resolve));
});

test('trang có thẻ Multitag: CSP mở https: để tag fetch cấu hình theo domain động', async () => {
  env.site.monetagZoneId = '323952';
  const marker = monetagMeta();
  assert.ok(marker.includes('quge5.com/88/tag.min.js'), 'marker phải là đúng thẻ dashboard phát');
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.ok(home.body.includes(marker), 'trang chủ phải mang thẻ Monetag');
  for (const value of adDirectives(home.csp)) {
    assert.ok(hasAllHttps(value), `directive phải cho phép host động của Multitag: ${value}`);
  }
});

test('trang sản phẩm trả phí giữ nguyên CSP strict dù env đã bật', async () => {
  env.site.monetagZoneId = '323952';
  const paid = await get('/product/pc-cleanup');
  assert.equal(paid.status, 200, 'phải là trang sản phẩm thật, không phải 404');
  assert.ok(paid.body.includes('PC Cleanup'), 'kiểm chứng đây là trang trả phí');
  assert.ok(!paid.body.includes('quge5.com'), 'trang trả phí không được có thẻ quảng cáo');
  for (const value of adDirectives(paid.csp)) {
    assert.ok(!hasAllHttps(value), `trang trả phí không được nới directive: ${value}`);
  }
});

test('IPP + Vignette: trang có loader nhận CSP mở, trang trả phí vẫn strict', async () => {
  const originalIpp = env.site.monetagIppZoneId;
  const originalVignette = env.site.monetagVignetteZoneId;
  const originalMt = env.site.monetagZoneId;
  try {
    env.site.monetagZoneId = '';
    env.site.monetagIppZoneId = '12488493';
    env.site.monetagVignetteZoneId = '12488500';
    const home = await get('/');
    assert.ok(!home.body.includes('/monetag-ipp.js') && !home.body.includes('/monetag-vignette.js'),
      'trang chủ không mang quảng cáo — chỉ trang/free, sản phẩm free và blog liên quan free');
    for (const value of adDirectives(home.csp)) {
      assert.ok(!hasAllHttps(value), 'trang chủ giữ CSP strict vì không có tag quảng cáo');
    }
    const freeFunnel = await get('/free?product=pc-cleanup-free');
    assert.ok(freeFunnel.body.includes('/monetag-ipp.js') && freeFunnel.body.includes('/monetag-vignette.js'),
      '/free (sản phẩm free) mang loader IPP/vignette');
    for (const value of adDirectives(freeFunnel.csp)) {
      assert.ok(hasAllHttps(value), `IPP/vignette cần https: để fetch cấu hình: ${value}`);
    }
    const paid = await get('/product/pc-cleanup');
    assert.ok(!paid.body.includes('/monetag-ipp.js') && !paid.body.includes('/monetag-vignette.js'), 'trang trả phí không có loader quảng cáo');
    for (const value of adDirectives(paid.csp)) {
      assert.ok(!hasAllHttps(value), `trang trả phí không được nới: ${value}`);
    }
  } finally {
    env.site.monetagIppZoneId = originalIpp;
    env.site.monetagVignetteZoneId = originalVignette;
    env.site.monetagZoneId = originalMt;
  }
});

test('env trống: kể cả trang chủ vẫn là CSP strict, không có thẻ', async () => {
  env.site.monetagZoneId = '';
  const home = await get('/');
  assert.ok(!home.body.includes('tag.min.js'), 'env trống thì không phát script');
  for (const value of adDirectives(home.csp)) {
    assert.ok(!hasAllHttps(value), `env trống thì không nới directive: ${value}`);
  }
});
