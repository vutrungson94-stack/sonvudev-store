import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';

// AdSense is configured so the render tests below exercise the real unit;
// the affiliate fixture stays to prove it no longer renders.
process.env.ADSENSE_CLIENT = 'ca-pub-1234567890123456';
process.env.ADSENSE_SLOT = '1234567890';
// Five contextual slots, configured the way the owner configures them in
// production: one accessory, one official store, three closing picks.
process.env.SPONSORS_JSON = JSON.stringify([
  { name: 'Card Reader Pro', url: 'https://reader.example/offer', tagline: 'USB 3.0 and Type-C', context: 'accessory', badge: 'Type-C + USB' },
  { name: 'Official Store', url: 'https://official.example/store', tagline: 'Genuine drives only', context: 'official', badge: 'Chính hãng' },
  { name: 'USB 64 GB', url: 'https://pick1.example/offer', tagline: 'Best value', context: 'pick' },
  { name: 'USB Extreme', url: 'https://pick2.example/offer', tagline: 'Fastest', context: 'pick' },
  { name: 'USB 256 GB', url: 'https://pick3.example/offer', tagline: 'Largest', context: 'pick' },
  { name: 'General A', url: 'https://general.example/a' },
  { name: 'General B', url: 'https://general.example/b' },
]);

const { normalizeSponsor, sponsorSlotFor, sponsorPicks } = await import('../src/lib/sponsors.mjs');
const { env } = await import('../src/config.js');
const { renderProductPage, sponsorSlot } = await import('../src/pages.js');
const { renderBlogPost, getBlogPostBySlug } = await import('../src/blog.js');

const freeProduct = {
  id: 'spark-free',
  slug: 'spark-capacity-tester-pro',
  name: 'Spark Capacity Tester',
  shortDescription: 'Kiểm tra dung lượng thật',
  description: 'Kiểm tra dung lượng thật của USB.',
  category: 'Tiện ích',
  platform: 'Windows',
  version: '1.5.0',
  price: 0,
  free: true,
  currency: 'VND',
  fileKey: 'products/spark.zip',
  status: 'active',
};
const paidProduct = { ...freeProduct, id: 'pc-cleanup', slug: 'pc-cleanup', price: 99000, free: false };

const DAY = 86_400_000;

test('normalizeSponsor keeps a valid context and drops an unknown one', () => {
  const slot = normalizeSponsor({ name: 'A', url: 'https://a.example/x', context: 'pick' });
  assert.equal(slot.context, 'pick');
  const badged = normalizeSponsor({ name: 'A', url: 'https://a.example/x', badge: '  Chính hãng  ' });
  assert.equal(badged.badge, 'Chính hãng', 'badge is trimmed and kept for the card header');
  const general = normalizeSponsor({ name: 'A', url: 'https://a.example/x', context: 'footer' });
  assert.equal(general.context, undefined, 'unknown context must not invent a placement');
  assert.equal('context' in general, false, 'a general slot carries no context key');
});

test('sponsorSlotFor picks by context, rotates within it, and only official falls back', () => {
  const slots = [
    { name: 'Reader', url: 'https://r.example/1', context: 'accessory' },
    { name: 'Reader 2', url: 'https://r.example/2', context: 'accessory' },
    { name: 'General', url: 'https://g.example/1' },
  ];
  assert.equal(sponsorSlotFor(slots, 'accessory', undefined, 0).name, 'Reader');
  assert.equal(sponsorSlotFor(slots, 'accessory', undefined, DAY).name, 'Reader 2', 'contextual slots rotate by day too');
  assert.equal(sponsorSlotFor(slots, 'official', undefined, 0).name, 'General', 'official falls back to the general rotation');
  assert.equal(sponsorSlotFor(slots, 'pick', undefined, 0), null, 'pick has no single-slot fallback');
  assert.equal(sponsorSlotFor([{ name: 'X', url: 'https://x.example', context: 'pick' }], 'accessory', undefined, 0), null,
    'accessory never borrows another context slot');
});

test('sponsorSlotFor/sponsorPicks only match slots scoped to the requested product', () => {
  const slots = [
    { name: 'USB reader', url: 'https://u.example', context: 'accessory', slug: 'spark-capacity-tester-pro' },
    { name: 'Ergo mouse', url: 'https://m.example', context: 'accessory', slug: 'mousewheel-vba' },
    { name: 'USB store', url: 'https://s.example', context: 'official', slug: 'spark-capacity-tester-pro' },
    { name: 'Keyboard', url: 'https://k.example', context: 'pick', slug: 'mousewheel-vba' },
    { name: 'USB stick', url: 'https://p.example', context: 'pick', slug: 'spark-capacity-tester-pro' },
  ];
  assert.equal(sponsorSlotFor(slots, 'accessory', 'mousewheel-vba', 0).name, 'Ergo mouse');
  assert.equal(sponsorSlotFor(slots, 'accessory', 'spark-capacity-tester-pro', 0).name, 'USB reader');
  assert.equal(sponsorSlotFor(slots, 'official', 'mousewheel-vba', 0), null,
    'a Spark-scoped official slot must not fall back onto the MouseWheel page');
  assert.deepEqual(sponsorPicks(slots, '', 'mousewheel-vba').map((p) => p.name), ['Keyboard']);
  assert.deepEqual(sponsorPicks(slots, '', 'spark-capacity-tester-pro').map((p) => p.name), ['USB stick']);
});

test('sponsorPicks returns the configured picks in order, capped at three', () => {
  const slots = JSON.parse(process.env.SPONSORS_JSON);
  const picks = sponsorPicks(slots, 'https://official.example/store');
  assert.deepEqual(picks.map((p) => p.url), [
    'https://pick1.example/offer',
    'https://pick2.example/offer',
    'https://pick3.example/offer',
  ]);
});

test('sponsorPicks is empty without pick slots (general rotation keeps its one placement)', () => {
  const slots = [
    { name: 'A', url: 'https://a.example' },
    { name: 'B', url: 'https://b.example' },
  ];
  assert.deepEqual(sponsorPicks(slots, 'https://a.example'), []);
});

test('trang sản phẩm free đặt một khối AdSense ở vị trí official, trang trả phí không có quảng cáo', () => {
  const html = renderProductPage(freeProduct, 'vi', [], []);
  assert.equal((html.match(/rel="sponsored nofollow noopener"/g) || []).length, 0,
    'affiliate slots đã được thay thế (ADR-0004) — không còn link affiliate nào');
  assert.equal((html.match(/<ins class="adsbygoogle/g) || []).length, 1, 'đúng một ad unit');
  assert.ok(html.includes('data-ad-client="ca-pub-1234567890123456"'), 'unit mang publisher id từ env');
  assert.ok(html.includes('data-ad-slot="1234567890"'), 'unit mang slot id từ env');
  assert.ok(html.includes('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1234567890123456'),
    'script AdSense được nạp ở head khi đã cấu hình');
  assert.ok(html.includes('/adsense-init.js'), 'script khởi tạo unit được nạp');
  const at = (needle) => html.indexOf(needle);
  // The loader script in <head> also contains the word adsbygoogle, so
  // position assertions must anchor on the <ins> unit itself.
  assert.ok(at('<ins class="adsbygoogle') < html.indexOf('Câu hỏi thường gặp'), 'unit nằm trước FAQ, dưới khối nội dung');
  assert.ok(at('<ins class="adsbygoogle') > at('promo-free'), 'unit nằm sau khối tải miễn phí');
  assert.ok(!html.includes('detail-block sponsor-picks'), 'không còn cụm picks affiliate (CSS thuần nhắc tên class nên kiểm tra aside đã render)');
  const paid = renderProductPage(paidProduct, 'vi', [], []);
  assert.ok(!paid.includes('sponsored'), 'paid product pages get no sponsor placements');
  assert.ok(!paid.includes('<ins class="adsbygoogle'), 'paid product pages get no ad unit');
  assert.ok(!paid.includes('pagead2.googlesyndication.com'),
    'paid product pages do not even load the AdSense library (Auto Ads must not reach the buy card)');
});

test('guide dài từ 4 mục mang hai ad unit (giữa bài + trước FAQ), guide ngắn giữ một', async () => {
  // Owner decision 2026-12-11 (revenue optimization): long guides carry a
  // second mid-article unit; short guides keep the single pre-FAQ unit.
  const base = {
    slug: 'adsense-long-guide-fixture',
    relatedProductSlug: 'spark-capacity-tester-pro',
    published: '2026-12-01',
    tags: [],
  };
  const sections = (n) => Array.from({ length: n }, (_, i) => `<h2>Section ${i + 1}</h2><p>Body ${i + 1}</p>`).join('');
  const longPost = {
    ...base,
    title: 'Long guide', titleEn: 'Long guide',
    description: 'Long guide description', descriptionEn: 'Long guide description',
    section: 'Guide', sectionEn: 'Guide',
    content: sections(5), contentEn: sections(5),
  };
  const longHtml = renderBlogPost(longPost, 'vi');
  assert.equal((longHtml.match(/<ins class="adsbygoogle/g) || []).length, 2,
    'guide 5 mục: một unit giữa bài + một trước FAQ');
  const shortPost = { ...longPost, slug: 'adsense-short-guide-fixture', content: sections(2), contentEn: sections(2) };
  const shortHtml = renderBlogPost(shortPost, 'vi');
  assert.equal((shortHtml.match(/<ins class="adsbygoogle/g) || []).length, 1,
    'guide 2 mục: chỉ một unit như trước');
});

test('sponsorSlot() không bao giờ trả slot scoped cho bề mặt khác sản phẩm đó', () => {
  // Regression (2026-12-07, owner report): /free?product=mousewheel-vba showed
  // a Spark-scoped USB pick because the generic rotation in sponsorSlot()
  // ignored slug scoping entirely. Sweep 30 rotation days so a scoped slot
  // cannot hide behind "not today".
  const originalSponsors = env.sponsors;
  const originalLegacy = env.sponsor;
  const base = Date.UTC(2026, 11, 7);
  try {
    env.sponsor = { name: 'Legacy', url: 'https://legacy.example/x', tagline: '' };
    env.sponsors = [
      { name: 'USB scoped', url: 'https://usb.example/x', slug: 'spark-capacity-tester-pro' },
      { name: 'Mouse scoped', url: 'https://mouse.example/x', slug: 'mousewheel-vba' },
      { name: 'Global', url: 'https://g.example/x', tagline: '' },
    ];
    for (let d = 0; d < 30; d += 1) {
      const general = sponsorSlot(undefined, base + d * DAY);
      assert.ok(general && !general.slug,
        `general surface must never render a scoped slot (day ${d}: ${general?.name})`);
      assert.notEqual(sponsorSlot('mousewheel-vba', base + d * DAY)?.name, 'USB scoped',
        'MouseWheel surface must never rotate in a Spark-scoped slot');
      assert.notEqual(sponsorSlot('spark-capacity-tester-pro', base + d * DAY)?.name, 'Mouse scoped',
        'Spark surface must never rotate in a MouseWheel-scoped slot');
    }
    // Only scoped slots configured: a general surface falls back to the legacy
    // single slot exactly as before, never to somebody else's scoped slot.
    env.sponsors = [
      { name: 'USB scoped', url: 'https://usb.example/x', slug: 'spark-capacity-tester-pro' },
    ];
    assert.equal(sponsorSlot(undefined, base)?.name, 'Legacy');
    assert.equal(sponsorSlot('mousewheel-vba', base), null,
      'a slug surface with no eligible slot renders nothing, not another product slot');
  } finally {
    env.sponsors = originalSponsors;
    env.sponsor = originalLegacy;
  }
});

test('bài hướng dẫn USB đặt một khối AdSense trước FAQ, không còn link affiliate', () => {
  const post = getBlogPostBySlug('kiem-tra-dung-luong-usb');
  assert.ok(post, 'phải đọc được bài hướng dẫn thật');
  const html = renderBlogPost(post, 'vi');
  assert.equal((html.match(/rel="sponsored nofollow noopener"/g) || []).length, 0, 'không còn link affiliate');
  assert.equal((html.match(/<ins class="adsbygoogle/g) || []).length, 2, 'guide dài mang hai ad unit — giữa bài + trước FAQ (quyết định chủ shop 2026-12-11)');
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('blog-product-cta') < at('adsbygoogle'), 'promo miễn phí trước, quảng cáo sau');
  assert.ok(at('adsbygoogle') < at('Câu hỏi thường gặp'), 'quảng cáo nằm trước FAQ như vị trí official cũ');
  assert.ok(!html.includes('detail-block sponsor-picks'), 'không còn cụm picks ở cuối bài (CSS thuần có nhắc tên class này nên phải kiểm tra theo aside đã render)');
});
