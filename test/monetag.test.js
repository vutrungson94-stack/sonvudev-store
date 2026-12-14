import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';

const { env } = await import('../src/config.js');
const { monetagMeta, renderProductPage } = await import('../src/pages.js');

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

test('trang sản phẩm free có Monetag, trang trả phí thì KHÔNG (giữ nguyên ADR-0004/0005)', () => {
  const original = env.site.monetagZoneId;
  try {
    env.site.monetagZoneId = '323952';
    const free = renderProductPage(freeProduct, 'vi', [], []);
    assert.ok(free.includes('data-zone="323952"'), 'trang free tải script');
    const paid = renderProductPage(paidProduct, 'vi', [], []);
    assert.ok(!paid.includes('quge5.com'), 'trang trả phí không tải script Monetag');
    assert.ok(!paid.includes('data-zone='), 'trang trả phí không có bất kỳ ad zone nào');
  } finally {
    env.site.monetagZoneId = original;
  }
});
