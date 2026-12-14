import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';

const { env } = await import('../src/config.js');
const { monetagMeta, monetagIppMeta, monetagVignetteMeta, renderProductPage } = await import('../src/pages.js');

const freeProduct = {
  id: 'spark-free',
  slug: 'spark-capacity-tester-pro',
  name: 'Spark Capacity Tester',
  shortDescription: 'Kiểm tra dung lượng thật',
  description: 'Kiểm tra dung lượng thật của USB.',
  category: 'Tiện ích',
  platform: 'Windows',
  version: '1.5.0',
  price: 0,
  free: true,
  currency: 'VND',
  fileKey: 'products/spark.zip',
  status: 'active',
};
const paidProduct = { ...freeProduct, id: 'pc-cleanup', slug: 'pc-cleanup', price: 99000, free: false };

test('Monetag chỉ phát sinh script khi có zone id số', () => {
  const original = env.site.monetagZoneId;
  try {
    env.site.monetagZoneId = '';
    assert.equal(monetagMeta(), '', 'env trống: không có script/bất kỳ host bên thứ ba');
    env.site.monetagZoneId = 'not-a-number';
    assert.equal(monetagMeta(), '', 'zone id sai định dạng vẫn không phát script');
    env.site.monetagZoneId = '323952';
    const html = monetagMeta();
    assert.ok(html.includes('https://quge5.com/88/tag.min.js'), 'script Multitag từ host dashboard phát');
    assert.ok(html.includes('data-zone="323952"'), 'Multitag zone id lấy từ env');
    assert.ok(html.includes('data-cfasync="false"') && html.includes('async'), 'giữ nguyên thuộc tính trong đoạn code dashboard');
  } finally {
    env.site.monetagZoneId = original;
  }
});

test('IPP: chỉ phát loader ngoài khi zone id số, không bao giờ inline (CSP chặn inline)', () => {
  const original = env.site.monetagIppZoneId;
  try {
    env.site.monetagIppZoneId = '';
    assert.equal(monetagIppMeta(), '', 'env trống: không có script');
    env.site.monetagIppZoneId = 'không-phải-số';
    assert.equal(monetagIppMeta(), '', 'zone sai định dạng: không phát');
    env.site.monetagIppZoneId = '12488493';
    const html = monetagIppMeta();
    assert.match(html, /src="\/monetag-ipp\.js[^"]*"/, 'loader ngoài, có version asset');
    assert.ok(html.includes('data-zone="12488493"'), 'zone id lấy từ env');
    assert.ok(!html.includes('document.createElement') && !html.includes('nap5k.com'),
      'không inline script và không nhúng host vào HTML: mọi thứ nằm trong loader ngoài');
  } finally {
    env.site.monetagIppZoneId = original;
  }
});

test('Vignette: chỉ phát loader ngoài khi zone id số, không inline', () => {
  const original = env.site.monetagVignetteZoneId;
  try {
    env.site.monetagVignetteZoneId = '';
    assert.equal(monetagVignetteMeta(), '', 'env trống: không có script');
    env.site.monetagVignetteZoneId = '12488500';
    const html = monetagVignetteMeta();
    assert.match(html, /src="\/monetag-vignette\.js[^"]*"/, 'loader ngoài, có version asset');
    assert.ok(html.includes('data-zone="12488500"'), 'zone id lấy từ env');
    assert.ok(!html.includes('document.createElement') && !html.includes('n6wxm.com'),
      'không inline script và không nhúng host vào HTML');
  } finally {
    env.site.monetagVignetteZoneId = original;
  }
});

test('trang sản phẩm free có Monetag, trang trả phí thì KHÔNG (giữ nguyên ADR-0004/0005)', () => {
  const original = env.site.monetagZoneId;
  const originalIpp = env.site.monetagIppZoneId;
  const originalVignette = env.site.monetagVignetteZoneId;
  try {
    env.site.monetagZoneId = '323952';
    env.site.monetagIppZoneId = '12488493';
    env.site.monetagVignetteZoneId = '12488500';
    const free = renderProductPage(freeProduct, 'vi', [], []);
    assert.ok(free.includes('data-zone="323952"'), 'trang free tải script Multitag');
    assert.ok(free.includes('/monetag-ipp.js') && free.includes('data-zone="12488493"'), 'trang free tải loader IPP');
    assert.ok(free.includes('/monetag-vignette.js') && free.includes('data-zone="12488500"'), 'trang free tải loader vignette');
    const paid = renderProductPage(paidProduct, 'vi', [], []);
    assert.ok(!paid.includes('quge5.com') && !paid.includes('monetag-ipp.js') && !paid.includes('monetag-vignette.js'), 'trang trả phí không tải script Monetag nào');
    assert.ok(!paid.includes('data-zone='), 'trang trả phí không có bất kỳ ad zone nào');
  } finally {
    env.site.monetagZoneId = original;
    env.site.monetagIppZoneId = originalIpp;
    env.site.monetagVignetteZoneId = originalVignette;
  }
});
