import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';

// A real configured sponsor: the owner sold this slot and pasted the details.
process.env.SPONSOR_NAME = 'Partner Tool';
process.env.SPONSOR_TAGLINE = 'A paid slot sold directly';
process.env.SPONSOR_URL = 'https://sponsor.example/offer';

const { renderProductPage, renderSponsorAd } = await import('../src/pages.js');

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

const slot = () => renderProductPage(freeProduct, 'vi', [], []).match(/<aside class="detail-block sponsor-ad"[\s\S]*?<\/aside>/)?.[0];

test('SP free không còn banner affiliate (AdSense thay thế, env trống = không quảng cáo)', () => {
  // Owner decision 2026-12-07 (ADR-0004): affiliate sponsor slots are replaced
  // by opt-in Google AdSense. With ADSENSE_CLIENT unset (this file's env) the
  // product page renders neither an affiliate card nor an ad unit.
  const html = renderProductPage(freeProduct, 'vi', [], []);
  const ad = slot();
  assert.equal(ad, undefined, 'không còn aside sponsor affiliate trên trang sản phẩm');
  assert.ok(!html.includes('sponsored nofollow'), 'không còn link affiliate nào được render');
  assert.ok(!html.includes('adsbygoogle'), 'chưa đặt ADSENSE_CLIENT thì không tải script quảng cáo');
});

test('hàm renderSponsorAd (giữ cho giao dịch trực tiếp) không chèn script/pixel/host bên thứ ba', () => {
  const ad = renderSponsorAd('vi', undefined, { name: 'Partner Tool', url: 'https://sponsor.example/offer', tagline: 'A paid slot sold directly' });
  assert.ok(ad, 'renderSponsorAd với slot tay vẫn render card');
  assert.match(ad, /href="\/go\?u=https%3A%2F%2Fsponsor\.example%2Foffer" rel="sponsored nofollow noopener" target="_blank"/,
    'href đi qua /go đếm click và giữ rel=sponsored');
  assert.ok(ad.includes('Partner Tool') && ad.includes('A paid slot sold directly'));
  assert.doesNotMatch(ad, /<script/i, 'không được chèn script');
  for (const host of ['googlesyndication', 'adsbygoogle', 'doubleclick', 'googletagmanager', 'google-analytics']) {
    assert.ok(!ad.toLowerCase().includes(host), `không được dùng ${host}`);
  }
  assert.doesNotMatch(ad, /<iframe|<img|url\(/i, 'slot là text link, không tải asset nào');
  assert.doesNotMatch(ad, /data-i18n/, 'trang sản phẩm không phụ thuộc i18n.js');
});

test('SP trả phí KHÔNG có banner sponsor hay khối quảng cáo', () => {
  const html = renderProductPage(paidProduct, 'vi', [], []);
  // The stylesheet legitimately contains .sponsor-ad rules on every page;
  // the contract is about the rendered aside, not the CSS selector.
  assert.doesNotMatch(html, /<aside class="detail-block sponsor-ad"/, 'banner chỉ dành cho SP free/0đ');
  assert.doesNotMatch(html, /<ins class="adsbygoogle"/, 'trang trả phí không đặt khối AdSense');
});

test('nhãn sponsor theo ngôn ngữ của route', () => {
  const ad = renderSponsorAd('de', undefined, { name: 'Partner', url: 'https://sponsor.example' });
  assert.ok(ad.includes('Anzeige'), 'route /de phải dùng nhãn tiếng Đức');
  const ja = renderSponsorAd('ja', undefined, { name: 'Partner', url: 'https://sponsor.example' });
  assert.ok(ja.includes('広告'));
});

test('không bịa advertiser: config rỗng hoặc URL nguy hiểm thì không render gì', () => {
  assert.equal(renderSponsorAd('vi', undefined, {}), '', 'không có cấu hình thì không có banner');
  assert.equal(renderSponsorAd('vi', undefined, { name: 'X' }), '', 'thiếu URL thì không render');
  assert.equal(renderSponsorAd('vi', undefined, { url: 'https://x.example' }), '', 'thiếu tên thì không render');
  assert.equal(renderSponsorAd('vi', undefined, { name: 'X', url: 'javascript:alert(1)' }), '', 'từ chối scheme không phải http(s)');
  assert.equal(renderSponsorAd('vi', undefined, { name: 'X', url: 'not-a-url' }), '', 'từ chối URL không parse được');
});
