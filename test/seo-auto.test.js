import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const { buildSeoPatch } = await import('../scripts/seo-auto.mjs');

const paid = { slug: 'ramcleaner-personal', name: 'RAMCleaner Personal', nameEn: 'RAMCleaner Personal', price: 299000,
  seoTitle: 'RAMCleaner Personal — Giải phóng RAM | SonVuDev', seoDescription: 'Dọn RAM standby trên Windows, macOS và Linux.' };

test('truy vấn khớp sản phẩm được chuyển thành patch SEO an toàn', () => {
  const p = buildSeoPatch(paid, { q: 'dọn ram máy tính', lang: 'vi', hits: 2 }, 'SonVuDev');
  assert.ok(p, 'phải có patch');
  assert.equal(p.slug, 'ramcleaner-personal');
  assert.equal(p.titleField, 'seoTitle');
  assert.equal(p.descriptionField, 'seoDescription');
  assert.ok(p.title.includes('dọn ram máy tính') && p.title.includes('SonVuDev'));
  assert.ok(p.description.includes('dọn ram máy tính'));
  assert.ok(p.title.length <= 70 && p.description.length <= 175);
  for (const forbidden of ['price', 'fileKey', 'status', 'version']) assert.ok(!(forbidden in p), `không được đụng ${forbidden}`);
});

test('EN query chỉ sửa trường tiếng Anh', () => {
  const p = buildSeoPatch(paid, { q: 'clean ram windows', lang: 'en', hits: 1 }, 'SonVuDev');
  assert.ok(p);
  assert.equal(p.titleField, 'seoTitleEn');
  assert.equal(p.descriptionField, 'seoDescriptionEn');
});

test('idempotent: query đã có trong title thì không áp lại', () => {
  const already = { ...paid, seoTitle: 'RAMCleaner Personal dọn ram máy tính | SonVuDev' };
  assert.equal(buildSeoPatch(already, { q: 'dọn ram máy tính', lang: 'vi' }), null);
});

test('từ khoá cấm / ngôn ngữ khác / query quá dài đều bị từ chối', () => {
  assert.equal(buildSeoPatch(paid, { q: 'giảm giá ram', lang: 'vi' }), null, 'không tự thêm giảm giá');
  assert.equal(buildSeoPatch(paid, { q: 'dọn ram miễn phí', lang: 'vi' }), null, 'sản phẩm trả phí không được gắn miễn phí');
  assert.equal(buildSeoPatch(paid, { q: 'ram cleaners', lang: 'de' }), null, 'không có field SEO tiếng Đức');
  assert.equal(buildSeoPatch(paid, { q: 'x'.repeat(81), lang: 'vi' }), null, 'query quá dài bị bỏ');
  assert.equal(buildSeoPatch(null, { q: 'ram', lang: 'vi' }), null);
});

test('free product được phép giữ chữ miễn phí nếu có', () => {
  const free = { ...paid, slug: 'pc-cleanup-free', price: 0, seoTitle: 'PC Cleanup Free | SonVuDev' };
  const p = buildSeoPatch(free, { q: 'dọn máy tính miễn phí', lang: 'vi' });
  assert.ok(p, 'bản free không bị chặn bởi BANNED_PAID');
});
