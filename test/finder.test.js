import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Shared test environment before importing src/ (config reads env at load).
import './helpers/env.mjs';

const { renderFinderSection, renderGuideIndexJson } = await import('../src/pages.js');
const products = JSON.parse(readFileSync(new URL('../data/products.json', import.meta.url), 'utf8'));

test('finder dẫn tới đúng sản phẩm theo việc, free qua /free?product=, paid qua trang sản phẩm', () => {
  const html = renderFinderSection(products, 'vi');
  assert.ok(html.includes('finder-grid'), 'phải render lưới finder');
  assert.ok(html.includes('/free?product=pc-cleanup-free'), 'việc dọn máy dẫn tới bản Free');
  assert.ok(html.includes('/free?product=mousewheel-vba'), 'việc VBA dẫn tới tool miễn phí');
  assert.ok(html.includes('/product/ramcleaner-personal'), 'việc RAM dẫn tới trang sản phẩm trả phí (discovery)');
  assert.ok(html.includes('/product/solidworks-save-as-files'), 'việc SolidWorks dẫn tới trang sản phẩm');
  assert.doesNotMatch(html, /href="\/free"/, 'link free trần bị cấm — slug là bắt buộc');
  assert.ok(!html.includes('{{'), 'không còn token chưa điền');
});

test('finder kèm link hướng dẫn thật của từng sản phẩm', () => {
  const html = renderFinderSection(products, 'vi');
  assert.ok(html.includes('/blog/lam-sach-pc'), 'link hướng dẫn PC Cleanup');
  assert.ok(html.includes('/blog/kiem-tra-dung-luong-usb'), 'link hướng dẫn kiểm tra USB');
  assert.ok(html.includes('/blog/sua-loi-excel-macro'), 'link hướng dẫn Excel');
  assert.ok(html.includes('Excel chặn macro'), 'tiêu đề việc theo từ khóa người dùng');
  assert.ok(html.includes('Dọn dẹp máy tính chậm'), 'thẻ dọn máy khớp cụm tìm kiếm tiếng Việt');
  assert.ok(html.includes('Dọn RAM máy tính khi RAM đầy'), 'thẻ dọn RAM khớp cụm tìm kiếm tiếng Việt');
});

test('finder tiếng Anh giữ prefix locale ở cả link sản phẩm và link hướng dẫn', () => {
  const html = renderFinderSection(products, 'en');
  assert.ok(html.includes('/en/product/ramcleaner-personal'));
  assert.ok(html.includes('/en/free?product=dotnet-sdk-portable-updater'));
  assert.ok(html.includes('/en/blog/cai-dotnet-sdk-khong-admin'));
  assert.ok(html.includes('Mouse scroll wheel not scrolling in VBA'), 'anchor tiếng Anh khớp cụm người dùng gõ');
  assert.ok(html.includes('Save as file in bulk in SolidWorks'), 'anchor SolidWorks khớp cụm save as file người dùng gõ');
});

test('sản phẩm đã ẩn thì thẻ việc của nó biến mất, catalogue trống thì section trống', () => {
  const without = products.filter((p) => p.slug !== 'solidworks-save-as-files');
  const html = renderFinderSection(without, 'vi');
  assert.ok(!html.includes('/product/solidworks-save-as-files'), 'không link tới sản phẩm không còn bán');
  assert.equal(renderFinderSection([], 'vi'), '');
});

test('guide index nhúng đủ bài, theo ngôn ngữ của trang và không phá thẻ script', () => {
  const rawVi = renderGuideIndexJson('vi');
  const entries = JSON.parse(rawVi);
  assert.ok(entries.length >= 10, `phải có đủ guide, thấy ${entries.length}`);
  const pc = entries.find((e) => e.slug === 'lam-sach-pc');
  assert.ok(pc, 'phải có bài trụ cột lam-sach-pc');
  assert.ok(pc.title && pc.titleEn && pc.desc && pc.descEn, 'tiêu đề + mô tả theo ngôn ngữ trang và tiếng Anh');
  assert.ok(!rawVi.includes('</script'), 'JSON nhúng trong script không được chứa chuỗi đóng thẻ');

  const usbEn = JSON.parse(renderGuideIndexJson('en')).find((e) => e.slug === 'kiem-tra-dung-luong-usb');
  assert.ok(usbEn && !usbEn.title.includes('Kiểm tra dung'), 'trang /en/ không được nhúng tiêu đề tiếng Việt trong chỉ mục');
  assert.ok(usbEn.titleEn && usbEn.descEn, 'bản tiếng Anh vẫn đủ để tìm');
});
