// Product families: the homepage shows one card per family and the edition
// pages list every sibling, so a nine-edition family stops being nine cards.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupProductsByFamily, pickRelatedProducts, renderIndexGrid, renderProductPage } from '../src/pages.js';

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

// Owner 23/12: the strip shows a few products of OTHER families, rotating, with
// the more-sold family more likely - never the current family, never everyone.
test('khoi "Sản phẩm khác" chon ho khac, toi da 4, ho ban chay de xuat hien hon', () => {
  const items = [
    ...Array.from({ length: 3 }, (_, i) => p(`a-${i}`, 1000 + i, { itemGroupId: 'fam-a' })),
    ...Array.from({ length: 2 }, (_, i) => p(`b-${i}`, 2000, { itemGroupId: 'fam-b' })),
    ...Array.from({ length: 2 }, (_, i) => p(`c-${i}`, 3000, { itemGroupId: 'fam-c' })),
    p('cur-1', 500, { itemGroupId: 'fam-cur' }),
  ];
  const current = { id: 'cur-1', slug: 'cur-1', itemGroupId: 'fam-cur' };
  const all = pickRelatedProducts(items, current, { limit: 4, random: () => 0 });
  assert.equal(all.length, 3, 'chỉ có 3 họ khác thì trả 3, không bịa thêm');
  assert.ok(!all.some((x) => x.itemGroupId === 'fam-cur'), 'không lặp lại họ đang xem');
  assert.equal(new Set(all.map((x) => x.itemGroupId)).size, all.length, 'mỗi họ một thẻ');
  // Weighted: fam-b has popularity 100, so at random=0.99 it is drawn first.
  const weighted = pickRelatedProducts(items, current, { limit: 1, popularity: { 'fam-b': 100 }, random: () => 0.99 });
  assert.equal(weighted[0].itemGroupId, 'fam-b');
  // Still bounded by the requested limit across many families.
  const many = Array.from({ length: 9 }, (_, i) => p(`m-${i}`, 1000, { itemGroupId: `mix-${i}` }));
  assert.equal(pickRelatedProducts(many, current, { limit: 4, random: () => 0.5 }).length, 4);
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

// Owner 23/12: editions are compared right on the product page (not a separate
// blog post). A free edition opens the free download page and a paid edition
// opens its own product page (where Mua ngay shows the form in place) - never
// checkout straight from the comparison.
test('trang sản phẩm so sánh mọi bản trong họ ngay trên trang', () => {
  const flagship = p('gtest-3m', 129000);
  const html = renderProductPage(flagship, 'vi', [], [], [p('gtest-trial', 0), p('gtest-1m', 49000), flagship]);
  assert.match(html, /So sánh các phiên bản/);
  assert.match(html, /<table>/, 'so sánh dạng bảng, không phải danh sách rời');
  assert.match(html, /49\.000/, 'bảng có giá từng bản');
  assert.match(html, /free\?product=gtest-trial/, 'bản miễn phí dẫn về trang tải free');
  assert.match(html, /href="[^"]*\/product\/gtest-1m"/, 'bản trả phí dẫn về trang sản phẩm của bản đó');
  assert.doesNotMatch(html, /\?buy=gtest-1m/, 'bảng so sánh không mở thẳng form mua');
  assert.match(html, /\(bản đang xem\)/);
});

test('họ một bản không hiện bảng so sánh', () => {
  const only = { ...p('solo', 99000), itemGroupId: '' };
  const html = renderProductPage(only, 'vi', [], [], [only]);
  assert.doesNotMatch(html, /So sánh các phiên bản/);
});
