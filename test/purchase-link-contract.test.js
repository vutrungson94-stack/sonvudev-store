import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { GMC_TARGET_COUNTRIES, renderIndexGrid, renderProductPage } from '../src/pages.js';

// Owner 23/12: the homepage is display-only. Cards and their arrow lead to the
// product page; the purchase form opens only on that page.
test('store grid: thẻ sản phẩm đi tới trang sản phẩm, không mở form mua', () => {
  const html = renderIndexGrid([
    {
      id: 'p-123',
      slug: 'san-pham-demo',
      name: 'Sản phẩm demo',
      shortDescription: 'Mô tả',
      description: 'Mô tả dài',
      category: 'Tiện ích',
      platform: 'Windows',
      version: '1.0.0',
      price: 1000,
      currency: 'VND',
      fileKey: 'releases/p-123.zip',
      status: 'active',
    },
  ]);
  assert.match(html, /class="round-arrow"[^>]*href="[^"]*\/product\/san-pham-demo"/, 'mũi tên thẻ phải tới trang sản phẩm');
  assert.doesNotMatch(html, /class="round-arrow buy-btn"/, 'trang chủ không mở form mua');
  assert.doesNotMatch(html, /data-buy-id/, 'trang chủ chỉ trưng bày, không có nút mua');
  assert.match(html, /class="product-page-link"[^>]*href="[^"]*\/product\/san-pham-demo"/, 'tên/liên kết khám phá sản phẩm phải tới trang sản phẩm');
  assert.doesNotMatch(html, /product-page-link[^>]*href="[^"]*\/\?buy=/, 'liên kết khám phá không được mở form mua');
});

test('trang sản phẩm SSR: nút mua chính dùng /?buy=<id>, sản phẩm khác (khám phá) dùng trang sản phẩm', () => {
  const product = {
    id: 'p-main',
    slug: 'san-pham-chinh',
    name: 'Sản phẩm chính',
    shortDescription: 'Mô tả',
    description: 'Mô tả dài',
    category: 'Tiện ích',
    platform: 'Windows',
    version: '1.0.0',
    price: 1000,
    currency: 'VND',
    fileKey: 'releases/p-main.zip',
    status: 'active',
  };
  const related = [
    { id: 'p-rel', slug: 'san-pham-khac', name: 'Sản phẩm khác', version: '2.0.0', platform: 'Windows', price: 2000, currency: 'VND' },
  ];
  const vi = renderProductPage(product, 'vi', [], related);
  assert.match(vi, /class="button button-primary button-wide buy-btn"[^>]*href="(?:https?:\/\/[^"]+)?\/\?buy=p-main#products"/, 'nút mua chính trang sản phẩm phải dùng /?buy=<id>');
  assert.match(vi, /rel="nofollow"[^>]*href="(?:https?:\/\/[^"]+)?\/\?buy=p-main#products"|href="(?:https?:\/\/[^"]+)?\/\?buy=p-main#products"[^>]*rel="nofollow"/,
    'nút mua chính phải có rel="nofollow"');
  assert.match(vi, /class="header-cta[^"]*"[^>]*href="(?:https?:\/\/[^"]+)?\/\?buy=p-main#products"/,
    'header "Tải ngay" phải mở form mua của chính sản phẩm, không đẩy về danh sách');
  assert.match(vi, /class="header-cta buy-btn"[^>]*data-buy-id="p-main"/,
    'header CTA phải mở form tại chỗ bằng buy-btn + data-buy-id (owner 23/12)');
  assert.match(vi, /class="header-cta[^"]*"[^>]*rel="nofollow"/,
    'header CTA tới /?buy= phải có rel="nofollow" như mọi link /?buy=');
  assert.doesNotMatch(vi, /class="header-cta[^"]*"[^>]*href="[^"]*\/#products"/,
    'header CTA không được còn dẫn về grid sản phẩm');
  assert.match(vi, /class="related-card"[^>]*href="[^"]*\/product\/san-pham-khac"/, 'sản phẩm khác/liên quan (khám phá) phải đi tới trang sản phẩm');
  assert.doesNotMatch(vi, /class="related-card"[^>]*href="[^"]*\/\?buy=/, 'sản phẩm khác không được mở form thanh toán');

  const en = renderProductPage(product, 'en', [], related);
  assert.match(en, /href="(?:https?:\/\/[^"]+)?\/en\/\?buy=p-main#products"|href="(?:https?:\/\/[^"]+)?\/\?buy=p-main#products"/, 'nút mua trang sản phẩm EN phải dùng luồng mua');
  assert.match(en, /class="header-cta[^"]*"[^>]*href="(?:https?:\/\/[^"]+)?\/en\/\?buy=p-main#products"/,
    'header CTA EN phải giữ locale và mở đúng luồng mua');
  assert.match(en, /class="related-card"[^>]*href="[^"]*\/en\/product\/san-pham-khac"/, 'sản phẩm khác EN phải giữ locale trang sản phẩm');
});

test('header CTA sản phẩm 0đ đi /free?product=<slug>, không mở form thanh toán', () => {
  const free = {
    id: 'p-free', slug: 'san-pham-mien-phi', name: 'Sản phẩm miễn phí',
    shortDescription: 'Mô tả', description: 'Mô tả dài', category: 'Tiện ích',
    platform: 'Windows', version: '1.0.0', price: 0, currency: 'VND',
    fileKey: 'releases/p-free.zip', status: 'active',
  };
  const vi = renderProductPage(free, 'vi', [], []);
  assert.match(vi, /class="header-cta"[^>]*href="[^"]*\/free\?product=san-pham-mien-phi"/,
    'header CTA của sản phẩm 0đ phải tới chính /free?product=<slug> của nó');
  assert.doesNotMatch(vi, /class="header-cta"[^>]*href="[^"]*\/\?buy=/,
    'sản phẩm 0đ không được mở form thanh toán từ header');
});

test('public/related.js fallback: thẻ sản phẩm khác là discovery (trang sản phẩm), không dùng /?buy=', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../public/related.js', import.meta.url), 'utf8');
  assert.match(src, /prefix\s*\+\s*'\/product\//, 'related.js phải tạo link trang sản phẩm');
  assert.doesNotMatch(src, /\/\?buy=|openPurchaseForm|openCheckout/, 'related.js fallback discovery không được mở luồng mua');
});

test('structured data merchant listing: Offer có applicableCountry + digital shippingDetails với deliveryTime', () => {
  const product = {
    id: 'p-schema',
    slug: 'schema-probe',
    name: 'Schema Probe',
    shortDescription: 'Mô tả',
    description: 'Mô tả dài',
    category: 'Tiện ích',
    platform: 'Windows',
    version: '1.0.0',
    price: 1000,
    currency: 'VND',
    fileKey: 'releases/p-schema.zip',
    status: 'active',
  };
  const html = renderProductPage(product, 'vi', [], []);
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const graph = blocks.flatMap((b) => b['@graph'] || [b]);
  const merchant = graph.find((n) => n['@type'] === 'Product' && n.offers);
  assert.ok(merchant, 'phải có node Product cho merchant listing');
  assert.ok(!('aggregateRating' in merchant), 'không tự thêm AggregateRating (không đủ điều kiện rich result)');
  assert.ok(Array.isArray(merchant.offers.hasMerchantReturnPolicy.applicableCountry), 'return policy phải có applicableCountry');
  assert.ok(merchant.offers.hasMerchantReturnPolicy.applicableCountry.includes('VN'), 'return policy áp dụng VN');
  // Google caps applicableCountry at 50 values per return policy (Search
  // Console error 14/12/2026: "Chỉ có thể xác định applicableCountry tối đa 50
  // lần"). GMC store quality flagged AU/CA/GB as "missing signals" on
  // 2026-12-09 while the schema named VN only, so the home market and those
  // markets must always be inside the cap; the account-level returns/shipping
  // settings in GMC cover the rest (docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md §8).
  const expectedCountries = [...GMC_TARGET_COUNTRIES].sort();
  const policyCountries = merchant.offers.hasMerchantReturnPolicy.applicableCountry;
  assert.ok(policyCountries.length <= 50, `applicableCountry tối đa 50 theo giới hạn Google, nhận được ${policyCountries.length}`);
  for (const core of ['VN', 'US', 'GB', 'CA', 'AU']) {
    assert.ok(policyCountries.includes(core), `return policy phải áp dụng ${core}`);
  }
  const destinations = merchant.offers.shippingDetails.shippingDestination.map((d) => d.addressCountry).sort();
  assert.deepEqual(destinations, expectedCountries,
    'shippingDetails giao tới mọi target country, khớp feed và return policy');
  // Google accepts only ReturnAtKiosk / ReturnByMail / ReturnInStore here.
  // ReturnDownload is a real schema.org term but is NOT a supported value — it
  // made Merchant Center flag "'returnMethod' không hợp lệ" on 7 items on
  // 2026-11-20. ADR 0003 had ReturnByMail from the start; an intermediate change
  // to ReturnDownload was wrong, proven by running this test against the fixed
  // src/pages.js before this edit (actual ReturnByMail, expected ReturnDownload).
  assert.equal(merchant.offers.hasMerchantReturnPolicy.returnMethod, 'https://schema.org/ReturnByMail',
    'returnMethod phải là giá trị Google hỗ trợ, không được bỏ trống');
  assert.notEqual(merchant.offers.hasMerchantReturnPolicy.returnMethod, 'https://schema.org/ReturnDownload',
    'ReturnDownload bị GMC từ chối — không được phát lại');
  // Digital products: shippingDetails present with a zero-value deliveryTime —
  // Merchant Center flags "deliveryTime bị thiếu (nằm trong offers.shippingDetails)".
  assert.ok(merchant.offers.shippingDetails, 'sản phẩm số: phải có shippingDetails với deliveryTime');
  assert.equal(merchant.offers.shippingDetails.shippingRate.currency, 'VND', 'shippingRate dùng cùng currency với giá');
  const time = merchant.offers.shippingDetails.deliveryTime;
  assert.equal(time.handlingTime.minValue, 0);
  assert.equal(time.handlingTime.maxValue, 0);
  assert.equal(time.transitTime.minValue, 0);
  assert.equal(time.transitTime.maxValue, 0);
  assert.equal(time.handlingTime.unitCode, 'DAY');
  // A single Offer for the product: SoftwareApplication must not carry its own.
  const software = graph.find((n) => n['@type'] === 'SoftwareApplication');
  assert.ok(!('offers' in software), 'SoftwareApplication không được mang Offer — một Offer duy nhất ở node Product');
});
