import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

// Product-scoped sponsor slots: USB storage belongs to the Spark Capacity
// Tester page, mouse/keyboard gear belongs to the MouseWheel page. Neither
// may leak onto the other's page or guide.
process.env.SPONSORS_JSON = JSON.stringify([
  { name: 'USB Reader', url: 'https://usb-reader.example/offer', tagline: 'USB 3.0', badge: 'USB 3.0', context: 'accessory', slug: 'spark-capacity-tester-pro' },
  { name: 'USB Store', url: 'https://usb-store.example/store', tagline: 'Genuine drives', context: 'official', slug: 'spark-capacity-tester-pro' },
  { name: 'USB Stick', url: 'https://usb-pick.example/offer', tagline: 'Best value', context: 'pick', slug: 'spark-capacity-tester-pro' },
  { name: 'Ergo Mouse', url: 'https://mouse.example/offer', tagline: 'All-day comfort', badge: 'Ergonomic', context: 'accessory', slug: 'mousewheel-vba' },
  { name: 'Gear Store', url: 'https://gear-store.example/store', tagline: 'Genuine gear', context: 'official', slug: 'mousewheel-vba' },
  { name: 'Keyboard', url: 'https://keyboard.example/offer', tagline: 'For coding forms', context: 'pick', slug: 'mousewheel-vba' },
]);
// AdSense configured so the render tests below exercise the real unit. The
// affiliate fixture above must NOT render anywhere anymore (ADR-0004): the
// scope contract is now that neither product's affiliate links appear, and
// the single AdSense unit is product-agnostic.
process.env.ADSENSE_CLIENT = 'ca-pub-1234567890123456';
process.env.ADSENSE_SLOT = '1234567890';

const { renderProductPage } = await import('../src/pages.js');
const { renderBlogPost } = await import('../src/blog.js');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readPost = (slug) => JSON.parse(fs.readFileSync(path.join(root, 'src', 'blog-posts', `${slug}.json`), 'utf8'));

const base = {
  shortDescription: 'Mô tả ngắn',
  description: 'Mô tả đầy đủ của sản phẩm.',
  category: 'Công cụ',
  platform: 'Windows',
  version: '1.0.0',
  price: 0,
  free: true,
  currency: 'VND',
  fileKey: 'products/x/1.0.0/x.zip',
  status: 'active',
};
const spark = { ...base, id: 'spark-1', slug: 'spark-capacity-tester-pro', name: 'Spark Capacity Tester' };
const mousewheel = { ...base, id: 'mousewheel-vba', slug: 'mousewheel-vba', name: 'MouseWheel for VBA' };

const sponsoredCount = (html) => (html.match(/rel="sponsored nofollow noopener"/g) || []).length;

test('trang Spark đặt một khối AdSense, không còn link affiliate nào', () => {
  const html = renderProductPage(spark, 'vi', [], []);
  assert.equal(sponsoredCount(html), 0, 'affiliate slots đã bị thay bởi AdSense (ADR-0004)');
  assert.equal((html.match(/<ins class="adsbygoogle/g) || []).length, 1, 'đúng một ad unit');
  assert.ok(!html.includes('usb-reader.example') && !html.includes('mouse.example') && !html.includes('keyboard.example'),
    'không link affiliate nào của sản phẩm nào được render');
});

test('trang MouseWheel (miễn phí) đặt một khối AdSense, không còn link affiliate', () => {
  const html = renderProductPage(mousewheel, 'vi', [], []);
  assert.equal(sponsoredCount(html), 0, 'affiliate slots đã bị thay bởi AdSense (ADR-0004)');
  assert.equal((html.match(/<ins class="adsbygoogle/g) || []).length, 1, 'đúng một ad unit');
  assert.ok(!html.includes('usb-reader.example') && !html.includes('mouse.example') && !html.includes('keyboard.example'),
    'không link affiliate nào được render ở trang MouseWheel');
  assert.ok(html.includes('href="/free?product=mousewheel-vba"'), 'sản phẩm free: CTA về trang tải miễn phí kèm slug của chính nó, không rơi về magnet Spark');
});

test('bài hướng dẫn MouseWheel đặt khối AdSense trước mục Kết luận, không dính link affiliate', () => {
  const html = renderBlogPost(readPost('con-lan-chuot-vba'), 'vi');
  assert.equal(sponsoredCount(html), 0, 'không còn link affiliate trong bài guide');
  assert.equal((html.match(/<ins class="adsbygoogle/g) || []).length, 2, 'guide dài mang hai ad unit — giữa bài + trước Kết luận (quyết định chủ shop 2026-12-11)');
  assert.ok(!html.includes('usb-reader.example') && !html.includes('mouse.example'),
    'link affiliate của cả hai sản phẩm đều không xuất hiện trong bài');
  const at = (needle) => html.indexOf(needle);
  // lastIndexOf: "Kết luận" also appears in the table of contents, which is
  // above the ads - the assertion is about the article heading.
  assert.ok(at('<ins class="adsbygoogle') < html.lastIndexOf('Kết luận'), 'quảng cáo nằm trước mục Kết luận (sau phần hướng dẫn)');
});
