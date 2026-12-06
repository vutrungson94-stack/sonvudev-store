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

test('trang Spark hiện quảng cáo USB, không hiện đồ chuột/bàn phím', () => {
  const html = renderProductPage(spark, 'vi', [], []);
  assert.equal(sponsoredCount(html), 3, 'accessory + official + 1 pick đã cấu hình cho Spark');
  assert.ok(html.includes('usb-reader.example') && html.includes('usb-store.example') && html.includes('usb-pick.example'));
  assert.ok(!html.includes('mouse.example') && !html.includes('keyboard.example') && !html.includes('gear-store.example'),
    'quảng cáo của MouseWheel không được rò sang trang Spark');
});

test('trang MouseWheel (miễn phí) hiện quảng cáo chuột/bàn phím, không hiện USB', () => {
  const html = renderProductPage(mousewheel, 'vi', [], []);
  assert.equal(sponsoredCount(html), 3, 'accessory + official + 1 pick đã cấu hình cho MouseWheel');
  assert.ok(html.includes('mouse.example') && html.includes('gear-store.example') && html.includes('keyboard.example'));
  assert.ok(!html.includes('usb-reader.example') && !html.includes('usb-store.example') && !html.includes('usb-pick.example'),
    'quảng cáo USB của Spark không được rò sang trang MouseWheel');
  assert.ok(html.includes('href="/free?product=mousewheel-vba"'), 'sản phẩm free: CTA về trang tải miễn phí kèm slug của chính nó, không rơi về magnet Spark');
});

test('bài hướng dẫn MouseWheel đặt quảng cáo theo ngữ cảnh của nó, không dính USB', () => {
  const html = renderBlogPost(readPost('con-lan-chuot-vba'), 'vi');
  assert.equal(sponsoredCount(html), 3, 'accessory + official + 1 pick của MouseWheel');
  assert.ok(html.includes('mouse.example'), 'phụ kiện chuột phải xuất hiện trong bài');
  assert.ok(!html.includes('usb-reader.example'), 'link USB của Spark không được xuất hiện trong bài MouseWheel');
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('mouse.example') < at('gear-store.example'), 'phụ kiện chuột đến trước gian hàng chính hãng');
  assert.ok(at('gear-store.example') < at('Kết luận'), 'gian hàng nằm trước mục Kết luận (sau phần hướng dẫn)');
});
