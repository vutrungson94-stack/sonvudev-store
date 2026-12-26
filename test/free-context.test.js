import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

// /free must speak about the product the visitor clicked. Before this, every
// free CTA linked to plain /free, whose hero was hard-coded Spark/USB copy and
// whose form defaulted to Spark — a MouseWheel visitor read a USB page
// (owner report, 2026-12-06).
process.env.NODE_ENV = 'test';
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-free-context-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';
process.env.ADMIN_API_TOKEN = 'test-admin-token';

const { createApp } = await import('../src/app.js');
const { createProduct } = await import('../src/store.js');
const { env } = await import('../src/config.js');
const { renderProductPage } = await import('../src/pages.js');

let server;
let base;
test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  await createProduct({
    slug: 'spark-capacity-tester-pro', name: 'Spark Capacity Tester', status: 'active',
    price: 0, free: true, currency: 'VND', version: '1.0.0',
    shortDescription: 'Kiểm tra dung lượng thật của USB',
    features: ['Năm chế độ test', 'Chứng nhận PASS/FAIL'],
    fileKey: 'products/spark-capacity-tester-pro/1.0.0/test.zip',
    fileName: '1794592131984-TrueCapacityTester-1.5.0-20261114.zip',
    fileSize: 47731837,
    files: ['HDSD.txt', 'README.txt', 'SparkCapacityTester.exe'],
  });
  await createProduct({
    slug: 'mousewheel-vba', name: 'MouseWheel for VBA', status: 'active',
    price: 0, free: true, currency: 'VND', version: '1.0.0',
    shortDescription: 'Bật con lăn chuột cho ListBox, ComboBox, Frame và UserForm trong VBA',
    features: ['Chỉ 1 file .bas, thêm 2 dòng là dùng được', 'Hỗ trợ Office 64-bit và 32-bit'],
    fileKey: 'products/mousewheel-vba/1.0.0/test.zip',
    fileName: 'MouseWheel-for-VBA-v1.0.0.zip',
    fileSize: 68224,
    files: ['MouseWheel-for-VBA-v1.0.0/MouseWheel.bas', 'MouseWheel-for-VBA-v1.0.0/README.md'],
  });
});
test.after(async () => { await closeTest(server, tempDir); });

const get = async (pathname) => {
  const res = await fetch(`${base}${pathname}`);
  assert.equal(res.status, 200, `${pathname} phải trả 200`);
  return res.text();
};

test('meta của /free?product=<slug> mang tên và mô tả của đúng sản phẩm, bản mặc định giữ nguyên magnet', async () => {
  const mouse = await get('/free?product=mousewheel-vba');
  const title = mouse.match(/<title[^>]*>([^<]*)<\/title>/)?.[1] || '';
  assert.match(title, /MouseWheel/i, 'title biến thể MouseWheel phải nói về MouseWheel, không phải USB');
  assert.ok(!title.includes('USB'), `title còn sót nội dung USB của magnet mặc định: ${title}`);
  const og = mouse.match(/property="og:title" content="([^"]+)"/)?.[1] || '';
  assert.match(og, /MouseWheel/i, 'og:title theo sản phẩm');
  const desc = mouse.match(/name="description" content="([^"]+)"/)?.[1] || '';
  assert.ok(!desc.includes('USB'), `meta description còn sót nội dung USB: ${desc}`);

  const plain = await get('/free?product=spark-capacity-tester-pro');
  const sparkTitle = plain.match(/<title[^>]*>([^<]*)<\/title>/)?.[1] || '';
  assert.match(sparkTitle, /USB|Spark/i, 'biến thể Spark vẫn mang title của chính nó');

  const bare = await get('/free');
  const bareTitle = bare.match(/<title[^>]*>([^<]*)<\/title>/)?.[1] || '';
  assert.match(bareTitle, /USB/i, '/free không slug giữ title magnet mặc định');
});

test('/free?product=<slug> hiện hero của đúng sản phẩm đó, và sản phẩm đó dẫn đầu danh sách', async () => {
  const html = await get('/free?product=mousewheel-vba');
  assert.ok(html.includes('<h1>MouseWheel for VBA</h1>'), 'hero phải là MouseWheel, không phải nội dung USB của Spark');
  assert.ok(html.includes('Bật con lăn chuột cho ListBox'), 'lead phải lấy từ mô tả của MouseWheel');
  assert.ok(html.includes('<li>Chỉ 1 file .bas, thêm 2 dòng là dùng được</li>'), 'benefits phải là tính năng của MouseWheel');
  assert.ok(!html.includes('<h1>Kiểm tra dung lượng thật của USB</h1>'), 'không được sót h1 Spark cứng trong template');
  const at = (needle) => html.indexOf(needle);
  assert.ok(at('data-free-product="mousewheel-vba"') > -1, 'danh sách phải đánh dấu sản phẩm đã chọn');
  assert.ok(at('data-free-product="mousewheel-vba"') < at('data-free-product="spark-capacity-tester-pro"'),
    'sản phẩm đã chọn phải đứng đầu danh sách');
  assert.match(html, /href="[^"]*\/free\?product=mousewheel-vba" aria-current="true"/,
    'link tải của sản phẩm đã chọn phải mang aria-current');
  // The closing guide link must follow the selected product too: it used to
  // always return the Spark guide (owner report, 2026-12-06).
  assert.match(html, /href="[^"]*\/blog\/con-lan-chuot-vba"/,
    'link "Xem hướng dẫn kèm theo" phải trỏ bài hướng dẫn MouseWheel');
  assert.ok(!html.includes('/blog/kiem-tra-dung-luong-usb"'),
    'link hướng dẫn của Spark không được xuất hiện khi đã chọn MouseWheel');
});

test('trang /free đặt khối AdSense khi đã cấu hình và phát /ads.txt đúng dòng Google', async () => {
  // Owner decision 2026-12-07 (ADR-0004): affiliate sponsor slots are replaced
  // by Google AdSense. With ADSENSE_CLIENT/ADSENSE_SLOT set, the free page
  // carries one manual unit and the loader script; /ads.txt serves the exact
  // seller line AdSense crawls for authorisation.
  const originalClient = env.site.adsenseClient;
  const originalSlot = env.site.adsenseSlot;
  try {
    env.site.adsenseClient = 'ca-pub-1234567890123456';
    env.site.adsenseSlot = '1234567890';
    const mouse = await get('/free?product=mousewheel-vba');
    assert.equal((mouse.match(/<ins class="adsbygoogle/g) || []).length, 1, 'một ad unit trên trang free');
    assert.ok(mouse.includes('data-ad-client="ca-pub-1234567890123456"'), 'unit mang publisher id');
    assert.ok(mouse.includes('data-ad-slot="1234567890"'), 'unit mang slot id');
    assert.ok(mouse.includes('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1234567890123456'),
      'script AdSense được nạp ở head khi đã cấu hình');
    const csp = (await fetch(`${base}/free?product=mousewheel-vba`)).headers.get('content-security-policy') || '';
    assert.match(csp, /script-src[^;]*https:\/\/fundingchoicesmessages\.google\.com/,
      'CSP phải mở fundingchoicesmessages.google.com cho script consent của Google');
    assert.match(csp, /frame-src[^;]*https:\/\/fundingchoicesmessages\.google\.com/,
      'khung consent của Google cũng phải được mở ở frame-src');
    assert.ok(!mouse.includes('class="sponsor-card-title"'), 'không còn card affiliate nào (CSS thuần nhắc tên class nên kiểm tra phần tử đã render)');
    assert.ok(!mouse.includes('s.shopee.vn'), 'không còn link affiliate Shopee');
    const spark = await get('/free?product=spark-capacity-tester-pro');
    assert.equal((spark.match(/<ins class="adsbygoogle/g) || []).length, 1, 'trang free của Spark cũng đặt đúng một unit');
    const adsTxt = await (await fetch(`${base}/ads.txt`)).text();
    assert.equal(adsTxt.trim(), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
      'ads.txt phải khớp byte-for-byte dòng Google hiển thị trong dashboard (đuôi sai là xác minh trượt)');
    const appAdsTxt = await (await fetch(`${base}/app-ads.txt`)).text();
    assert.equal(appAdsTxt.trim(), 'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0',
      'app-ads.txt (AdMob) cùng publisher id và cùng định dạng dòng');
  } finally {
    env.site.adsenseClient = originalClient;
    env.site.adsenseSlot = originalSlot;
  }
  // Negative control: with no publisher id the consent host must not be opened.
  const strict = (await fetch(`${base}/free`)).headers.get('content-security-policy') || '';
  assert.ok(!strict.includes('fundingchoicesmessages.google.com'),
    'chưa cấu hình AdSense thì CSP không được mở host consent');
});

test('trang trả phí không nạp script AdSense dù đã cấu hình (loader cũng cấm, không chỉ unit)', async () => {
  // Regression (live audit 2026-12-11): the library tag rode into paid product
  // pages because the product renderer included adsenseMeta() unconditionally;
  // with Auto Ads enabled in the dashboard that can place ads beside the buy
  // card. Paid pages must carry neither the unit nor the loader script.
  const originalClient = env.site.adsenseClient;
  const originalSlot = env.site.adsenseSlot;
  try {
    env.site.adsenseClient = 'ca-pub-1234567890123456';
    env.site.adsenseSlot = '1234567890';
    await createProduct({
      slug: 'paid-adsense-probe', name: 'Paid Adsense Probe', status: 'active',
      price: 99000, currency: 'VND', version: '1.0.0',
      shortDescription: 'Paid fixture for the AdSense loader gate',
      features: ['Fixture only'],
      fileKey: 'products/paid-adsense-probe/1.0.0/test.zip',
    });
    const paid = await get('/product/paid-adsense-probe');
    assert.ok(!paid.includes('pagead2.googlesyndication.com'),
      'trang trả phí không được nạp thư viện AdSense');
    assert.equal((paid.match(/<ins class="adsbygoogle/g) || []).length, 0,
      'trang trả phí không có ad unit');
  } finally {
    env.site.adsenseClient = originalClient;
    env.site.adsenseSlot = originalSlot;
  }
});

test('/go chỉ redirect tới URL sponsor đã cấu hình, URL lạ bị 404 và click được ghi log', async () => {
  const original = env.sponsors;
  try {
    env.sponsors = [
      { name: 'Mouse Official', url: 'https://mouse.example/official', tagline: 'Mouse', context: 'official', slug: 'mousewheel-vba' },
    ];
    const ok = await fetch(`${base}/go?u=${encodeURIComponent('https://mouse.example/official')}&s=mousewheel-vba`, { redirect: 'manual' });
    assert.equal(ok.status, 302, 'URL sponsor đã cấu hình phải redirect 302');
    assert.equal(ok.headers.get('location'), 'https://mouse.example/official');
    const bad = await fetch(`${base}/go?u=${encodeURIComponent('https://evil.example/phish')}`, { redirect: 'manual' });
    assert.equal(bad.status, 404, 'URL ngoài cấu hình không được redirect (không phải open redirect)');
    const log = await fs.readFile(path.join(tempDir, 'data', 'sponsor-clicks.jsonl'), 'utf8');
    assert.ok(log.includes('https://mouse.example/official'), 'click hợp lệ phải được ghi vào sponsor-clicks.jsonl');
    assert.ok(!log.includes('evil.example'), 'click bị từ chối không được ghi như click hợp lệ');
  } finally {
    env.sponsors = original;
  }
});

test('/free?product=<slug> hiện bảng chi tiết gói tải cho sản phẩm miễn phí, kèm nút tới form', async () => {
  const html = await get('/free?product=mousewheel-vba');
  const widget = html.match(/<details class="release-preview">[\s\S]*?<\/details>/)?.[0] || '';
  assert.ok(widget, '/free?product=… phải có khung chi tiết gói tải như trang sản phẩm');
  assert.ok(widget.includes('MouseWheel-for-VBA-v1.0.0.zip'), 'phải hiện tên file nén');
  assert.ok(widget.includes('MouseWheel-for-VBA-v1.0.0/MouseWheel.bas'), 'phải liệt kê danh sách file trong gói');
  assert.ok(widget.includes('href="#free-form"'), 'nút tải phải nhảy tới form email trên trang');
  assert.ok(html.indexOf(widget) < html.indexOf('id="free-form"'), 'bảng chi tiết nằm trước form để đọc trước khi tải');

  const en = await get('/en/free?product=mousewheel-vba');
  const enWidget = en.match(/<details class="release-preview">[\s\S]*?<\/details>/)?.[0] || '';
  // Owner 23/12: the disclosure is icon-only; the hover hint lives in the
  // title attribute and is swapped on toggle by view-nav.js.
  assert.match(widget, /class="rp-toggle" data-expand="Xem file" data-collapse="Thu gọn" title="Xem file"/, 'hint thu gọn là Xem file');
  assert.match(enWidget, /data-expand="View files" data-collapse="Collapse"/, 'hint theo ngôn ngữ của trang');
  assert.match(widget, /class="rp-toggle"[\s\S]*?<svg[^>]*stroke-width="1\.6"/,
    'mũi tên tay nắm mảnh (1.6px), không phải mũi tên dày');
  // Owner 26/12: the disclosure is a centered handle under the card, not an
  // item in the action row; it stays inside <summary> so the native toggle
  // works with no JavaScript, and comes after chip + download in the markup.
  const head = widget.match(/<summary class="rp-head">[\s\S]*?<\/summary>/)?.[0] || '';
  assert.ok(head.includes('class="rp-toggle"'), 'tay nắm vẫn nằm trong summary để bấm mở không cần JS');
  assert.ok(head.indexOf('class="rp-toggle"') > head.indexOf('class="rp-download"'),
    'tay nắm đứng sau nút tải và chip (đặt dưới đáy khung)');
  assert.ok(head.indexOf('class="rp-download"') > head.indexOf('class="rp-size"'),
    'chip dung lượng đứng trước nút tải');
  assert.match(widget, /class="rp-download[^"]*"[^>]*>[\s\S]*?<span>Tải ngay<\/span>/, 'nút tải/mua dùng chung nhãn Tải ngay');
  assert.match(enWidget, /<span>Download now<\/span>/, 'nhãn tiếng Anh của nút tải');
  const nav = await fs.readFile(path.join(process.cwd(), 'public', 'view-nav.js'), 'utf8');
  assert.match(nav, /details\.addEventListener\('toggle', setHint\)/, 'hint phải đổi theo trạng thái mở/thu gọn');
  const css = await fs.readFile(path.join(process.cwd(), 'public', 'styles.css'), 'utf8');
  assert.match(css, /\.release-preview \.rp-toggle\{position:absolute;left:50%;bottom:-13px;transform:translateX\(-50%\)/,
    'tay nắm căn giữa dưới đáy khung');
  assert.match(css, /\.release-preview\[open\] \.rp-toggle svg\{transform:rotate\(180deg\)\}/, 'mũi tên lật lên khi mở');
  assert.match(css, /\.release-preview \.rp-size\{order:4;/, 'chip dung lượng đứng trước nút tải');
  assert.match(css, /\.release-preview \.rp-download\{order:5;[^}]*margin-left:auto/, 'nút tải luôn đẩy sát mép phải');
  assert.match(css, /\.release-preview\[open\] \.rp-files\{[^}]*padding-top:20px/, 'danh sách mở chừa chỗ cho tay nắm');

  const bare = await get('/free');
  const bareWidget = bare.match(/<details class="release-preview">[\s\S]*?<\/details>/)?.[0] || '';
  assert.ok(bareWidget.includes('SparkCapacityTester.exe'), '/free mặc định (magnet Spark) cũng phải có bảng chi tiết gói');
});

test('bảng chi tiết file tải áp dụng cho cả sản phẩm trả phí lẫn miễn phí', () => {
  const fixture = {
    id: 'paid-preview', slug: 'paid-preview', name: 'Paid Preview', version: '1.0.0',
    shortDescription: 'Mô tả', description: 'Mô tả đầy đủ.',
    category: 'Công cụ', platform: 'Windows', price: 249000, currency: 'VND',
    status: 'active', fileKey: 'products/paid-preview/1.0.0/paid-preview.zip',
    fileName: 'Paid-Preview-1.0.0-x64.zip', fileSize: 2048, files: ['Paid-Preview.exe', 'README.txt'],
  };
  const paid = renderProductPage(fixture, 'vi', [], []);
  const free = renderProductPage({ ...fixture, price: 0, free: true }, 'vi', [], []);
  for (const [label, html] of [['trả phí', paid], ['miễn phí', free]]) {
    const widget = html.match(/<details class="release-preview">[\s\S]*?<\/details>/)?.[0] || '';
    assert.ok(widget, `sản phẩm ${label} phải có bảng chi tiết gói tải`);
    assert.ok(widget.includes('Paid-Preview-1.0.0-x64.zip'));
    assert.ok(widget.includes('Paid-Preview.exe') && widget.includes('README.txt'));
  }
});

test('/free không slug và slug không tồn tại vẫn hiện hero magnet Spark cũ', async () => {
  for (const pathname of ['/free', '/free?product=khong-ton-tai', '/free?product=%3Cscript%3E']) {
    const html = await get(pathname);
    assert.ok(html.includes('<h1>Kiểm tra dung lượng thật của USB</h1>'),
      `${pathname}: phải rơi về hero Spark mặc định, không vỡ trang`);
    assert.ok(html.includes('/blog/kiem-tra-dung-luong-usb"'),
      `${pathname}: link hướng dẫn phải rơi về bài Spark mặc định`);
  }
});

test('hero theo sản phẩm hoạt động trên route locale, hero mặc định locale không bị lây', async () => {
  const enSelected = await get('/en/free?product=mousewheel-vba');
  assert.ok(enSelected.includes('<h1>MouseWheel for VBA</h1>'), '/en/free?product=… phải hiện hero MouseWheel');
  const enGeneric = await get('/en/free');
  assert.ok(!enGeneric.includes('<h1>MouseWheel for VBA</h1>'), '/en/free thường phải giữ hero magnet mặc định');
});

test('trang sản phẩm free mang slug vào cả nút mua và khung promo', () => {
  const product = {
    id: 'mousewheel-vba', slug: 'mousewheel-vba', name: 'MouseWheel for VBA',
    shortDescription: 'Mô tả ngắn', description: 'Mô tả đầy đủ.',
    category: 'Công cụ', platform: 'Windows', version: '1.0.0',
    price: 0, priceUsd: 4, free: true, currency: 'VND',
    features: ['Tính năng'], requirements: 'Windows',
    status: 'active', fileKey: 'products/mousewheel-vba/1.0.0/x.zip',
  };
  const html = renderProductPage(product, 'vi', [], []);
  assert.ok(html.includes('href="/free?product=mousewheel-vba"'),
    'CTA chính và promo phải mang ?product=mousewheel-vba để /free không rơi về Spark');
  assert.ok(!html.includes('href="/free"'), 'không được còn link /free trần từ trang sản phẩm');
});

test('CSS: link kiểu nút không gạch chân ở mọi khung, rule nằm sau các rule gạch chân ngữ cảnh', async () => {
  const css = await fs.readFile(path.join(process.cwd(), 'public', 'styles.css'), 'utf8');
  const rule = 'a.button,a.text-link{text-decoration:none}';
  const atRule = css.indexOf(rule);
  assert.ok(atRule > -1, 'phải có rule bỏ gạch chân chung cho a.button/a.text-link');
  assert.ok(atRule > css.indexOf('.blog-content a{'), 'rule chung phải nằm sau .blog-content a để thắng khi hoà specificity');
  assert.ok(atRule > css.indexOf('.legal a{'), 'rule chung phải nằm sau .legal a');
  assert.ok(atRule > css.indexOf('.order-help a{'), 'rule chung phải nằm sau .order-help a');
  assert.ok(css.includes('.blog-video iframe{'), 'khung video phải có style cho iframe sau khi bấm facade');
  assert.ok(css.includes('.blog-video-label{'), 'khung video phải có nhãn YouTube');
});
