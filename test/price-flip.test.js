import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';

// Price-flip guard: flipping ONE catalogue product between paid and free
// (price/free in data/products.json, applied to Supabase by sync-catalog)
// must flip every surface together — grid card, product page price/CTA/promo,
// /free list + hero + guide link, both feeds, blog CTA. This renders the same
// fixture in BOTH states so a surface that keeps hard-coded assumptions about
// either state fails here instead of in the owner's browser (the MouseWheel
// paid→free flip of 2026-12-06 leaked plain-/free links in four places).
// The runbook is WORKFLOW.md §7.5 "Price flips".
const { freeProductHref, freeGuideHref, renderFreeHero, renderFreeProductsList, renderIndexGrid, renderMerchantFeed, renderFreeProductsFeed, renderProductPage } = await import('../src/pages.js');
const { getBlogPostBySlug, renderBlogPost } = await import('../src/blog.js');

const base = {
  shortDescription: 'Mô tả ngắn của Flip Tool',
  description: 'Mô tả đầy đủ của Flip Tool.',
  category: 'Công cụ',
  platform: 'Windows',
  version: '1.0.0',
  currency: 'VND',
  features: ['Tính năng mẫu'],
  requirements: 'Windows 10+',
  fileKey: 'products/flip-tool/1.0.0/flip.zip',
  status: 'active',
};
const paid = { ...base, id: 'flip-1', slug: 'flip-tool', name: 'Flip Tool', price: 99000, priceUsd: 4 };
const free = { ...paid, id: 'flip-free-1', price: 0, free: true };
const mousewheel = { ...base, id: 'mousewheel-vba', slug: 'mousewheel-vba', name: 'MouseWheel for VBA', price: 0, priceUsd: 4, free: true };

test('freeProductHref là điểm sinh link /free duy nhất: đúng prefix locale và slug', () => {
  assert.equal(freeProductHref('flip-tool', 'vi'), '/free?product=flip-tool');
  assert.equal(freeProductHref('flip-tool', 'en'), '/en/free?product=flip-tool');
  assert.equal(freeProductHref('a b', 'vi'), '/free?product=a%20b');
});

// Owner 23/12: the homepage is display-only, so a price flip changes the
// price shown but never the card's destination - it always opens the product page.
test('lật paid → free: thẻ grid luôn đi trang sản phẩm, giá đổi đúng trạng thái', () => {
  const paidGrid = renderIndexGrid([paid], 'vi');
  assert.match(paidGrid, /href="[^"]*\/product\/flip-tool"/, 'paid: grid CTA tới trang sản phẩm');
  assert.ok(paidGrid.includes('99.000'), 'paid: grid hiện giá thật');
  assert.ok(!paidGrid.includes('/free?product='), 'paid: grid không được trỏ funnel miễn phí');

  const freeGrid = renderIndexGrid([free], 'vi');
  assert.match(freeGrid, /href="[^"]*\/product\/flip-tool"/, 'free: grid CTA vẫn tới trang sản phẩm');
  assert.ok(!freeGrid.includes('99.000'), 'free: grid không được hiện giá cũ');
  assert.ok(!freeGrid.includes('/?buy='), 'free: grid không được mở checkout');
});

test('lật paid → free: trang sản phẩm bỏ giá + promo, CTA mang slug; paid giữ nguyên', () => {
  const paidPage = renderProductPage(paid, 'vi', [], []);
  assert.match(paidPage, /99\.000\s*₫/, 'paid: trang hiện giá 99.000 ₫');
  assert.match(paidPage, /href="\/\?buy=flip-1#products"/, 'paid: CTA mở form mua');
  assert.ok(!paidPage.includes('promo-free'), 'paid: không có khối promo miễn phí');

  const freePage = renderProductPage(free, 'vi', [], []);
  assert.ok(!freePage.includes('99.000'), 'free: trang không được sót giá cũ');
  assert.match(freePage, /href="\/free\?product=flip-tool"/, 'free: CTA mang slug');
  assert.ok(freePage.includes('href="/free?product=flip-tool" rel="nofollow"') || freePage.includes('promo-free'),
    'free: khối promo xuất hiện và mang slug');
  assert.ok(!freePage.includes('/?buy='), 'free: không mở checkout');

  const freePageEn = renderProductPage(free, 'en', [], []);
  assert.match(freePageEn, /href="\/en\/free\?product=flip-tool"/, 'free (en): CTA giữ prefix + slug');
});

test('lật paid → free: /free list + hero chỉ nhận sản phẩm free; slug paid rơi về hero mặc định', () => {
  const list = renderFreeProductsList([paid, free], 'vi');
  assert.ok(list.includes('data-free-product="flip-tool"'), 'free: có trong danh sách /free');
  assert.equal((list.match(/data-free-product=/g) || []).length, 1, 'paid không được lọt vào danh sách /free');

  assert.ok(renderFreeHero([paid, free], 'vi', 'flip-tool').includes('<h1>Flip Tool</h1>'),
    'hero theo slug free là chính sản phẩm đó');
  assert.ok(renderFreeHero([paid, mousewheel], 'vi', 'flip-tool').includes('<h1>Kiểm tra dung lượng thật của USB</h1>'),
    'slug của sản phẩm PAID rơi về hero magnet mặc định');
  assert.ok(renderFreeHero([paid, mousewheel], 'vi', '').includes('<h1>Kiểm tra dung lượng thật của USB</h1>'),
    'không slug giữ hero mặc định');
});

test('lật hai chiều: link hướng dẫn trên /free luôn theo sản phẩm được chọn', () => {
  assert.ok(freeGuideHref('vi', 'mousewheel-vba').endsWith('/blog/con-lan-chuot-vba'),
    'MouseWheel → bài hướng dẫn MouseWheel');
  assert.ok(freeGuideHref('en', 'mousewheel-vba').endsWith('/en/blog/con-lan-chuot-vba'),
    'en → giữ prefix và đúng bài');
  assert.ok(freeGuideHref('vi', 'flip-tool').endsWith('/blog/kiem-tra-dung-luong-usb'),
    'sản phẩm không có bài riêng → bài Spark mặc định');
  assert.ok(freeGuideHref('vi').endsWith('/blog/kiem-tra-dung-luong-usb'),
    'không slug → bài Spark mặc định');
});

test('lật paid → free: feed GMC loại free, giữ paid đúng giá; feed free chỉ nhận free', () => {
  const merchant = renderMerchantFeed([paid, mousewheel]);
  assert.ok(merchant.includes('flip-tool'), 'paid nằm trong merchant feed');
  assert.ok(merchant.includes('99000.00 VND'), 'giá feed là giá kệ thật của sản phẩm');
  assert.ok(!merchant.includes('mousewheel-vba'), 'free bị loại khỏi merchant feed');

  const freeFeed = renderFreeProductsFeed([paid, mousewheel]);
  assert.ok(freeFeed.includes('mousewheel-vba'), 'free nằm trong free-products feed');
  assert.ok(freeFeed.includes('/free?product=mousewheel-vba'), 'free_url mang slug');
  assert.ok(!freeFeed.includes('flip-tool'), 'paid không nằm trong free feed');

  const flipped = renderFreeProductsFeed([free]);
  assert.ok(flipped.includes('flip-tool') && flipped.includes('/free?product=flip-tool'),
    'cùng một sản phẩm khi lật sang free vào ngay free feed với đúng slug');
  assert.ok(!renderMerchantFeed([free]).includes('flip-tool'),
    '…và rời merchant feed ngay khi lật sang free');
});

// The 2026-12-09 owner report: a product set free still showed its old shelf
// price ("149.000 ₫") in the Google snippet, because the JSON-LD Offer read
// the raw price column while every visible surface read the free flag. The
// fixture above flips price AND flag together, which hides exactly this case:
// a flip that sets only the flag (price column still holding the old shelf
// price) must still publish price 0 in the schema — the schema is what a
// search snippet quotes.
test('chỉ bật cờ free (giá cũ còn trong cột price): schema Offer vẫn là 0, không sót giá cũ ở đâu', () => {
  const flagOnlyFree = { ...paid, id: 'flip-flag-1', free: true };
  for (const lang of ['vi', 'en']) {
    const page = renderProductPage(flagOnlyFree, lang, [], []);
    assert.ok(!page.includes('99.000'), `${lang}: trang không được hiện giá kệ cũ`);
    const offers = [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .flatMap((m) => JSON.parse(m[1])['@graph'] || [])
      .filter((node) => node.offers)
      .map((node) => node.offers.price);
    assert.deepEqual(offers, [0], `${lang}: JSON-LD Offer price phải là 0 khi đã free, nhận ${JSON.stringify(offers)}`);
  }
  assert.ok(!renderMerchantFeed([flagOnlyFree]).includes('flip-tool'), 'free bằng cờ cũng rời merchant feed');
  assert.ok(renderFreeProductsFeed([flagOnlyFree]).includes('flip-tool'), 'free bằng cờ vào ngay free feed');
});

test('blog của sản phẩm free: không link /free trần, không /?buy, link liên quan về đúng trang sản phẩm', () => {
  const html = renderBlogPost(getBlogPostBySlug('con-lan-chuot-vba'), 'vi');
  assert.ok(!html.includes('href="/free"'), 'không CTA /free trần trong bài');
  assert.ok(!html.includes('/?buy='), 'bài của sản phẩm free không mở checkout');
  assert.ok(html.includes('/product/mousewheel-vba'), 'link liên quan trỏ đúng trang MouseWheel');
});
