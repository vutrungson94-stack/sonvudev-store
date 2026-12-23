import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';
import { renderProductPage, renderIndexGrid } from '../src/pages.js';
import { LOCALE_CODES, DEFAULT_LOCALE } from '../src/i18n-registry.mjs';

// P1 (docs/QUALITY-L4-L5-BACKLOG.md): contract test for every locale route,
// buy (`/?buy=`) vs discovery (`/product/:slug`), and safe `?buy` fallback.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const product = {
  id: 'p-main', slug: 'san-pham-chinh', name: 'Sản phẩm chính', shortDescription: 'Mô tả',
  description: 'Mô tả dài', category: 'Tiện ích', platform: 'Windows', version: '1.0.0',
  price: 1000, currency: 'VND', fileKey: 'releases/p-main.zip', status: 'active',
};
const related = [{ id: 'p-rel', slug: 'san-pham-khac', name: 'Sản phẩm khác', version: '2.0.0', platform: 'Windows', price: 2000, currency: 'VND' }];

const prefixFor = (lang) => (lang === DEFAULT_LOCALE ? '' : `/${lang}`);

test('every supported locale: product page buy uses /?buy=<id>, discovery uses /product/<slug>, no ?buy on discovery', () => {
  assert.ok(LOCALE_CODES.length >= 7, 'expected the full locale registry');
  for (const lang of LOCALE_CODES) {
    const html = renderProductPage(product, lang, [], related);
    const p = prefixFor(lang);

    // Buy action -> purchase form, locale-aware, nofollow.
    const buy = new RegExp(`class="button button-primary button-wide buy-btn"[^>]*href="[^"]*${p.replace(/\//g, '\\/')}\\/\\?buy=p-main#products"`);
    assert.match(html, buy, `[${lang}] main buy must open /?buy=<id>`);
    assert.ok(!new RegExp(`href="${p.replace(/\//g, '\\/')}\\/product\\/san-pham-chinh\\?buy=`).test(html), `[${lang}] discovery must not append ?buy`);

    // Discovery/related -> product page, locale-aware, NOT checkout.
    const disc = new RegExp(`class="related-card"[^>]*href="[^"]*${p.replace(/\//g, '\\/')}\\/product\\/san-pham-khac"`);
    assert.match(html, disc, `[${lang}] related discovery must go to /product/:slug keeping locale`);
    assert.ok(!/class="related-card"[^>]*href="[^"]*\/\?buy=/.test(html), `[${lang}] related must not open checkout`);
  }
});

// Owner 23/12: the homepage is display-only; buy actions live on the product page.
test('every supported locale: store grid links the product page, never checkout', () => {
  // renderIndexGrid is locale-prefixed by the caller; here assert base invariants.
  const html = renderIndexGrid([product]);
  assert.match(html, /class="round-arrow"[^>]*href="[^"]*\/product\/san-pham-chinh"/, 'grid arrow -> product page');
  assert.doesNotMatch(html, /class="round-arrow buy-btn"/, 'grid must not open checkout');
  assert.match(html, /class="product-page-link"[^>]*href="[^"]*\/product\/san-pham-chinh"/, 'grid discovery -> product page');
  assert.ok(!/product-page-link[^>]*href="[^"]*\/\?buy=/.test(html), 'discovery must not open checkout');
});

test('`?buy` handler is safe when product not loaded or not found (no wrong form, queued/toast)', () => {
  const app = fs.readFileSync(path.join(root, 'public', 'app.js'), 'utf8') + '\n' + fs.readFileSync(path.join(root, 'public', 'checkout.js'), 'utf8');
  // product still loading -> queue intent + toast, do not fail/navigate
  assert.match(app, /if \(!products \|\| !products\.length\) \{\s*pendingBuyId = idOrSlug;/, '`?buy` while catalog loading must queue pendingBuyId');
  assert.match(app, /pendingBuyId = idOrSlug;/);
  assert.match(app, /if \(pendingBuyId\) \{ const id = pendingBuyId; pendingBuyId = null; openPurchaseForm\(id\); \}/, 'queued `?buy` replays after a later successful load');
  // product not found -> toast + return, no purchase form opened
  assert.match(app, /if \(!raw\) \{\s*toastMsg\(T\('products\.loadError'\), true\);\s*return;\s*\}/, '`?buy` for unknown id/slug must toast and NOT open a form');
  assert.ok(!/if \(!raw\)[\s\S]{0,80}openCheckout/.test(app), 'unknown product must not open checkout');
});

test('related.js fallback stays discovery (never buy/checkout)', () => {
  const src = fs.readFileSync(path.join(root, 'public', 'related.js'), 'utf8');
  assert.match(src, /prefix\s*\+\s*'\/product\//, 'related.js builds product-page links');
  assert.ok(!/\/\?buy=|openPurchaseForm|openCheckout/.test(src), 'related.js discovery must not open purchase');
});
