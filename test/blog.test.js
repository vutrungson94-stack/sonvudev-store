import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, promises as fs, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';
import { createDom, runScript } from './helpers/dom.mjs';

process.env.NODE_ENV = 'test';

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-blog-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.APP_URL = 'https://blog-fixture.example';
process.env.ADMIN_API_TOKEN = 'test-admin-token';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';
// Blog content ships in src/blog-posts (not data/), so the fixture points the
// loader at a temp dir to seed a controlled single post. Without this the test
// would read the real 8 posts and its "exactly 1 post" assertions would fail.
process.env.BLOG_POSTS_DIR = path.join(tempDir, 'blog-posts');

const { createApp } = await import('../src/app.js');
const { loadBlogPosts, getBlogPostBySlug, renderBlogPost, renderBlogIndex, renderBlogFeed, renderHomeBlogCards } = await import('../src/blog.js');
const { absolute } = await import('../src/pages.js');

let server;
let base;
const get = (p) => fetch(`${base}${p}`, { redirect: 'manual' });
const text = async (p) => (await get(p)).text();
const json = async (p) => (await get(p)).json();

test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  // Seed one blog post directly into the temp blog-posts dir used by the app
  const blogDir = path.join(tempDir, 'blog-posts');
  await fs.mkdir(blogDir, { recursive: true });
  await fs.writeFile(path.join(blogDir, 'kiem-tra-dung-luong-usb.json'), JSON.stringify({
    slug: 'kiem-tra-dung-luong-usb',
    titleVi: 'Cách kiểm tra dung lượng thật của USB',
    titleEn: 'How to check real USB capacity',
    titleDe: 'So prüfen Sie die echte USB-Kapazität',
    descriptionVi: 'Hướng dẫn kiểm tra dung lượng thật USB.',
    descriptionEn: 'Guide to checking real USB capacity.',
    descriptionDe: 'Anleitung zur Prüfung der echten USB-Kapazität.',
    contentVi: '<p>Nội dung tiếng Việt.</p>',
    contentEn: '<p>English content.</p>',
    contentDe: '<p>Deutscher Inhalt.</p>',
    published: '2025-01-15T00:00:00.000Z',
    modified: '2025-01-15T00:00:00.000Z',
    section: 'Hướng dẫn',
    sectionEn: 'Guides',
    sectionDe: 'Anleitungen',
    tags: ['USB', 'kiểm tra'],
    relatedProductSlug: 'spark-capacity-tester-pro',
  }));
});

test.after(async () => {
  server.close();
  await fs.rm(tempDir, { recursive: true, force: true });
});

test('blog index trả về 200 và có danh sách bài viết', async () => {
  const res = await get('/blog');
  assert.equal(res.status, 200);
  const html = await text('/blog');
  assert.ok(html.includes('Cách kiểm tra dung lượng thật của USB'), 'phải có tiêu đề bài viết');
  assert.ok(html.includes('/blog/kiem-tra-dung-luong-usb'), 'phải có link đến bài viết');
});

test('blog index tiếng Anh trả về 200', async () => {
  const res = await get('/en/blog');
  assert.equal(res.status, 200);
  const html = await text('/en/blog');
  assert.ok(html.includes('How to check real USB capacity'), 'phải có tiêu đề tiếng Anh');
});

test('bài viết blog trả về 200 với đúng nội dung', async () => {
  const res = await get('/blog/kiem-tra-dung-luong-usb');
  assert.equal(res.status, 200);
  const html = await text('/blog/kiem-tra-dung-luong-usb');
  assert.ok(html.includes('Cách kiểm tra dung lượng thật của USB'), 'tiêu đề phải có trong HTML');
  assert.ok(html.includes('Nội dung tiếng Việt'), 'nội dung phải có trong HTML');
  assert.ok(html.includes('<link rel="canonical"'), 'phải có canonical');
  assert.ok(html.includes('hreflang'), 'phải có hreflang');
});

test('bài viết blog tiếng Anh trả về 200', async () => {
  const res = await get('/en/blog/kiem-tra-dung-luong-usb');
  assert.equal(res.status, 200);
  const html = await text('/en/blog/kiem-tra-dung-luong-usb');
  assert.ok(html.includes('How to check real USB capacity'), 'tiêu đề tiếng Anh phải có');
  assert.ok(html.includes('English content'), 'nội dung tiếng Anh phải có');
});

test('bản tiếng Đức có trong cluster hreflang và sitemap khi bài có bản dịch thật', async () => {
  // The GSC failure this holds: blog hreflang/sitemap used to declare only
  // vi+en, so Google folded the de/es/fr/ja/zh copies into the vi canonical
  // ("alternate page with proper canonical"). A locale with a real title
  // must be declared; one without must not be offered as a translation.
  const res = await get('/de/blog/kiem-tra-dung-luong-usb');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.ok(html.includes('Deutscher Inhalt'), 'phải phục vụ nội dung tiếng Đức thật');
  assert.ok(html.includes('hreflang="de" href="https://blog-fixture.example/de/blog/kiem-tra-dung-luong-usb"'), 'hreflang de tự tham chiếu');
  assert.ok(html.includes('hreflang="vi"'), 'cluster vẫn có bản vi');
  assert.ok(!html.includes('hreflang="fr"'), 'không có tiêu đề fr thì không khai fr');
  assert.ok(html.includes('Anleitungen'), 'nhãn mục tiếng Đức đúng danh từ, không phải động từ');

  const sm = await text('/sitemap.xml');
  assert.ok(sm.includes('<loc>https://blog-fixture.example/de/blog/kiem-tra-dung-luong-usb</loc>'), 'sitemap phải nộp URL tiếng Đức');
  assert.ok(sm.includes('hreflang="de" href="https://blog-fixture.example/de/blog/kiem-tra-dung-luong-usb"'), 'sitemap phải khai alternate de');
});

test('blog index uses the stored publication date and a compact, mobile-safe language combobox layout', async () => {
  const html = await text('/blog');
  assert.ok(html.includes('15 thg 1, 2025'), 'the card must display the stored published date');
  assert.ok(!/class="blog-date"[^>]*>.*(26|2026)/.test(html), 'the card must not fall back to request time');
  // Intentional UX change: blog language switcher is a compact combobox (like homepage)
  // instead of a 2-column grid of links, so it stays space-efficient on phones.
  assert.ok(html.includes('class="blog-language-label'), 'the language control must include an accessible label');
  assert.ok(html.includes('data-blog-lang-nav'), 'blog must render a self-contained combobox (blog pages do not load homepage i18n)');
  assert.ok(html.includes('class="lang-combobox blog-lang-combobox"'), 'blog must use the shared compact combobox structure');
  assert.ok(html.includes('class="lang-trigger"'), 'combobox must have a trigger button');
  assert.ok(/data-blog-lang="vi"[^>]*aria-current="true"|aria-current="true"[^>]*data-blog-lang="vi"/.test(html), 'current blog locale must be marked selected/current');
  assert.ok(html.includes('/blog-lang.js'), 'blog combobox behavior/persistence script must be loaded');
  // Both blog scripts used to be blocking. Lighthouse measured 440 ms of
  // render-blocking requests and a /en/blog -> blog-lang.js -> lang-detect.js
  // chain. They only wire the combobox and redirect an unprefixed URL, so they
  // are deferred; a blocking tag here brings the 440 ms back.
  assert.match(html, /<script defer src="\/blog-lang\.js/, 'blog-lang.js phải defer');
  assert.match(html, /<script defer src="\/lang-detect\.js/, 'lang-detect.js phải defer');
  assert.ok(!/<script src="\/(blog-lang|lang-detect)\.js/.test(html),
    'blog-lang.js và lang-detect.js không được chặn render');
  const css = readFileSync(path.join(process.cwd(), 'public', 'styles.css'), 'utf8');
  assert.ok(/\.blog-lang a\.active\{[^}]*background:var\(--brand\)/.test(css), 'legacy active-link rule must remain available');
  assert.ok(/@media\(max-width:700px\)\{\.blog-lang\{display:flex/.test(css), 'mobile must keep blog nav compact (home + combobox), not a grid of language links');
  assert.ok(css.includes('.blog-lang-combobox-wrap'), 'combobox wrapper must have blog-specific layout styles');
  assert.ok(css.includes('.blog-lang-option'), 'combobox options (real links) must be styled for tap targets');
  assert.ok(css.includes('.blog-date{flex:0 0 auto}'), 'dates must not shrink inside card metadata');
  assert.ok(css.includes('.blog-section{flex:1 1 auto;text-align:right}'), 'the section must stay aligned to the right');
});

test('blog slug không tồn tại trả về 404', async () => {
  const res = await get('/blog/khong-ton-tai');
  assert.equal(res.status, 404);
});

// Blog pages used to inline the whole storefront stylesheet (~70 KB) when they
// match about a fifth of it: Lighthouse charged 12-14 KiB gzipped of "unused CSS"
// on a content page. scripts/subset-blog-css.mjs writes public/blog.min.css from
// the same public/styles.css, and this test holds the two ends together: the page
// must inline the subset, and every class the page renders must have a rule in it
// (a class added to a template without rebuilding would style nothing).
test('blog inline CSS rút gọn và phủ hết class đang dùng', async () => {
  const index = await text('/blog');
  const post = await text('/blog/kiem-tra-dung-luong-usb');
  assert.ok(index.includes('<style id="site-styles">'), 'blog phải inline CSS như các trang khác');
  assert.ok(!index.includes('href="/styles.min.css'), 'blog không được tải stylesheet đầy đủ');
  const subset = readFileSync(path.join(process.cwd(), 'public', 'blog.min.css'), 'utf8');
  const full = readFileSync(path.join(process.cwd(), 'public', 'styles.min.css'), 'utf8');
  assert.ok(subset.length < full.length / 2, 'subset phải nhỏ hơn một nửa stylesheet đầy đủ');
  const faces = (text) => (text.match(/@font-face/g) || []).length;
  assert.equal(faces(subset), faces(full),
    'subset phải giữ đủ @font-face — thiếu một unicode-range là mất dấu tiếng Việt');
  // The affiliate sponsor cards are gone (ADR-0004): the subset no longer
  // needs their rules, and the class walk below asserts whatever blog pages
  // actually render — including the AdSense unit wrapper when configured.
  // (scripts/subset-blog-css.mjs still renders with a fixture AdSense config
  // so that markup path stays exercised.)
  for (const page of [index, post]) {
    for (const match of page.matchAll(/class="([^"]+)"/g)) {
      for (const name of match[1].split(/\s+/)) {
        // Some classes are hooks with no rule of their own (e.g.
        // .blog-language-label carries .sr-only). Only assert the rules that
        // exist in the full sheet survive the subset.
        if (!full.includes(`.${name}`)) continue;
        assert.ok(subset.includes(`.${name}`),
          `blog.min.css thiếu .${name} — chạy npm run build để sinh lại subset`);
      }
    }
  }
});

// The redirect that sent PageSpeed Insights from /blog to /en/blog. The script
// runs in a stubbed browser, the same way the storefront i18n tests boot the
// real i18n.js.
async function runLangDetect({ pathname = '/blog', stored = null, language = 'en-US' } = {}) {
  const store = stored ? { sonvudev_lang: stored } : {};
  const localStorage = {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
  };
  const location = { pathname, href: '', search: '', hash: '' };
  const { document } = createDom([]);
  await runScript(readFileSync(path.join(process.cwd(), 'public', 'lang-detect.js'), 'utf8'), {
    document,
    localStorage,
    navigator: { language },
    // `location` is a top-level sandbox global: runScript assigns win.location
    // from here, so passing it inside `window` is overwritten by the default.
    location,
  });
  return location;
}

test('browser tiếng Anh không bị chuyển từ /blog sang /en/blog', async () => {
  const location = await runLangDetect({ stored: null, language: 'en-US' });
  assert.equal(location.href, '',
    'trình duyệt mới không được redirect — PageSpeed/Lighthouse không audit được /blog');
});

test('lựa chọn ngôn ngữ đã lưu vẫn được tôn trọng', async () => {
  const location = await runLangDetect({ stored: 'en', language: 'vi-VN' });
  assert.equal(location.href, '/en/blog');
});

test('URL có prefix ngôn ngữ luôn thắng lựa chọn đã lưu', async () => {
  const location = await runLangDetect({ pathname: '/de/blog', stored: 'en' });
  assert.equal(location.href, '', 'trang /de/blog phải giữ nguyên');
});

test('loadBlogPosts đọc đúng số bài viết', async () => {
  const posts = loadBlogPosts();
  assert.equal(posts.length, 1);
  assert.equal(posts[0].slug, 'kiem-tra-dung-luong-usb');
});

test('getBlogPostBySlug tìm đúng bài viết', async () => {
  const post = getBlogPostBySlug('kiem-tra-dung-luong-usb');
  assert.ok(post, 'phải tìm thấy bài viết');
  assert.equal(post.titleVi, 'Cách kiểm tra dung lượng thật của USB');
});

test('blog index không chứa token chưa thay thế', async () => {
  const html = renderBlogIndex(loadBlogPosts(), 'vi');
  assert.ok(!html.includes('{{title}}'), 'không được có token chưa thay');
  assert.ok(!html.includes('{{site}}'), 'không được có token chưa thay');
});
test('renderBlogIndex không chứa token chưa thay thế', async () => {
  const html = renderBlogIndex(loadBlogPosts(), 'vi');
  assert.ok(!html.includes('{{title}}'), 'không được có token chưa thay');
  assert.ok(!html.includes('{{site}}'), 'không được có token chưa thay');
});

test('meta bài viết dài bị cắt ở ranh giới từ và trong giới hạn', () => {
  const post = {
    ...getBlogPostBySlug('kiem-tra-dung-luong-usb'),
    titleVi: 'Từ khoá tìm kiếm '.repeat(20),
    descriptionVi: 'Mô tả bài viết '.repeat(30),
  };
  const html = renderBlogPost(post, 'vi');
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1] || '';
  const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '';
  assert.ok(title.length <= 70, `tiêu đề ${title.length} ký tự phải <= 70`);
  assert.ok(description.length <= 155, `mô tả ${description.length} ký tự phải <= 155`);
  assert.ok(!/\s…$/.test(title), 'không để khoảng trắng trước dấu chấm lửng');
  assert.ok(!/\s…$/.test(description), 'không để khoảng trắng trước dấu chấm lửng');
});

test('bài blog có dữ liệu có cấu trúc BlogPosting + BreadcrumbList theo ngôn ngữ trang', () => {
  const post = getBlogPostBySlug('kiem-tra-dung-luong-usb');
  const parse = (html) => {
    const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(blocks.length, 1, 'đúng một khối ld+json');
    return JSON.parse(blocks[0][1])['@graph'];
  };
  const graph = parse(renderBlogPost(post, 'vi'));
  const article = graph.find((node) => node['@type'] === 'BlogPosting');
  assert.ok(article, 'phải có BlogPosting');
  assert.equal(article.headline, post.titleVi);
  assert.equal(article.inLanguage, 'vi');
  assert.equal(article.datePublished, new Date(post.published).toISOString());
  assert.equal(article.mainEntityOfPage['@id'], absolute(`/blog/${post.slug}`));
  assert.ok(!graph.some((node) => node['@type'] === 'FAQPage'), 'không khai FAQPage khi bài không có FAQ có cấu trúc');
  const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList').itemListElement;
  assert.deepEqual(crumbs.map((item) => item.position), [1, 2, 3]);
  assert.equal(crumbs[1].item, absolute('/blog'));
  const de = parse(renderBlogPost(post, 'de')).find((node) => node['@type'] === 'BlogPosting');
  assert.equal(de.inLanguage, 'de');
  assert.equal(de.headline, post.titleDe);
});

test('homepage card render bài hướng dẫn USB ngay trong HTML', () => {
  const html = renderHomeBlogCards(loadBlogPosts(), 'vi');
  assert.match(html, /class="blog-card"/);
  assert.match(html, /kiem-tra-dung-luong-usb/);
  assert.match(html, /<h3>/);
});

test('renderBlogPost thoát ký tự đặc biệt', async () => {
  const post = {
    slug: 'x',
    titleVi: '<script>alert(1)</script>',
    titleEn: '',
    descriptionVi: 'desc',
    descriptionEn: '',
    contentVi: '<p>Nội dung đã được soạn HTML sẵn.</p>',
    contentEn: '',
    published: '2025-01-01T00:00:00.000Z',
    modified: '2025-01-01T00:00:00.000Z',
    section: 'Test',
    sectionEn: 'Test',
    tags: [],
    relatedProductSlug: '',
  };
  const html = renderBlogPost(post, 'vi');
  assert.ok(!html.includes('<script>alert(1)</script>'), 'tiêu đề phải được thoát');
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('<p>Nội dung đã được soạn HTML sẵn.</p>'), 'nội dung HTML được giữ nguyên vì là nội dung đã soạn');
});

// Owner 23/12 (shared-template architecture): the blog post carries an auto
// table of contents, a product callout and related posts - all from one
// renderer for every language.
test('blog post: mục lục tự sinh từ H2/H3 với anchor ổn định', () => {
  const post = {
    slug: 'bai-viet', titleVi: 'Bài viết', titleEn: 'Post', descriptionVi: 'x', descriptionEn: 'x',
    contentVi: '<h2>Phần một</h2><p>a</p><h3>Chi tiết</h3><p>b</p><h2>Phần hai</h2><p>c</p>',
    contentEn: '<h2>Part one</h2><p>a</p><h2>Part two</h2><p>b</p>',
    published: '2025-01-01T00:00:00.000Z', tags: ['RAMCleaner'],
  };
  const vi = renderBlogPost(post, 'vi');
  assert.match(vi, /class="blog-toc"/);
  assert.match(vi, /<h2 id="phan-mot">/);
  assert.match(vi, /<h3 id="chi-tiet">/);
  assert.match(vi, /href="#phan-mot"/);
  assert.match(vi, /class="toc-h3"/);
  const en = renderBlogPost(post, 'en');
  assert.match(en, /class="blog-toc"/);
  assert.match(en, /href="#part-one"/);
  // A single heading is not a table of contents.
  const one = renderBlogPost({ ...post, contentVi: '<h2>Chỉ một</h2><p>x</p>' }, 'vi');
  assert.doesNotMatch(one, /class="blog-toc"/);
  // Duplicate heading text still yields unique ids.
  const dup = renderBlogPost({ ...post, contentVi: '<h2>Lặp</h2><p>a</p><h2>Lặp</h2><p>b</p>' }, 'vi');
  assert.match(dup, /id="lap"/);
  assert.match(dup, /id="lap-2"/);
});

test('blog post: callout sản phẩm đi kèm từ catalogue, và bài viết liên quan', () => {
  const post = {
    slug: 'bai-viet', titleVi: 'Bài viết', titleEn: 'Post', descriptionVi: 'x', descriptionEn: 'x',
    contentVi: '<h2>Phần một</h2><p>a</p><h2>Phần hai</h2><p>b</p>', contentEn: '<h2>One</h2><p>a</p><h2>Two</h2><p>b</p>',
    published: '2025-01-01T00:00:00.000Z', tags: ['RAMCleaner'], relatedProductSlug: 'ramcleaner-personal',
  };
  const products = [{ id: 'rc-1', slug: 'ramcleaner-personal', name: 'RAMCleaner Personal', nameEn: 'RAMCleaner Personal', shortDescription: 'Dọn RAM', shortDescriptionEn: 'Clean RAM', price: 99000, currency: 'VND', status: 'active', fileKey: 'k' }];
  const vi = renderBlogPost(post, 'vi', products);
  assert.match(vi, /Sản phẩm đi kèm bài viết/);
  assert.match(vi, /RAMCleaner Personal/);
  assert.match(vi, /href="(?:https?:\/\/[^"]+)?\/product\/ramcleaner-personal\?buy=rc-1"/, 'sản phẩm trả phí dùng lối mua chuẩn trên trang sản phẩm');
  assert.match(vi, /Bài viết liên quan/);
  assert.match(vi, /class="blog-more"/);
  // Không có catalogue thì không bịa callout.
  assert.doesNotMatch(renderBlogPost(post, 'vi'), /Sản phẩm đi kèm bài viết/);
});

// Owner 23/12: the download action is not a text bar in the header any more -
// it is an icon-only button in the jump stack (bottom right), hint on hover.
test('blog post: nút tải là icon trong cột jump, topbar không còn thanh CTA', () => {
  const post = getBlogPostBySlug('kiem-tra-dung-luong-usb');
  const vi = renderBlogPost(post, 'vi');
  assert.doesNotMatch(vi, /blog-cta-bar/, 'topbar không còn nút chữ');
  assert.match(vi, /<a class="view-download" href="[^"]*\/free\?product=spark-capacity-tester-pro" title="Tải ngay" aria-label="Tải ngay" data-hint="Tải ngay">/);
  const en = renderBlogPost(post, 'en');
  assert.match(en, /data-hint="Download now"/, 'hint theo ngôn ngữ trang');
});

// Owner 23/12: the footer card leads to the blog index (all posts); product
// pages (free/slug) are reached from the in-article "tải ngay" CTAs only.
test('thẻ cuối bài trên blog đi tới trang blog tổng, không tới trang sản phẩm', async () => {
  const post = {
    slug: 'bai-viet',
    titleVi: 'Bài viết',
    titleEn: 'Post',
    descriptionVi: 'Mô tả',
    descriptionEn: 'Description',
    contentVi: '<p>Nội dung</p>',
    contentEn: '<p>Content</p>',
    published: '2025-01-01T00:00:00.000Z',
    modified: '2025-01-01T00:00:00.000Z',
    section: 'Test',
    sectionEn: 'Test',
    tags: [],
    relatedProductSlug: 'san-pham-lien-quan',
  };
  const vi = renderBlogPost(post, 'vi');
  assert.ok(vi.includes('class="blog-related-link"'), 'phải render thẻ cuối bài');
  assert.match(vi, /class="blog-related-link" href="[^"]*\/blog"/, 'thẻ phải trỏ trang blog tổng');
  assert.ok(!/blog-related-link[^>]*\/product\//.test(vi), 'thẻ không được nhảy trang sản phẩm');
  assert.ok(!vi.includes('/?buy='), 'thẻ không được mở form thanh toán');
  const en = renderBlogPost(post, 'en');
  assert.match(en, /class="blog-related-link" href="[^"]*\/en\/blog"/, 'bản tiếng Anh giữ prefix locale');
  assert.ok(!en.includes('/?buy='), 'bản tiếng Anh không được mở form thanh toán');
});

// The promo used to be one "Related Product →" line at the very foot of the
// article, after the conclusion: the reader who found the answer had already
// left. It is now a real box inside the article, and because Spark Capacity
// Tester is free (price 0) it must say so and never quote a price.
test('khung quảng cáo công cụ miễn phí nằm trong bài, nói miễn phí và không báo giá', () => {
  const post = getBlogPostBySlug('kiem-tra-dung-luong-usb');
  const vi = renderBlogPost(post, 'vi');
  assert.ok(vi.includes('class="blog-product-cta"'), 'phải có khung quảng cáo sản phẩm');
  assert.ok(vi.includes('miễn phí') || vi.includes('Miễn phí'), 'khung phải nói sản phẩm miễn phí');
  assert.ok(!/\d[\d.]*\s*₫/.test(vi), 'sản phẩm miễn phí không được ghi giá');
  assert.ok(vi.indexOf('class="blog-product-cta"') < vi.indexOf('class="blog-footer"'),
    'khung phải nằm trong bài đọc, trước footer');
  assert.ok(vi.includes('href="/free?product=spark-capacity-tester-pro"'), 'CTA phải tới trang tải miễn phí kèm slug sản phẩm, không tới form thanh toán');
  assert.ok(!vi.includes('/?buy='), 'CTA miễn phí không được mở checkout');
  const en = renderBlogPost(post, 'en');
  assert.ok(en.includes('Free tool'), 'khung tiếng Anh phải lấy chữ từ locale en');
  assert.ok(en.includes('href="/en/free?product=spark-capacity-tester-pro"'), 'CTA tiếng Anh phải giữ prefix locale và slug sản phẩm');
});

test('bài MouseWheel có facade video YouTube tự host, không iframe bên thứ ba trong HTML gốc', async () => {
  const post = JSON.parse(await fs.readFile(new URL('../src/blog-posts/con-lan-chuot-vba.json', import.meta.url), 'utf8'));
  for (const lang of ['vi', 'en']) {
    const html = renderBlogPost(post, lang);
    assert.ok(html.includes('class="blog-video"'), `${lang}: phải có khối video`);
    assert.ok(html.includes('youtube.com/watch?v=D6tnZ4va01c'), `${lang}: link phải trỏ đúng clip hướng dẫn`);
    assert.ok(html.includes('/img/mousewheel/video-guide.jpg'), `${lang}: thumbnail phải tự host (CSP img-src 'self')`);
    // Click-to-play: the facade carries the video id/start for blog-video.js,
    // the caption keeps a plain "watch on YouTube" link, and the embed iframe
    // exists only after a click — never in the served HTML.
    assert.ok(html.includes('class="blog-video-facade"'), `${lang}: facade phải có class để blog-video.js bắt click`);
    assert.ok(html.includes('data-video-id="D6tnZ4va01c"'), `${lang}: figure phải mang data-video-id`);
    assert.ok(html.includes('data-video-start="242"'), `${lang}: figure phải mang mốc bắt đầu 242s`);
    assert.ok((html.match(/youtube\.com\/watch\?v=D6tnZ4va01c/g) || []).length >= 2,
      `${lang}: phải có cả link facade và link mở YouTube ở caption`);
    assert.ok(html.includes('/blog-video.js'), `${lang}: trang bài viết phải nạp blog-video.js (defer)`);
    assert.ok(!html.includes('<iframe'), `${lang}: không nhúng iframe bên thứ ba vào trang`);
  }
});

test('liên kết /product trong nội dung blog: xem chi tiết -> trang sản phẩm, CTA mua rõ ràng -> form mua', async () => {
  await fs.mkdir(path.join(tempDir, 'data'), { recursive: true });
  await fs.writeFile(path.join(tempDir, 'data', 'products.json'), JSON.stringify([
    { id: 'sp-b-id', slug: 'san-pham-b', name: 'SP B' },
  ]));
  const post = {
    slug: 'bai-viet',
    titleVi: 'Bài viết',
    titleEn: 'Post',
    descriptionVi: 'Mô tả',
    descriptionEn: 'Description',
    contentVi: '<p><a class="blog-cta" href="/product/san-pham-a">Xem chi tiết sản phẩm</a> <a class="btn-buy" href="/product/san-pham-b">Tải ngay</a></p><p><img src="/img/test.jpg" alt="Ảnh kiểm thử"></p>',
    contentEn: '<p><a href="/product/san-pham-a">View details</a> <a href="/product/san-pham-b">Download now</a></p>',
    published: '2025-01-01T00:00:00.000Z',
    modified: '2025-01-01T00:00:00.000Z',
    section: 'Test',
    sectionEn: 'Test',
    tags: [],
    relatedProductSlug: '',
  };
  const vi = renderBlogPost(post, 'vi');
  assert.match(vi, /<a[^>]*href="[^"]*\/product\/san-pham-a"[^>]*>Xem chi tiết sản phẩm<\/a>/, 'liên kết xem chi tiết phải tới trang sản phẩm');
  assert.ok(!vi.includes('/product/san-pham-a?buy=') && !/<a[^>]*href="[^"]*\/\?buy=[^"]*"[^>]*>Xem chi tiết/.test(vi), 'anchor xem chi tiết không được mở form mua');
  assert.ok(vi.includes('/product/san-pham-b?buy=sp-b-id'), 'CTA mua rõ ràng phải mở luồng mua trên trang sản phẩm');
  assert.ok(!vi.includes('/?buy='), 'blog purchase links phải dẫn đến /product/<slug>?buy= thay vì /?buy= trần');
  assert.ok(vi.includes('Tải ngay'), 'giữ nội dung CTA tải');
  assert.match(vi, /<img loading="lazy" decoding="async" src="\/img\/test\.jpg"/, 'ảnh tác giả quên loading phải được bổ sung để mạng yếu nhẹ tải');
  const en = renderBlogPost(post, 'en');
  assert.ok(en.includes('/en/product/san-pham-a'), 'liên kết xem chi tiết tiếng Anh phải giữ locale');
  assert.ok(en.includes('/en/product/san-pham-b?buy=sp-b-id'), 'CTA mua data-buy phải mở luồng mua trên trang sản phẩm với locale');
});

test('blog.json feed trả về cấu trúc hợp lệ', async () => {
  const response = await get('/blog.json');
  assert.equal(response.headers.get('cache-control'), 'no-store', 'feed không được cache để bản dịch mới có hiệu lực ngay');
  const data = await response.json();
  assert.ok(Array.isArray(data.items), 'phải có mảng items');
  assert.ok(data.items.length >= 1, 'phải có ít nhất 1 bài viết');
  const postItem = data.items.find((i) => i.url.includes('kiem-tra-dung-luong-usb'));
  assert.ok(postItem, 'phải có bài viết USB trong feed');
  assert.ok(postItem.title.includes('USB'), 'tiêu đề phải chứa USB');
  // JSON Feed extension fields the homepage cards read for vi/en content.
  assert.ok(postItem._titleVi !== undefined && postItem._titleEn !== undefined, 'items phải mang extension fields đa ngữ (_titleVi/_titleEn)');
  assert.ok(postItem._descriptionVi !== undefined && postItem._descriptionEn !== undefined, 'items phải mang extension fields đa ngữ (_descriptionVi/_descriptionEn)');
});

test('sitemap bao gồm blog posts', async () => {
  const body = await text('/sitemap.xml');
  assert.ok(body.includes('/blog/kiem-tra-dung-luong-usb'), 'sitemap phải có blog post');
  assert.ok(body.includes('/en/blog/kiem-tra-dung-luong-usb'), 'sitemap phải có blog post tiếng Anh');
});

test('llms.txt bao gồm blog posts', async () => {
  const body = await text('/llms.txt');
  assert.ok(body.includes('How to check real USB capacity'), 'llms.txt phải có blog post (tiêu đề tiếng Anh cho máy đọc)');
  assert.ok(body.includes('/blog/'), 'llms.txt phải có link blog');
});

test('homepage đọc /blog.json theo cấu trúc JSON Feed, không theo mảng', async () => {
  // /blog.json từng đổi sang JSON Feed ({ title, items: [...] }) khiến homepage
  // vỡ: app.js coi phản hồi là mảng, posts.filter ném TypeError và trang hiện
  // "Không thể tải bài viết." — fix: đọc data.items + extension đa ngữ.
  const src = await fs.readFile(new URL('../public/blog-cards.js', import.meta.url), 'utf8');
  assert.match(src, /data\.items/, 'homepage phải đọc mảng items của JSON Feed');
  assert.match(src, /post\._titleVi/, 'homepage phải đọc extension field _titleVi cho tiếng Việt');
  assert.match(src, /post\._titleEn/, 'homepage phải đọc extension field _titleEn cho tiếng Anh');
});
