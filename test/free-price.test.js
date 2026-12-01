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