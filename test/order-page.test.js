import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDom, runScript, El } from './helpers/dom.mjs';
// The shop's test environment, applied before anything imports src/ — config.js
// reads the environment once at load, so this has to come first and has to be
// complete. See helpers/env.mjs for what a missing entry used to cost.
import './helpers/env.mjs';

// The order page is the only place a buyer who lost the session can come back
// to, and it is the page most likely to be open on a bad connection. These
// tests drive the real file against a stubbed DOM so the retry and offline paths
// cannot rot unnoticed.

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, 'public', p), 'utf8');
// Server-side files live outside public/. read() above is deliberately scoped to
// the browser layer, so these go through their own path rather than through a
// ".." in a test string that quietly stops working when the file moves.
const readSrc = (p) => fs.readFileSync(path.join(root, 'src', p), 'utf8');

const IDS = ['order-title', 'order-lead', 'order-body'];

const order = (overrides = {}) => ({
  id: 'SVD-TEST', status: 'pending_transfer', amount: 99000, currency: 'VND',
  customerEmail: 'buyer@example.com', createdAt: new Date().toISOString(),
  items: [{ name: 'Sản phẩm A', version: '1.0.0' }], ...overrides,
});

/**
 * Boots public/order.js. `respond` decides what the network returns, and
 * `offline` makes fetch reject the way a dropped connection does.
 *
 * i18n.js is loaded first and into the same sandbox, because the page reads every
 * string from it. Loading only order.js would leave the dictionary out of the
 * test and prove nothing about the copy a buyer actually reads — including the
 * English half, which is the whole reason the page uses one.
 */
async function boot({ respond, offline = false, lang = 'vi-VN', state = { id: 'SVD-TEST', token: 'tok-123' } } = {}) {
  const { document, nodes } = createDom(IDS);
  const extra = new Set(['order-download', 'order-refresh', 'order-countdown', 'order-card']);
  const base = document.getElementById.bind(document);
  document.getElementById = (id) => base(id) || (extra.has(id) ? new El('div', id) : null);
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET' });
    if (offline) throw new TypeError('Failed to fetch');
    return respond(String(url), options);
  };
  const sessionStorage = {
    _v: state ? { sonvudev_order: JSON.stringify(state) } : {},
    getItem(k) { return this._v[k] ?? null; },
    setItem(k, v) { this._v[k] = String(v); },
    removeItem(k) { delete this._v[k]; },
  };
  // The browser's language picks the starting side of the switch, exactly as it
  // does for a real buyer whose OS is set to English.
  const navigator = { language: lang, clipboard: { writeText: async () => {} } };
  const run = await runScript(`${read('i18n.js')}\n${read('order-client.js')}\n${read('order.js')}`, {
    document, window: {}, fetch, sessionStorage, navigator, location: { href: '' },
  });
  // Recovery costs extra round trips: read the order, ask PayPal to capture,
  // then read the order again. Draining more than the usual two ticks is what
  // lets that chain settle before anything is asserted.
  for (let i = 0; i < 6; i += 1) await new Promise((r) => setTimeout(r, 0));
  return { run, nodes, calls, document };
}

const json = (payload, ok = true) => async () => ({ ok, status: ok ? 200 : 500, json: async () => payload });

test('order.js chạy không lỗi', async () => {
  const { run } = await boot({ respond: json({ order: order(), payment: null }) });
  assert.deepEqual(run.errors, [], `order.js nem loi: ${run.errors.join(' | ')}`);
});

test('chưa có session thì hướng người dùng sang trang tra cứu', async () => {
  const { run, nodes } = await boot({ respond: json({ order: order() }), state: null });
  assert.deepEqual(run.errors, []);
  assert.ok(nodes.get('order-body').innerHTML.includes('/lookup'), 'phai huong sang trang tra cuu');
});

test('đơn chưa thanh toán: nút tải hiện nhưng bị khoá', async () => {
  const { nodes } = await boot({ respond: json({ order: order(), payment: null }) });
  const html = nodes.get('order-body').innerHTML;
  assert.ok(html.includes('order-download'), 'nut tai phai luon co mat');
  assert.ok(html.includes('disabled'), 'chua thanh toan thi nut tai phai khoa');
  assert.ok(html.includes('Đơn hàng đã hủy') === false, 'trang thai don phai dung');
});

test('đơn đã thanh toán: chỉ còn nút tải, không còn nút kiểm tra', async () => {
  const { nodes } = await boot({ respond: json({ order: order({ status: 'paid' }) }) });
  const html = nodes.get('order-body').innerHTML;
  assert.ok(html.includes('id="order-download"'), 'phai có nút tải');
  assert.ok(!/id="order-download"[^>]*disabled/.test(html), 'đã thanh toán thì nút tải phải mở');
  // Once the money is in, polling for a status that can no longer change is just
  // battery drain on a phone.
  assert.ok(!html.includes('order-refresh'), 'đơn đã thanh toán thì không cần nút kiểm tra');
});

test('đơn đã giao: báo hoàn tất và khoá lại nút tải', async () => {
  const { nodes } = await boot({ respond: json({ order: order({ status: 'pending', deliveredAt: new Date().toISOString() }) }) });
  assert.equal(nodes.get('order-lead').textContent, 'Đã hoàn tất');
  const html = nodes.get('order-body').innerHTML;
  assert.ok(/id="order-download"[^>]*disabled/.test(html), 'đơn đã giao thì khoá nút tải lại');
});

test('đơn đã hủy: giải thích lý do và không hiện QR', async () => {
  const { nodes } = await boot({
    respond: json({ order: order({ status: 'cancelled' }), expiresAt: null, serverTime: new Date().toISOString(), payment: { channels: [{ id: 'bank', label: 'Ngân hàng', account: '123', amount: 99000, currency: 'VND', transferNote: 'SVD' }] } }),
  });
  const html = nodes.get('order-body').innerHTML;
  assert.ok(html.includes('đã bị hủy'), 'phai giải thích là đơn bị hủy');
  assert.ok(!html.includes('123'), 'đơn hủy thì không hiện thông tin chuyển khoản nữa');
});

test('mất kết nối: không báo lỗi, giữ nội dung và thử lại', async () => {
  const { run, nodes } = await boot({ respond: json({ order: order() }), offline: true });
  assert.deepEqual(run.errors, [], 'offline không được ném lỗi');
  assert.ok(nodes.get('order-body').innerHTML.includes('Mất kết nối'), 'phải báo mất kết nối');
  assert.equal(nodes.get('order-body').innerHTML.includes('Sản phẩm A'), false, 'chưa có dữ liệu thì không được bịa nội dung');
});

test('bấm nút tải thì gọi delivered để đóng đơn', async () => {
  const { document, nodes } = createDom(IDS);
  const button = new El('button', 'order-download');
  const extra = new Set(['order-refresh', 'order-countdown']);
  const base = document.getElementById.bind(document);
  document.getElementById = (id) => base(id) || (id === 'order-download' ? button : extra.has(id) ? new El('div', id) : null);
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET' });
    if (String(url).includes('/download')) return { ok: true, status: 200, json: async () => ({ url: 'https://r2.example/file.zip' }) };
    return { ok: true, status: 200, json: async () => ({ order: order({ status: 'paid' }) }) };
  };
  const run = await runScript(`${read('i18n.js')}\n${read('order-client.js')}\n${read('order.js')}`, {
    document, window: {}, fetch, location: { href: '' }, navigator: { language: 'vi-VN' },
    sessionStorage: { getItem: () => JSON.stringify({ id: 'SVD-TEST', token: 'tok-123' }), setItem() {}, removeItem() {} },
  });
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(run.errors, []);
  const listeners = button.listeners.click || [];
  assert.equal(listeners.length, 1, 'phải gắn sự kiện click vào nút tải');
  await listeners[0]();
  assert.ok(calls.some((c) => c.url.endsWith('/download')), 'phải xin link tải');
  assert.ok(calls.some((c) => c.url.endsWith('/delivered') && c.method === 'POST'), 'phải báo đã giao để đóng đơn');
});

test('server trả 404 thì xoá session và không poll lại vô hạn', async () => {
  const { run, nodes, calls } = await boot({ respond: json({ error: 'Không tìm thấy đơn hàng' }, false) });
  assert.deepEqual(run.errors, []);
  assert.ok(nodes.get('order-body').innerHTML.includes('/lookup'), 'phai dua nguoi dung sang tra cuu');
  assert.equal(calls.length, 1, 'đơn không tồn tại thì không poll lại');
});

test('đơn PayPal chưa xác nhận: tự thử capture lại để cứu ca mất nguồn', async () => {
  // State is held by the stub, not hard-coded, because the page re-reads the
  // order after a successful capture and the answer has to have changed.
  let status = 'pending_transfer';
  const { nodes, calls } = await boot({
    respond: async (url) => {
      if (url.includes('/capture')) { status = 'paid'; return { ok: true, status: 200, json: async () => ({ order: order({ status }) }) }; }
      return { ok: true, status: 200, json: async () => ({ order: order({ status, paymentProvider: 'paypal', providerOrderId: 'PP-1' }), payment: null }) };
    },
  });
  // A phone that died after approving but before the capture finished leaves the
  // money taken and the order pending. Opening the order page must clear it.
  assert.ok(calls.some((c) => c.url.includes('/capture')), 'phải thử capture lại khi mở trang đơn PayPal');
  assert.ok(!/id="order-download"[^>]*disabled/.test(nodes.get('order-body').innerHTML), 'capture thành công thì nút tải phải mở');
  assert.equal(calls.filter((c) => c.url.includes('/capture')).length, 1, 'chỉ thử capture một lần, không lặp');
});

test('server cứ trả chưa thanh toán thì không lặp capture vô hạn', async () => {
  const { calls } = await boot({
    respond: async (url) => {
      if (url.includes('/capture')) return { ok: true, status: 200, json: async () => ({ order: order({ status: 'paid' }) }) };
      // A server that never reports the capture back must not turn the recovery
      // into a request loop against PayPal.
      return { ok: true, status: 200, json: async () => ({ order: order({ status: 'pending_transfer', paymentProvider: 'paypal', providerOrderId: 'PP-1' }), payment: null }) };
    },
  });
  assert.equal(calls.filter((c) => c.url.includes('/capture')).length, 1);
});

test('đơn PayPal chưa duyệt: không gọi capture vô ích', async () => {
  const { calls } = await boot({ respond: json({ order: order({ paymentProvider: 'paypal', providerOrderId: null }), payment: null }) });
  assert.equal(calls.some((c) => c.url.includes('/capture')), false, 'chưa có providerOrderId thì không có gì để capture');
});

test('đơn chuyển khoản không gọi capture của PayPal', async () => {
  const { calls } = await boot({ respond: json({ order: order(), payment: null }) });
  assert.equal(calls.some((c) => c.url.includes('/capture')), false, 'đơn nội địa không được gọi PayPal');
});

test('trang đơn luôn chỉ đường cứu đơn, kể cả khi đã thanh toán', async () => {
  const { nodes } = await boot({ respond: json({ order: order({ status: 'paid' }) }) });
  const html = nodes.get('order-body').innerHTML;
  // A device that dies has no session to fall back on, so the recovery route has
  // to be visible before the buyer needs it, not after.
  assert.ok(html.includes('Tra cứu đơn hàng'), 'phải có lối tra cứu');
  assert.ok(html.includes('/lookup?order=SVD-TEST'), 'mã đơn phải đi kèm link để khỏi phải gõ tay');
  assert.ok(html.includes('Mất mạng'), 'phải nói rõ khi nào dùng đường này');
});

test('đơn đã giao vẫn còn lối tra cứu', async () => {
  const { nodes } = await boot({ respond: json({ order: order({ status: 'pending', deliveredAt: new Date().toISOString() }) }) });
  assert.ok(nodes.get('order-body').innerHTML.includes('/lookup?order=SVD-TEST'));
});

test('đếm ngược theo đồng hồ server chứ không tin đồng hồ máy', async () => {
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  const { nodes } = await boot({
    respond: json({ order: order(), expiresAt, serverTime: new Date(Date.now() + 10 * 60 * 1000).toISOString() }),
  });
  // The device clock reads ten minutes behind, so counting from the device would
  // show 2:10:00 and promise a buyer half an hour of time that is not theirs.
  // Counting from the server must show 1:50:00.
  const shown = nodes.get('order-body').innerHTML.match(/Còn (\d{1,2}:\d{2}:\d{2})/);
  assert.ok(shown, 'phai có đồng hồ đếm ngược');
  const [h, m, s] = shown[1].split(':').map(Number);
  const seconds = h * 3600 + m * 60 + s;
  assert.ok(Math.abs(seconds - (2 * 3600 - 10 * 60)) < 2, `phải đếm theo đồng hồ server, thấy ${shown[1]}`);
});

test('hết hạn thì đồng hồ chuyển sang trạng thái hết hạn', async () => {
  const { nodes } = await boot({
    respond: json({ order: order(), expiresAt: new Date(Date.now() - 60 * 1000).toISOString(), serverTime: new Date().toISOString() }),
  });
  const html = nodes.get('order-body').innerHTML;
  assert.ok(html.includes('is-over'), 'hết hạn phải đổi màu cảnh báo');
  assert.ok(html.includes('hết thời gian thanh toán'), 'phải giải thích sắp bị hủy');
});

// The page a buyer reaches after paying by PayPal, and the reason all of the
// above moved into the dictionary. These boot the same file with an English
// browser: every assertion is that Vietnamese is gone, not merely that something
// appeared, because a half-translated recovery page is worse than an untranslated
// one.
test('trang đơn hàng theo ngôn ngữ trình duyệt', async () => {
  const vi = await boot({ lang: 'vi-VN', respond: json({ order: order({ status: 'pending_transfer' }), payment: null }) });
  const en = await boot({ lang: 'en-US', respond: json({ order: order({ status: 'pending_transfer' }), payment: null }) });
  const html = (run) => String(run.nodes.get('order-body').innerHTML);
  const lead = (run) => String(run.nodes.get('order-lead').textContent);
  const title = (run) => String(run.nodes.get('order-title').textContent);

  assert.deepEqual(en.run.errors, [], `tieng Anh khong nem loi: ${en.run.errors.join(' | ')}`);
  assert.match(title(vi), /^Đơn SVD-TEST$/);
  assert.equal(title(en), 'Order SVD-TEST', 'tieu de phai doi ngon ngu');
  assert.equal(lead(vi), 'Đang chờ chuyển khoản');
  assert.equal(lead(en), 'Awaiting bank transfer');
  for (const key of ['Sản phẩm', 'Số tiền', 'Trạng thái', 'Thời điểm']) assert.ok(html(vi).includes(key), `tieng Viet thieu "${key}"`);
  for (const key of ['Product', 'Amount', 'Status', 'Created']) {
    assert.ok(html(en).includes(key), `tieng Anh thieu "${key}"`);
  }
  // Only the interface is compared. The product name in the fixture is the
  // buyer's own Vietnamese data, which is correct to leave alone.
  for (const leftover of ['Số tiền', 'Trạng thái', 'Thời điểm', 'Thanh toán thành công để mở nút tải']) {
    assert.ok(!html(en).includes(leftover), `tieng Anh con chu tieng Viet: "${leftover}"`);
  }
  assert.ok(html(en).includes('Pay to unlock the download'));
  assert.ok(html(vi).includes('Thanh toán thành công để mở nút tải'));
});

test('số tiền theo currency, không theo ngôn ngữ của trang', async () => {
  const vi = await boot({ lang: 'vi-VN', respond: json({ order: order({ amount: 249000 }), payment: null }) });
  const en = await boot({ lang: 'en-US', respond: json({ order: order({ amount: 249000 }), payment: null }) });
  // The amount follows the currency, not the page language. A VND price is
  // grouped the Vietnamese way on every screen — the same way the server
  // writes it on the product page and the receipt email writes it — because
  // an English page showing "249,000" beside a receipt that says "249.000"
  // is a discrepancy that reads as being overcharged.
  assert.ok(/249\.000[\s\u00A0]₫/.test(String(vi.nodes.get('order-body').innerHTML)), 'tieng Viet tach ngan cach bang cham');
  assert.ok(/249\.000[\s\u00A0]₫/.test(String(en.nodes.get('order-body').innerHTML)), 'VND tach ngan cach bang cham tren ca trang tieng Anh — tien theo currency');
  // And a USD amount wears its dollar sign on every screen, the Vietnamese
  // page included, because that is the rail it is charged on.
  const usd = await boot({ lang: 'vi-VN', respond: json({ order: order({ amount: 381, currency: 'USD' }), payment: null }) });
  assert.ok(String(usd.nodes.get('order-body').innerHTML).includes('$381.00'), 'USD phai co dau dollar tren trang tieng Viet nhu tren hoa don');
});

test('mọi trang đơn hàng đều dùng chung một bộ nhãn trạng thái', () => {
  const source = read('order.js');
  const app = read('app.js') + '\n' + read('checkout.js');
  // Two copies of this map had already drifted: the same order read as awaiting
  // payment in one place and awaiting a bank transfer in the other. Then the two
  // copies of the *hint* drifted the same way, and worse: the checkout modal knew
  // five states and the order page knew ten, so a refunded order or an
  // unconfirmed PayPal capture read as a bland "awaiting payment" in one and as
  // the truth in the other. Both are now one table in format.js, which every page
  // loads — the admin panel, which does not load the dictionary at all.
  assert.ok(!/const statusLabels\s*=/.test(source), 'order.js không được tự định nghĩa nhãn trạng thái');
  assert.ok(!/const labels\s*=\s*\{\s*pending/.test(app), 'app.js không được tự định nghĩa nhãn trạng thái');
  for (const [name, file] of [['order.js', source], ['app.js', app]]) {
    // Neither page may reason about order state on its own. The word is
    // orderHint, not status(), because the sentence a buyer reads has to come
    // from the same place on both screens.
    assert.ok(/I18N\.orderHint\(/.test(file), `${name} phai dung ham trang thai chung`);
    assert.ok(!/function orderHint\s*\(/.test(file), `${name} khong duoc tu viet lai cau hinh trang thai don`);
    // Aliasing the shared helper is the point. Writing a second implementation is
    // the thing this check exists to stop, so the test looks for the escaping and
    // the formatter rather than for the name.
    const escLine = file.split(/\r?\n/).find((l) => /^\s*const esc\s*=/.test(l)) || '';
    assert.ok(!/\.replace\(/.test(escLine), `${name} khong duoc tu viet lai ham escape`);
    const moneyLine = file.split(/\r?\n/).find((l) => /^\s*const money\s*=/.test(l)) || '';
    assert.ok(!/Intl\.NumberFormat/.test(moneyLine), `${name} không được gọi định dạng số tiền bằng ngôn ngữ của người bán`);
  }
  // One copy of the logic, not two aliases of two copies.
  const i18n = read('i18n.js');
  assert.ok((i18n.match(/orderHint\s*\(/g) || []).length >= 1, 'i18n.js phai dinh nghia ham orderHint');
});

test('phi bản đơn dùng chung một nơi: khoá, khởi động, và báo đã nhận file', () => {
  // Three pages do the same two things after a payment and each wrote its own
  // copy. The sessionStorage key was a brand literal in three files; the
  // "is this order finished" predicate was in two; and the download-then-confirm
  // pair was in three.
  //
  // The pair is the expensive one. POST /delivered is what resets the order so a
  // second download is possible and what stops the same file being handed over
  // twice, so a copy that misses it is an order a buyer can never download again,
  // and a copy that sends it twice resets an order mid-delivery. The predicate is
  // subtler: delivering deliberately resets the status to pending, so a rule
  // written from `status` alone would call a freshly paid order closed.
  const client = read('order-client.js');
  assert.match(client, /isClosed:/, 'order-client.js phai so sanh trang thai don');
  assert.match(client, /markDelivered:/, 'order-client.js phai bao da nhan file');
  assert.match(client, /deliveredAt/, 'quản đơn phải đọc deliveredAt, không chỉ status');

  for (const name of ['order.js', 'app.js', 'paypal-return.js', 'lookup.js']) {
    const file = name === 'app.js' ? read(name) + '\n' + read('checkout.js') : read(name);
    // The key, once, and never as a literal in a page.
    assert.ok(!/sessionStorage\.(setItem|getItem|removeItem)\(\s*['"]sonvudev_order/.test(file), `${name} khong duoc tu ghi khoa session`);
    assert.ok(!/sonvudev_order/.test(file), `${name} khong duoc chua ten khoa session`);
    // The predicate, once.
    assert.ok(!/deliveredAt\)\s*&&\s*\w+\.status\s*!==/.test(file), `${name} khong duoc tu viet lai quy tac "don da xong"`);
    assert.ok(!/deliveredAt\s*&&\s*!?\w*\.?status/.test(file), `${name} khong duoc suy trang thai don tu deliveredAt va status`);

    const needsOrderClient = ['order.js', 'app.js', 'paypal-return.js', 'lookup.js'];
    if (needsOrderClient.includes(name)) {
      assert.ok(/window\.OrderClient\./.test(file), `${name} phai dung phien ban chung`);
    }
    // The confirmation call, once.
    assert.ok(!/\/delivered['"`]/.test(file), `${name} khong duoc tu goi /delivered`);
  }

  // And the shared script is actually loaded by every page that needs it, or the
  // shared helpers are undefined at runtime and nothing here would say so.
  for (const page of ['index.html', 'order.html', 'lookup.html', 'paypal-return.html']) {
    // Absolute paths required for locale-prefixed routes (/en/, /de/…).
    assert.match(read(page), /<script[^>]*src="\/order-client\.js"><\/script>/, `${page} phai nap order-client.js`);
  }
  assert.ok(!read('404.html').includes('order-client.js'), '404.html khong dung phien ban don, khong nen nap');
});

// A clock told in two places is two chances to tell a buyer two different amounts
// of time to pay. The modal and the order page each had their own remaining-ms
// calculation, zero padding and HH:MM:SS formatting, which is exactly the class of
// drift the hint checks above were written for.
test('đếm ngược chỉ có một cách tính, và đo theo đồng hồ của máy chủ', () => {
  const files = [['order.js', read('order.js')], ['app.js', read('app.js') + '\n' + read('checkout.js')]];
  for (const [name, file] of files) {
    assert.ok(/I18N\.clock\(/.test(file), `${name} phai dung bo dem nguoc chung`);
    // Narrow on the clock's own padding, not padStart in general: the product
    // count is padded to two digits for display and has nothing to do with time.
    assert.ok(!/pad\(n\)\s*=>?\s*String\(n\)\.padStart\(2/.test(file) && !/String\(n\)\.padStart\(2/.test(file), `${name} khong duoc tu viet lai cach dem gio`);
    assert.ok(!/const (formatDuration|formatLeft)\s*=/.test(file), `${name} khong duoc tu dinh nghia dinh dang gio`);
  }
  const i18n = read('i18n.js');
  assert.ok(/clock\(deadline, serverTime\)/.test(i18n), 'i18n.js phai cung cap ham clock');
  assert.ok(/new Date\(serverTime\)\.getTime\(\) - Date\.now\(\)/.test(i18n), 'phai bu chenh lech dong ho cua may chu');
});

// The escape helper and the money formatter were each written out twice in the
// server, byte for byte identical. The reason two identical copies are dangerous
// is not that today's copy is wrong: it is that the page a crawler reads and the
// email a buyer reads are the same sentence, and the day one of them is extended
// nothing stops the other disagreeing about what counts as escaped.
test('escape và định dạng tiền chỉ có một bản ở phía máy chủ', () => {
  const format = readSrc('format.js');
  assert.ok(/export const esc\s*=/.test(format), 'format.js phai xuat esc');
  assert.ok(/export const money\s*=/.test(format), 'format.js phai xuat money');
  for (const [name, file] of [['pages.js', readSrc('pages.js')], ['notify.js', readSrc('notify.js')]]) {
    assert.ok(/from "\.\/format\.js"/.test(file), `${name} phai import tu format.js`);
    assert.ok(!/&\quot;/.test(file), `${name} khong duoc tu viet lai bang escape`);
    assert.ok(!/Intl\.NumberFormat/.test(file), `${name} không được gọi định dạng số tiền bằng ngôn ngữ của người bán`);
  }
});

test('trang đơn hàng đọc ngôn ngữ đã chọn ở trang chủ, không có nút riêng', () => {
  const html = read('order.html');
  // The buyer picks a language once, on the homepage. This page reads that choice
  // before it paints, so a control here would be a duplicate of a decision already
  // made — and the one screen where a buyer is watching a clock and a price.
  assert.ok(!/data-lang-switch|data-lang-toggle/.test(html), 'trang đơn hàng không có nút đổi ngôn ngữ riêng');
  // Absolute path required for locale-prefixed routes.
  assert.match(html, /src="\/i18n\.js"/, 'trang đơn hàng phải nạp từ điển để đọc lựa chọn đã lưu');
  const order = read('order.js');
  assert.ok(/I18N\.onChange\(\(\)=>render\(\)\)/.test(order), 'doi ngon ngu thi ve tu dung loi chu khong doi chu');
});

const reviewItem = { name: 'Sản phẩm A', version: '1.0.0', productId: 'prod-1' };
const delivered = (overrides = {}) => order({
  status: 'pending', deliveredAt: new Date().toISOString(), paidAt: null,
  paidCount: 1, paidAmount: 99000, items: [reviewItem], ...overrides,
});
const existingReview = [{ productId: 'prod-1', body: 'Câu cảm nhận thật dài hơn hai mươi ký tự.', authorName: 'An', createdAt: new Date().toISOString() }];

test('đơn đã giao và đã thu tiền vẫn hiện ô viết cảm nhận sau khi trạng thái reset về pending', async () => {
  const { run, nodes } = await boot({ respond: json({ order: delivered() }) });
  assert.deepEqual(run.errors, []);
  const html = String(nodes.get('order-body').innerHTML);
  assert.ok(html.includes('review-box'), 'ô cảm nhận phải hiện sau khi đã giao file');
  assert.ok(html.includes('id="review-body"') && html.includes('id="review-send"'));
  assert.ok(!html.includes('review-done'), 'chưa viết thì không hiện trạng thái đã đánh giá');
});

test('ô cảm nhận ẩn khi chưa trả tiền, chưa giao file, hoặc đơn đã hoàn tiền', async () => {
  const unpaid = await boot({ respond: json({ order: order({ status: 'pending', deliveredAt: new Date().toISOString(), items: [reviewItem] }) }) });
  const undelivered = await boot({ respond: json({ order: order({ status: 'paid', items: [reviewItem] }) }) });
  const refunded = await boot({ respond: json({ order: delivered({ status: 'refunded', reviews: existingReview }) }) });
  for (const [name, page] of [['unpaid', unpaid], ['undelivered', undelivered], ['refunded', refunded]]) {
    const html = String(page.nodes.get('order-body').innerHTML);
    assert.ok(!html.includes('review-box'), `${name} không được hiện ô viết cảm nhận`);
    assert.ok(!html.includes('review-done'), `${name} không được hiện trạng thái đã đánh giá`);
  }
});

test('bằng chứng thanh toán qua paidAt hoặc paidAmount cũng đủ mở ô cảm nhận sau khi giao', async () => {
  const viaPaidAt = await boot({ respond: json({ order: delivered({ paidAt: new Date().toISOString(), paidCount: 0, paidAmount: 0 }) }) });
  assert.ok(String(viaPaidAt.nodes.get('order-body').innerHTML).includes('review-box'));
  const viaAmount = await boot({ respond: json({ order: delivered({ paidCount: 0, paidAmount: 99000 }) }) });
  assert.ok(String(viaAmount.nodes.get('order-body').innerHTML).includes('review-box'));
});

test('đơn đã đánh giá ghi rõ trạng thái đã đánh giá, cả tiếng Việt và tiếng Anh, và không còn ô nhập', async () => {
  const reviewed = delivered({ reviews: existingReview });
  const vi = await boot({ lang: 'vi-VN', respond: json({ order: reviewed }) });
  const viHtml = String(vi.nodes.get('order-body').innerHTML);
  assert.ok(viHtml.includes('review-done'), 'phải có trạng thái đã đánh giá');
  assert.ok(viHtml.includes('Đã đánh giá'), 'tiếng Việt phải nói rõ đã đánh giá');
  assert.ok(!viHtml.includes('review-box'), 'đã đánh giá thì không hiện lại ô nhập');

  const en = await boot({ lang: 'en-US', respond: json({ order: reviewed }) });
  const enHtml = String(en.nodes.get('order-body').innerHTML);
  assert.ok(enHtml.includes('Reviewed'), 'tiếng Anh phải nói rõ đã đánh giá');
  assert.ok(!enHtml.includes('Đã đánh giá'), 'tiếng Anh không được lẫn tiếng Việt');
  assert.ok(!enHtml.includes('review-box'));
});

test('đánh giá của sản phẩm khác không đánh dấu sản phẩm này là đã đánh giá', async () => {
  const other = delivered({ reviews: [{ ...existingReview[0], productId: 'prod-other' }] });
  const { nodes } = await boot({ respond: json({ order: other }) });
  const html = String(nodes.get('order-body').innerHTML);
  assert.ok(html.includes('review-box'), 'sản phẩm chưa đánh giá vẫn phải có ô nhập');
  assert.ok(!html.includes('review-done'));
});
