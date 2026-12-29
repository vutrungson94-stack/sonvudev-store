// 2026-12-29 mobile pass: no horizontal overflow at device width, >=44px touch
// targets, edition comparison stacked as labelled rows on phones, and a 1-2px
// font reduction so more content fits. The negative controls fail if any of the
// four concrete defects returns.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFile(path.join(root, rel), 'utf8');
const { renderProductPage } = await import('../src/pages.js');

const product = (slug, price, name) => ({
  id: slug, slug, name, shortDescription: 'Mô tả ngắn', description: 'Mô tả đầy đủ',
  price, currency: 'VND', version: '1.0.0', status: 'active',
  features: ['Tính năng A', 'Tính năng B'], fileKey: `products/${slug}/1.0.0/test.zip`,
});

test('mobile CSS tính theo độ rộng thiết bị, không ép cột cố định (negative control)', async () => {
  const css = await read('public/styles.css');
  const min = await read('public/styles.min.css');
  const hero = css.match(/@media\s*\(max-width:860px\)\{[\s\S]*?\.product-hero\{([^}]*)\}/);
  assert.ok(hero, 'phải có override mobile cho .product-hero');
  assert.match(hero[1], /grid-template-columns:minmax\(0,1fr\)/,
    'cột mobile phải co được về 0 thay vì 1fr (auto min) ép buy-card rộng 426.5px');
  assert.doesNotMatch(hero[1], /grid-template-columns:1fr(?!\w)/,
    'không được quay lại grid-template-columns:1fr trên .product-hero');
  assert.match(css, /\.product-hero>\*\{min-width:0\}/, 'con của lưới phải co được');

  const mobile = css.slice(css.indexOf('/* ===== 2026-12-29 mobile pass'));
  assert.ok(mobile.includes('@media(max-width:560px)'), 'phải có khối mobile <=560px');
  assert.match(mobile, /\.blog-content table\{[^}]*overflow-x:auto/,
    'bảng trong bài blog phải tự cuộn trong khung, không đẩy ngang cả trang');
  assert.match(mobile, /body\{font-size:14px\}/, 'giảm font thân 15px -> 14px (1 đơn vị) trên mobile');
  assert.match(mobile, /\.prose p\{font-size:13\.5px\}/, 'giảm font đoạn văn xuôi 1.5px');
  assert.match(mobile, /\.prose h1,\.prose h2,\.prose h3,\.prose p,\.prose li[^{]*\{overflow-wrap:anywhere\}/,
    'từ/chuỗi dài (như SHA-256 64 ký tự trong mô tả sản phẩm) phải gãy được trong .prose p');

  // Bản phân phối làstyles.min.css, không phải styles.css: quy tắc mới phải có mặt ở cả hai.
  for (const needle of ['minmax(0,1fr)', 'overflow-x:auto', 'min-height:44px', 'attr(data-label)']) {
    assert.ok(min.includes(needle), `styles.min.css phải chứa ${needle}`);
  }
});

test('touch target a.product-page-link và CTA bảng so sánh đạt >=44px', async () => {
  const css = await read('public/styles.css');
  const link = css.match(/\.product-page-link\{[^}]*\}/g) || [];
  assert.ok(link.some((r) => /min-height:44px/.test(r)),
    'a.product-page-link phải có vùng chạm >=44px (Lighthouse đã đỏ ở 26px)');
  const cta = css.match(/\.family-compare td a\{[^}]*\}/g) || [];
  assert.ok(cta.some((r) => /min-height:44px/.test(r)),
    'CTA trong bảng so sánh cũng phải đạt >=44px (đo live: nút Free chỉ 24x15px)');
});

test('bảng so sánh xếp theo hàng có nhãn trên mobile, giữ <table> trên desktop', async () => {
  const html = renderProductPage(product('gtest-company-3m', 349000, 'GTest Công ty'), 'vi', [], [], [
    product('gtest-trial', 0, 'GTest Dùng thử 30 ngày'),
    product('gtest-company-3m', 349000, 'GTest Công ty'),
  ]);
  assert.match(html, /<table>/, 'desktop vẫn dùng bảng cột');
  const rows = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
  const bodyRows = rows.filter((r) => r.includes('<td'));
  assert.equal(bodyRows.length, 2);
  for (const row of bodyRows) {
    assert.equal((row.match(/data-label="/g) || []).length, 4,
      'mỗi dòng có 4 ô nhãn (Phiên bản / Giá / Số máy / Tính năng) để xếp thành khối trên mobile');
  }
  const css = await read('public/styles.css');
  const mobile = css.slice(css.indexOf('/* ===== 2026-12-29 mobile pass'));
  assert.match(mobile, /\.family-compare thead\{display:none\}/, 'ẩn đầu cột trên mobile');
  assert.match(mobile, /content:attr\(data-label\)/, 'mỗi ô hiện nhãn trường của nó');
  assert.match(mobile, /\.family-compare table,\.family-compare tbody,\.family-compare tr,\.family-compare td\{display:block/,
    'bảng, dòng và ô đều xếp dạng khối trên mobile');
  assert.match(mobile, /\.family-compare tr\{[^}]*border:1px solid var\(--line\)/,
    'mỗi bản thành một khối riêng có viền, không bị co cụm theo cột');
  assert.match(css, /\.family-compare th,\.family-compare td\{[^}]*border-left:1px solid var\(--line\)/,
    'desktop có đường kẻ dọc chia cột');
  assert.match(mobile, /\.family-compare td\{[^}]*border-top:1px solid #f0f3f1/,
    'mobile có đường kẻ ngang chia dòng trong card');
});

test('tối ưu Critical Path (Image 1): preload và defer format.js/related.js', async () => {
  const html = renderProductPage(product('pc-cleanup', 99000, 'PC Cleanup Pro'), 'vi');
  assert.match(html, /<link rel="preload" as="script" href="[^"]*\/format\.js(\?v=[^"]*)?">/, 'phải preload format.js trong head');
  assert.match(html, /<link rel="preload" as="script" href="[^"]*\/related\.js(\?v=[^"]*)?">/, 'phải preload related.js trong head');
  assert.match(html, /<script defer src="[^"]*\/format\.js(\?v=[^"]*)?"><\/script>/, 'script format.js phải có defer');
  assert.match(html, /<script defer src="[^"]*\/related\.js(\?v=[^"]*)?"/, 'script related.js phải có defer');
});
