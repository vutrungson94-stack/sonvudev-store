// The owner's own child math app is promoted on the Vietnamese homepage only:
// the app teaches the Vietnamese grade-1 curriculum, so other languages are not
// its audience. It must stay a first-party block (no ad script, no external
// request) and must never leak onto a paid product page.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';

const { renderAppPromo } = await import('../src/pages.js');
const { createApp } = await import('../src/app.js');
const server = (await createApp()).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(async () => { await new Promise((resolve) => server.close(resolve)); });

test('promo app hiện ở bản vi, ẩn ở bản dịch khác', () => {
  const vi = renderAppPromo('vi');
  assert.match(vi, /Bé làm toán lớp 1/);
  assert.match(vi, /\/img\/apps\/lamtoanlop1-screen\.jpg/, 'ảnh chụp màn hình app thật trong khung điện thoại');
  assert.match(vi, /app-promo-phone/, 'khung điện thoại chứa screenshot');
  assert.match(vi, /Thể loại/, 'có dòng thông tin thể loại');
  assert.match(vi, /Ngày phát hành/, 'có dòng thông tin ngày phát hành');
  assert.match(vi, /class="wrap app-promo"/, 'khung promo phải nằm trong .wrap như mọi section khác của trang');
  assert.ok(!/style=/.test(vi), 'không inline style: khung/icon do styles.css quyết');
  assert.ok(!/https?:\/\//.test(vi), 'không kéo tài nguyên bên ngoài');
  assert.equal(renderAppPromo('en'), '', 'bản en không có promo');
  assert.equal(renderAppPromo('de'), '');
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
