// The shop's test environment, applied before anything imports src/ — config.js
// reads the environment once at load, so this has to come first.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test';

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-fonts-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.R2_ACCOUNT_ID = 'test-account';
process.env.R2_ACCESS_KEY_ID = 'test-access-key';
process.env.R2_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.R2_BUCKET_NAME = 'test-private-bucket';
process.env.APP_URL = 'https://fonts-fixture.example';
process.env.ADMIN_API_TOKEN = 'test-admin-token';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';

const { createApp } = await import('../src/app.js');

let server;
let base;
test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const blogDir = path.join(tempDir, 'data', 'blog');
  await fs.mkdir(blogDir, { recursive: true });
  await fs.writeFile(path.join(blogDir, 'mau-bai-viet.json'), JSON.stringify({
    slug: 'mau-bai-viet',
    titleVi: 'Mẫu bài viết tiếng Việt',
    titleEn: 'Sample English post',
    descriptionVi: 'Mô tả ngắn.',
    descriptionEn: 'Short description.',
    contentVi: '<p>Nội dung tiếng Việt.</p>',
    contentEn: '<p>English content.</p>',
    section: 'Kinh doanh',
    sectionEn: 'Business',
    date: '2026-01-01',
    author: 'SonVuDev',
    tags: ['mau'],
  }));
});
test.after(() => server?.close());

// The four fonts every page uses.
//
// Rendered pages swap the stylesheet's data-URI fonts for these external
// files at inline time (src/lib/inline-styles.mjs), so every page preloads
// exactly these four subsets — matching its @font-face srcs — and carries no
// data:font payload in the HTML.
const PRELOADS = [
  '/fonts/be-vietnam-pro-latin.woff2',
  '/fonts/be-vietnam-pro-vietnamese.woff2',
  '/fonts/space-grotesk-latin.woff2',
  '/fonts/space-grotesk-vietnamese.woff2',
];

test('regular inlined pages preload exactly the external fonts their @font-face uses', async () => {
  const pages = ['/', '/free', '/en/free'];
  for (const pathname of pages) {
    const body = await (await fetch(`${base}${pathname}`, { redirect: 'manual' })).text();
    assert.ok(!body.includes('data:font/woff2'), `${pathname} không được mang font data-URI trong HTML`);
    assert.ok(body.includes("font-display:optional"), `${pathname} phải giữ font-display:optional`);
    for (const font of PRELOADS) {
      assert.ok(
        body.includes(`<link rel="preload" as="font" type="font/woff2" href="${font}`),
        `${pathname} phải preload ${font} cho @font-face src external trong CSS đã inline`,
      );
    }
    const preloads = [...body.matchAll(/<link rel="preload" as="font"[^>]*>/g)].map((m) => m[0]);
    assert.equal(preloads.length, 4, `${pathname} phải đúng 4 font preload, không extra unused`);
    for (const tag of preloads) {
      assert.match(tag, /crossorigin/,
        `${pathname}: preload font phải có crossorigin, nếu không trình duyệt tải file đó hai lần`);
    }
  }
});

test('blog external-font pages preload exactly 4 matching subsets', async () => {
  const pages = ['/blog', '/en/blog'];
  for (const pathname of pages) {
    const body = await (await fetch(`${base}${pathname}`, { redirect: 'manual' })).text();
    for (const font of PRELOADS) {
      assert.ok(
        body.includes(`<link rel="preload" as="font" type="font/woff2" href="${font}`),
        `${pathname} phải preload ${font} cho @font-face src external trong public/blog.min.css`,
      );
    }
    // crossorigin is required on a font preload: the fetch is a CORS request
    // even on the same origin, and without it the preload is fetched twice.
    const preloads = [...body.matchAll(/<link rel="preload" as="font"[^>]*>/g)].map((m) => m[0]);
    assert.equal(preloads.length, 4, `${pathname} phải đúng 4 font preload, không extra unused`);
    for (const tag of preloads) {
      assert.match(tag, /crossorigin/,
        `${pathname}: preload font phải có crossorigin, nếu không trình duyệt tải file đó hai lần`);
    }
  }
});
