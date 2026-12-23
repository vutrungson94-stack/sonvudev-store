import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { renderIndexGrid, renderProductPage, isFreeProduct, freeLabel } from '../src/pages.js';

const product = (price, extra = {}) => ({
  id: 'p-free', slug: 'p-free', name: 'Sản phẩm mồi', shortDescription: 'Mô tả',
  description: 'Mô tả dài', category: 'Tiện ích', platform: 'Windows', version: '1.0.0',
  price, currency: 'VND', fileKey: 'releases/p-free.zip', status: 'active', ...extra,
});

test('isFreeProduct detects 0, free flags and "free" string', () => {
  assert.equal(isFreeProduct(product(0)), true);
  assert.equal(isFreeProduct(product(1000)), false);
  assert.equal(isFreeProduct(product(500, { free: true })), true);
  assert.equal(isFreeProduct(product(500, { isFree: true })), true);
  assert.equal(isFreeProduct(product('free')), true);
  assert.equal(isFreeProduct(null), false);
});

test('homepage grid shows "Miễn phí"/"Free" instead of a price for free products', () => {
  const freeHtml = renderIndexGrid([product(0)], 'vi');
  assert.match(freeHtml, /<strong>Miễn phí<\/strong>/, 'grid free (vi) must show Miễn phí');
  assert.doesNotMatch(freeHtml, /0\s*₫|0đ/, 'grid free must not print 0₫');
  const enHtml = renderIndexGrid([product(0)], 'en');
  assert.match(enHtml, /<strong>Free<\/strong>/, 'grid free (en) must show Free');
  const paidHtml = renderIndexGrid([product(99000)], 'vi');
  assert.match(paidHtml, /99\.000\s*₫/, 'paid product keeps its price');
});

test('product page shows free label (vi + en) and keeps paid price', () => {
  const freeVi = renderProductPage(product(0), 'vi', [], []);
  assert.match(freeVi, /Miễn phí/, 'product page (vi) free label');
  const freeEn = renderProductPage(product(0), 'en', [], []);
  assert.match(freeEn, /Free/, 'product page (en) free label');
  const paidVi = renderProductPage(product(99000), 'vi', [], []);
  assert.match(paidVi, /99\.000\s*₫/, 'paid product page keeps price');
});

test('freeLabel helper matches locale', () => {
  assert.equal(freeLabel('vi'), 'Miễn phí');
  assert.equal(freeLabel('en'), 'Free');
  assert.equal(freeLabel('fr'), 'Free');
});

// Owner 23/12: the homepage is display-only - both free and paid cards open
// their product page; /free and checkout are reached from there.
test('home grid is display-only: free and paid cards both open the product page', () => {
  const freeGrid = renderIndexGrid([product(0, { id: 'free-1', slug: 'free-1' })], 'vi');
  assert.match(freeGrid, /class="round-arrow" href="[^"]*\/product\/free-1"/, 'free grid CTA -> product page');
  assert.doesNotMatch(freeGrid, /\/\?buy=free-1/, 'free grid CTA must not open checkout');
  assert.doesNotMatch(freeGrid, /\/free\?product=free-1/, 'free download is reached from the product page');
  const freeGridEn = renderIndexGrid([product(0, { id: 'free-1', slug: 'free-1' })], 'en');
  assert.match(freeGridEn, /class="round-arrow" href="[^"]*\/en\/product\/free-1"/, 'free grid CTA keeps locale');

  const paidGrid = renderIndexGrid([product(99000, { id: 'paid-1', slug: 'paid-1' })], 'vi');
  assert.match(paidGrid, /href="[^"]*\/product\/paid-1"/, 'paid grid CTA -> product page');
  assert.doesNotMatch(paidGrid, /data-buy-id/, 'grid never opens checkout');

  const freePage = renderProductPage(product(0, { id: 'free-1', slug: 'free-1' }), 'vi', [], []);
  assert.match(freePage, /class="button button-primary button-wide buy-btn" href="\/free\?product=free-1"/, 'free product page CTA -> /free with its slug');
  // Owner 23/12: a free/trial product really downloads, so its CTA says
  // "Tải ngay"; a paid product keeps "Mua ngay" because the file only opens
  // after payment.
  assert.match(freePage, />Tải ngay <span>/, 'free product page CTA label');
  const paidPage = renderProductPage(product(99000, { id: 'paid-1', slug: 'paid-1' }), 'vi', [], []);
  assert.match(paidPage, /href="\/\?buy=paid-1#products"/, 'paid product page CTA -> /?buy=<id>');
});

test('client `?buy` handler redirects a free product to /free instead of opening checkout', async () => {
  const app = await (await import('node:fs/promises')).readFile(
    new URL('../public/app.js', import.meta.url), 'utf8',
  ) + '\n' + await (await import('node:fs/promises')).readFile(
    new URL('../public/checkout.js', import.meta.url), 'utf8',
  );
  assert.match(app, /if \(isFreeProduct\(raw\)\) \{[\s\S]*?window\.location\.assign\(freePrefix \+ '\/free\?product=' \+ encodeURIComponent\(raw\.slug\)\);[\s\S]*?return;\s*\}/,
    '`?buy` on a free product must redirect to the localized /free carrying its slug, before openCheckout');
});