import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/env.mjs';

const { renderProductPage, pageTokenValues, freeGuideHref } = await import('../src/pages.js');

const product = (slug, id = slug) => ({
  id, slug,
  name: 'Sản phẩm thử nghiệm',
  shortDescription: 'Mô tả ngắn',
  description: 'Mô tả dài',
  category: 'Tiện ích',
  platform: 'Windows',
  version: '1.0.0',
  price: 99000,
  currency: 'VND',
  fileKey: `products/${slug}.zip`,
  status: 'active',
});

const guideOf = (html) => html.match(/<section class="detail-block product-guide"[\s\S]*?<\/section>/)?.[0];

test('trang SP trả phí có link hướng dẫn tới blog, không phải /?buy=', () => {
  const post = JSON.parse(readFileSync(new URL('../src/blog-posts/lam-sach-pc.json', import.meta.url), 'utf8'));
  const html = renderProductPage(product('pc-cleanup'), 'vi', [], []);
  const guide = guideOf(html);
  assert.ok(guide, 'phải có khối link hướng dẫn ngay dưới hero');
  assert.match(guide, /href="https:\/\/shop\.example\/blog\/lam-sach-pc"/);
  assert.ok(guide.includes(post.titleVi), 'hiện tiêu đề bài viết có thật (titleVi hiện hành của bài)');
  assert.doesNotMatch(guide, /\/\?buy=/, 'link hướng dẫn là khám phá, không mở thanh toán');
  assert.doesNotMatch(guide, /data-i18n/, 'trang sản phẩm không phụ thuộc i18n.js');
});

test('trang SP free cũng có link hướng dẫn đúng bài của công cụ miễn phí', () => {
  const free = { ...product('spark-capacity-tester-pro'), price: 0, free: true };
  const guide = guideOf(renderProductPage(free, 'vi', [], []));
  assert.ok(guide);
  assert.match(guide, /href="https:\/\/shop\.example\/blog\/kiem-tra-dung-luong-usb"/);
});

test('bản Free pc-cleanup-free dùng chung bài hướng dẫn trụ cột của PC Cleanup', () => {
  const freeEdition = { ...product('pc-cleanup-free'), price: 0, free: true };
  const guide = guideOf(renderProductPage(freeEdition, 'vi', [], []));
  assert.ok(guide, 'trang bản Free phải có khối link hướng dẫn');
  assert.match(guide, /href="https:\/\/shop\.example\/blog\/lam-sach-pc"/);
  assert.equal(freeGuideHref('vi', 'pc-cleanup-free'), 'https://shop.example/blog/lam-sach-pc');
  assert.equal(freeGuideHref('de', 'pc-cleanup-free'), 'https://shop.example/de/blog/lam-sach-pc');
});

test('route ngôn ngữ dùng prefix và tiêu đề bản dịch có sẵn', () => {
  const post = JSON.parse(readFileSync(new URL('../src/blog-posts/lam-sach-pc.json', import.meta.url), 'utf8'));
  const guide = guideOf(renderProductPage(product('pc-cleanup'), 'de', [], []));
  assert.ok(guide);
  assert.match(guide, /href="https:\/\/shop\.example\/de\/blog\/lam-sach-pc"/);
  assert.ok(guide.includes(post.titleDe), 'phải dùng titleDe có sẵn, không rơi về tiếng Việt/Anh');
});

// Owner 23/12: product page and blog must always link to each other. A product
// with no dedicated guide links the blog index instead of rendering nothing.
test('SP không có bài hướng dẫn riêng thì vẫn link tới danh sách bài viết', () => {
  const guide = guideOf(renderProductPage(product('san-pham-khong-co-bai'), 'vi', [], []));
  assert.ok(guide, 'phải có khối link tới blog');
  assert.match(guide, /href="https:\/\/shop\.example\/blog\/"/);
  assert.match(guide, /Xem tất cả bài hướng dẫn/);
});

test('token /free lấy đúng slug và giữ prefix ngôn ngữ', () => {
  assert.equal(freeGuideHref('vi'), 'https://shop.example/blog/kiem-tra-dung-luong-usb');
  assert.equal(freeGuideHref('de'), 'https://shop.example/de/blog/kiem-tra-dung-luong-usb');
  assert.equal(pageTokenValues({ lang: 'de' }).freeGuideHref, freeGuideHref('de'));
});
