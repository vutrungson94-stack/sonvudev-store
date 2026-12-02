import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// The shop's environment must be set before src/ is imported.
import './helpers/env.mjs';
import { renderProductPage } from '../src/pages.js';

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

const promoOf = (html) => html.match(/<section class="detail-block promo-free"[\s\S]*?<\/section>/)?.[0];

test('trang sản phẩm free có khối quảng cáo first-party dẫn vào /free', () => {
  const html = renderProductPage(freeProduct, 'vi', [], []);
  const promo = promoOf(html);
  assert.ok(promo, 'sản phẩm 0đ phải có khối promo');
  assert.match(promo, /href="\/free" rel="nofollow"/, 'CTA promo đi thẳng vào funnel /free, có rel=nofollow');
  assert.doesNotMatch(promo, /data-i18n/, 'trang sản phẩm không được phụ thuộc i18n.js (test/seo.test.js)');
  assert.ok(promo.includes('Công cụ miễn phí'), 'bản vi phải render chữ Việt ngay trong HTML');
  assert.doesNotMatch(promo, /\/\?buy=/, 'sản phẩm free không được mở form thanh toán');
});

test('khối promo không chèn script hay tag quảng cáo bên thứ ba', () => {
  const promo = promoOf(renderProductPage(freeProduct, 'vi', [], []));
  assert.ok(promo);
  assert.doesNotMatch(promo, /<script/i, 'promo là HTML tĩnh, không có script');
  for (const host of ['googletagmanager', 'google-analytics', 'doubleclick', 'adsbygoogle', 'cloudflareinsights']) {
    assert.ok(!promo.toLowerCase().includes(host), `không được gắn ${host}`);
  }
});

test('trang sản phẩm trả phí có cross-promo tới công cụ free (nguồn traffic GMC)', () => {
  const html = renderProductPage(paidProduct, 'vi', [], []);
  const promo = promoOf(html);
  assert.ok(promo, 'SP trả phí phải cross-promo tới /free');
  assert.match(promo, /href="\/free" rel="nofollow"/);
  assert.doesNotMatch(promo, /\/\?buy=/, 'cross-promo không được mở form thanh toán của SP khác');
  assert.match(html, /class="button button-primary button-wide buy-btn"[^>]*href="[^"]*\/\?buy=pc-cleanup#products"/,
    'nút mua chính của SP trả phí vẫn dùng /?buy=<id>');
});

test('promo trên route ngôn ngữ khác dùng chữ của ngôn ngữ đó và link /<lang>/free', () => {
  const json = JSON.parse(readFileSync(new URL('../public/locales/de.json', import.meta.url), 'utf8'));
  const promo = promoOf(renderProductPage(freeProduct, 'de', [], []));
  assert.ok(promo);
  assert.ok(promo.includes(json['free.eyebrow']), 'phải render eyebrow tiếng Đức từ locale có sẵn');
  assert.match(promo, /href="\/de\/free"/, 'CTA phải giữ prefix ngôn ngữ của trang');
});
