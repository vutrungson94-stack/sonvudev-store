// Product families: the homepage shows one card per family and the edition
// pages list every sibling, so a nine-edition family stops being nine cards.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupProductsByFamily, renderIndexGrid, renderProductPage } from '../src/pages.js';

const p = (slug, price, extra = {}) => ({
  id: slug, slug, name: slug, nameEn: slug, shortDescription: 'x', description: 'x',
  category: 'Công cụ', platform: 'Windows', version: '1.0', price, currency: 'VND',
  status: 'active', fileKey: 'k', free: price === 0, itemGroupId: 'gtest', ...extra,
});

test('groupProductsByFamily gom theo itemGroupId và chọn bản đại diện rẻ nhất có trả phí', () => {
  const groups = groupProductsByFamily([p('gtest-trial', 0), p('gtest-1m', 49000), p('gtest-3m', 129000), { ...p('solo', 99000), itemGroupId: '' }]);
  const family = groups.find((g) => g.family === 'gtest');
  assert.equal(family.members.length, 3);
  assert.equal(family.representative.slug, 'gtest-1m');
  assert.equal(family.minPaid, 49000);
  assert.equal(family.hasFree, true);
  assert.equal(groups.find((g) => g.family === 'solo').members.length, 1);
});

test('lưới trang chủ chỉ một thẻ cho mỗi họ, thẻ họ là điều hướng không phải mua', () => {
  const html = renderIndexGrid([p('gtest-trial', 0), p('gtest-1m', 49000), p('gtest-3m', 129000), { ...p('solo', 99000), itemGroupId: '' }]);
  assert.equal((html.match(/class="product-card"/g) || []).length, 2);
  const familyCard = html.split('</article>').find((c) => c.includes('data-family="gtest"'));
  assert.ok(familyCard, 'thẻ họ phải có data-family');
  // Owner 23/12: the family card names the family's function, never one edition,
  // and it advertises the free trial instead of an edition count.
  assert.match(familyCard, /GTest: /);
  assert.match(familyCard, /Dùng thử miễn phí/);
  assert.doesNotMatch(familyCard, /bản · từ/);
  assert.match(familyCard, /href="[^"]*\/product\/gtest-1m"/);
  assert.doesNotMatch(familyCard, /data-buy-id/, 'thẻ họ không mở form mua của một bản tuỳ ý');
  // The arrow is a drawn icon: the "↗" glyph rendered lopsided in the circle.
  assert.match(familyCard, /class="round-arrow"[^>]*><svg/);
  assert.doesNotMatch(familyCard, /↗/);
  const soloCard = html.split('</article>').find((c) => c.includes('data-id="solo"'));
  // Owner 23/12: the homepage is display-only, so even a single product card
  // links its product page instead of opening checkout.
  assert.doesNotMatch(soloCard, /data-buy-id/);
  assert.match(soloCard, /class="round-arrow" href="[^"]*\/product\/solo"/);
});

test('họ không có bản miễn phí vẫn hiện giá từ thấp nhất và tiêu đề dự phòng', () => {
  const html = renderIndexGrid([
    { ...p('fam-a', 99000), name: 'Fam A', itemGroupId: 'khong-co-copy' },
    { ...p('fam-b', 199000), name: 'Fam A Pro', itemGroupId: 'khong-co-copy' },
  ]);
  const card = html.split('</article>').find((c) => c.includes('data-family="khong-co-copy"'));
  assert.match(card, /Từ 99\.000/);
  assert.doesNotMatch(card, /Dùng thử miễn phí/);
  assert.match(card, /Fam A/);
});

// Owner 23/12: from the edition list, a free edition opens the free download
// page and a paid edition opens its own product page (where Mua ngay shows the
// form in place) - never checkout straight from the list.
test('trang sản phẩm liệt kê mọi bản trong họ', () => {
  const flagship = p('gtest-3m', 129000);
  const html = renderProductPage(flagship, 'vi', [], [], [p('gtest-trial', 0), p('gtest-1m', 49000), flagship]);
  assert.match(html, /Các bản phát hành/);
  assert.match(html, /free\?product=gtest-trial/, 'bản miễn phí dẫn về trang tải free');
  assert.match(html, /href="[^"]*\/product\/gtest-1m"/, 'bản trả phí dẫn về trang sản phẩm của bản đó');
  assert.doesNotMatch(html, /\?buy=gtest-1m/, 'danh sách bản không mở thẳng form mua');
  assert.match(html, /\(bản đang xem\)/);
});

test('họ một bản không hiện khối các bản phát hành', () => {
  const only = { ...p('solo', 99000), itemGroupId: '' };
  const html = renderProductPage(only, 'vi', [], [], [only]);
  assert.doesNotMatch(html, /Các bản phát hành/);
});
