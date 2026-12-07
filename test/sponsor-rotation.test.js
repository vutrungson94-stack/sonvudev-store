import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';

const { isHttpUrl, normalizeSponsor, normalizeSponsors, sponsorForDay } =
  await import('../src/lib/sponsors.mjs');

// Legacy single slot stays configured; SPONSORS_JSON must win when present.
process.env.SPONSOR_NAME = 'Legacy Slot';
process.env.SPONSOR_URL = 'https://legacy.example/offer';
process.env.SPONSORS_JSON = JSON.stringify([
  { name: 'Sponsor A', url: 'https://a.example/offer', tagline: 'A' },
  { name: 'Sponsor B', url: 'https://b.example/offer' },
  { name: 'Unsafe', url: 'javascript:alert(1)' },
  { name: '', url: 'https://noname.example' },
]);

const { env } = await import('../src/config.js');
const { renderProductPage } = await import('../src/pages.js');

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

test('isHttpUrl chỉ nhận http(s), tuyệt đối', () => {
  assert.equal(isHttpUrl('https://a.example/offer'), true);
  assert.equal(isHttpUrl('http://a.example'), true);
  assert.equal(isHttpUrl('javascript:alert(1)'), false);
  assert.equal(isHttpUrl('a.example'), false);
  assert.equal(isHttpUrl(''), false);
});

test('normalizeSponsors bỏ JSON hỏng, entry thiếu tên và URL không an toàn', () => {
  assert.deepEqual(normalizeSponsors('not json'), []);
  assert.deepEqual(normalizeSponsors('{"name":"x"}'), []);
  const slots = normalizeSponsors(process.env.SPONSORS_JSON);
  assert.deepEqual(slots, [
    { name: 'Sponsor A', url: 'https://a.example/offer', tagline: 'A' },
    { name: 'Sponsor B', url: 'https://b.example/offer', tagline: '' },
  ]);
});

test('normalizeSponsor trả null thay vì đoán advertiser', () => {
  assert.equal(normalizeSponsor(null), null);
  assert.equal(normalizeSponsor({ name: 'X' }), null);
  assert.equal(normalizeSponsor({ url: 'https://x.example' }), null);
});

test('sponsorForDay ổn định trong ngày, đổi sang ngày kế và quay vòng', () => {
  const slots = [{ name: 'A' }, { name: 'B' }];
  const morning = Date.UTC(2026, 11, 4, 1);
  const evening = Date.UTC(2026, 11, 4, 23);
  const next = Date.UTC(2026, 11, 5, 1);
  assert.equal(sponsorForDay(slots, morning), sponsorForDay(slots, evening));
  assert.notEqual(sponsorForDay(slots, morning), sponsorForDay(slots, next));
  assert.equal(sponsorForDay(slots, morning), sponsorForDay(slots, morning + 2 * 86_400_000));
  assert.equal(sponsorForDay([], morning), null);
  assert.equal(sponsorForDay(null, morning), null);
});

test('config đọc SPONSORS_JSON và ưu tiên hơn slot legacy', () => {
  assert.equal(env.sponsors.length, 2);
  assert.deepEqual(env.sponsors.map((s) => s.name), ['Sponsor A', 'Sponsor B']);
});

test('trang free không còn render slot affiliate nào (AdSense thay thế, chưa cấu hình thì trống)', () => {
  const html = renderProductPage(freeProduct, 'vi', [], []);
  assert.equal((html.match(/class="detail-block sponsor-ad"/g) || []).length, 0,
    'affiliate slots đã được thay bằng AdSense (ADR-0004) — không còn aside sponsor trên trang sản phẩm');
  assert.ok(!html.includes('Legacy Slot'), 'cũng không dùng slot legacy');
  assert.ok(!html.includes('class="sponsor-card-title"'), 'không render card affiliate nào (CSS thuần nhắc tên class nên kiểm tra phần tử đã render)');
  assert.ok(!html.includes('adsbygoogle'), 'chưa đặt ADSENSE_CLIENT trong file này thì không tải script quảng cáo');
});

test('trang trả phí vẫn không có slot quảng cáo', () => {
  const paid = { ...freeProduct, id: 'pc-cleanup', price: 99000, free: false };
  const html = renderProductPage(paid, 'vi', [], []);
  assert.ok(!html.includes('<aside class="detail-block sponsor-ad"'), 'paid page renders no sponsor aside (CSS rules may mention the class)');
});
