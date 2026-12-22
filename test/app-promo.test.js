// The owner's own child math app is promoted on the Vietnamese homepage only:
// the app teaches the Vietnamese grade-1 curriculum, so other languages are not
// its audience. It must stay a first-party block (no ad script, no external
// request) and must never leak onto a paid product page.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const { renderAppPromo } = await import('../src/pages.js');
const { env } = await import('../src/config.js');
const { createApp } = await import('../src/app.js');
const server = (await createApp()).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(async () => { await new Promise((resolve) => server.close(resolve)); });

test('promo app hiện ở bản vi, ẩn ở bản dịch khác', () => {
  const vi = renderAppPromo('vi');
  assert.match(vi, /Bé làm toán lớp 1/);
  assert.match(vi, /\/img\/apps\/lamtoanlop1-screen\.jpg/, 'ảnh chụp màn hình app thật trong khung điện thoại');
  assert.match(vi, /srcset="[^"]*lamtoanlop1-screen\.jpg 540w[^"]*lamtoanlop1-screen-2x\.jpg 328w"/,
    'srcset có bản 2x cho khung 164px - thiếu nó thì màn 2x tải file 540px thừa 26KB');
  assert.match(vi, /sizes="164px"/, 'sizes khớp bề rộng hiển thị của .app-promo-screen');
  assert.ok(fs.existsSync(path.join(root, 'public', 'img', 'apps', 'lamtoanlop1-screen-2x.jpg')),
    'file 2x phải tồn tại trong public/img/apps');
  assert.match(vi, /app-promo-phone/, 'khung điện thoại chứa screenshot');
  assert.match(vi, /Thể loại/, 'có dòng thông tin thể loại');
  assert.match(vi, /Ngày phát hành/, 'có dòng thông tin ngày phát hành');
  const order = ['Thể loại', 'Nền tảng', 'Đối tượng', 'Ngày phát hành'].map((k) => vi.indexOf(k));
  assert.ok(order.every((v) => v > 0) && order[0] < order[1] && order[1] < order[2] && order[2] < order[3],
    'thông tin xếp dọc đúng thứ tự Thể loại → Nền tảng → Đối tượng → Ngày phát hành');
  assert.match(vi, /<div class="wrap"><section class="app-promo"/, 'card co theo nội dung nhưng phải nằm trong .wrap căn giữa như mọi section khác');
  assert.ok(!/style=/.test(vi), 'không inline style: khung/icon do styles.css quyết');
  assert.ok(!/https?:\/\//.test(vi), 'không kéo tài nguyên bên ngoài');
  assert.equal(renderAppPromo('en'), '', 'bản en không có promo');
  assert.equal(renderAppPromo('de'), '');
});

test('promo gắn link Google Play khi app đã phát hành, mặc định không link', () => {
  const original = env.site.lamtoanPlayUrl;
  try {
    env.site.lamtoanPlayUrl = '';
    assert.ok(!renderAppPromo('vi').includes('play.google.com'), 'chưa phát hành: không dẫn tới Play Not found');
    env.site.lamtoanPlayUrl = 'https://play.google.com/store/apps/details?id=com.vutrungson.lamtoanlop1';
    const live = renderAppPromo('vi');
    assert.ok((live.match(/play\.google\.com\/store\/apps\/details\?id=com\.vutrungson\.lamtoanlop1/g) || []).length >= 3,
      'khung máy + tiêu đề + dòng phát hành cùng trỏ sang Play');
    assert.match(live, /Tải trên Google Play/, 'dòng phát hành hiện lời gọi tải');
    env.site.lamtoanPlayUrl = 'https://example.com/not-play';
    assert.ok(!renderAppPromo('vi').includes('example.com'), 'URL không đúng mẫu Play bị bỏ qua');
  } finally {
    env.site.lamtoanPlayUrl = original;
  }
});

test('Monetag chỉ ở sản phẩm free, /free và blog liên quan free', async () => {
  const originalIpp = env.site.monetagIppZoneId;
  const originalVignette = env.site.monetagVignetteZoneId;
  env.site.monetagIppZoneId = '12488493';
  env.site.monetagVignetteZoneId = '12488500';
  const ads = (html) => html.includes('/monetag-ipp.js') || html.includes('/monetag-vignette.js');
  assert.equal(ads(await (await fetch(`${base}/`)).text()), false, 'trang chủ sạch quảng cáo');
  assert.equal(ads(await (await fetch(`${base}/about`)).text()), false, 'trang giới thiệu sạch quảng cáo');
  assert.equal(ads(await (await fetch(`${base}/free?product=pc-cleanup-free`)).text()), true, '/free có quảng cáo');
  assert.equal(ads(await (await fetch(`${base}/product/pc-cleanup-free`)).text()), true, 'sản phẩm free có quảng cáo');
  assert.equal(ads(await (await fetch(`${base}/product/pc-cleanup`)).text()), false, 'sản phẩm trả phí không có');
  assert.equal(ads(await (await fetch(`${base}/blog/lam-sach-pc`)).text()), true, 'blog liên quan sản phẩm free có quảng cáo');
  assert.equal(ads(await (await fetch(`${base}/blog/ramcleaner-personal`)).text()), false, 'blog sản phẩm trả phí không có');
  assert.equal(ads(await (await fetch(`${base}/blog`)).text()), false, 'trang index blog không có');
  env.site.monetagIppZoneId = originalIpp;
  env.site.monetagVignetteZoneId = originalVignette;
});

test('trang chủ vi có promo, trang chủ en và trang sản phẩm trả phí không có', async () => {
  const home = await (await fetch(`${base}/`)).text();
  assert.match(home, /Bé làm toán lớp 1/);
  const promoAt = home.indexOf('Bé làm toán lớp 1');
  const productsAt = home.indexOf('id="products"');
  assert.ok(promoAt > 0 && productsAt > 0 && promoAt < productsAt,
    'promo phải nằm TRÊN mục sản phẩm (đầu trang catalog), không chôn ở cuối trang trên footer');
  const en = await (await fetch(`${base}/en/`)).text();
  assert.ok(!en.includes('Bé làm toán lớp 1'), 'bản /en/ không quảng bá app tiếng Việt');
  const paid = await (await fetch(`${base}/product/pc-cleanup`)).text();
  assert.ok(!paid.includes('Bé làm toán lớp 1'), 'trang sản phẩm trả phí không mang promo');
});
