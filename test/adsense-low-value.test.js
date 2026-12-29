// AdSense "Low value content" remediation (2026-12-29 site review).
// Google forbids Google-served ads on screens without publisher content
// (support.google.com/publisherpolicies/answer/11112688) and on duplicated
// thin content (.../11190248). These tests pin the two real defects found:
// 1. adsenseMeta() used to load on EVERY static page (legal, transactional,
//    recovery, homepage) with Auto Ads enabled in the dashboard.
// 2. Two blog posts had 5 locale URLs whose body was a truncated prefix of
//    contentEn (462/548 chars), yet still declared hreflang, sitemap and ads.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';

const { env } = await import('../src/config.js');
const { createApp } = await import('../src/app.js');
const { blogLocaleCodesForPost } = await import('../src/blog.js');
const server = (await createApp()).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const originalClient = env.site.adsenseClient;
const originalSlot = env.site.adsenseSlot;

const get = async (url) => {
  const res = await fetch(`${base}${url}`, { redirect: 'manual' });
  return { status: res.status, location: res.headers.get('location') || '', body: await res.text() };
};

test.after(async () => {
  env.site.adsenseClient = originalClient;
  env.site.adsenseSlot = originalSlot;
  await new Promise((resolve) => server.close(resolve));
});

test('trang tĩnh không có nội dung biên tập không nạp loader AdSense (negative control)', async () => {
  env.site.adsenseClient = 'ca-pub-1234567890123456';
  env.site.adsenseSlot = '1234567890';
  for (const url of ['/', '/en/', '/terms', '/privacy', '/refund', '/about', '/contact', '/status', '/lookup', '/order', '/paypal-return', '/404']) {
    const res = await get(url);
    assert.ok(res.status === 200 || (url === '/404' && res.status === 404), `${url} status bất thường: ${res.status}`);
    assert.ok(!res.body.includes('pagead2.googlesyndication.com'),
      `${url} không được nạp thư viện AdSense khi Auto Ads đang bật`);
    assert.equal((res.body.match(/<ins class="adsbygoogle/g) || []).length, 0,
      `${url} không có ad unit`);
  }
  // Positive control: /free vẫn giữ loader + một unit theo ADR-0004.
  const free = await get('/free');
  assert.ok(free.body.includes('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-1234567890123456'),
    '/free vẫn nạp loader AdSense');
  assert.equal((free.body.match(/<ins class="adsbygoogle/g) || []).length, 1, '/free vẫn có đúng một ad unit');
});

test('blog locale chỉ là đoạn tiếng Anh cắt ngắn thì không được khai hreflang/sitemap và chuyển về /en', async () => {
  env.site.adsenseClient = 'ca-pub-1234567890123456';
  env.site.adsenseSlot = '1234567890';
  const dir = path.resolve('src/blog-posts');
  const stubs = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).flatMap((f) => {
    const post = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const en = String(post.contentEn || '').trim();
    return blogLocaleCodesForPost(post).length < 7
      ? [{ slug: post.slug, locales: blogLocaleCodesForPost(post), en }]
      : [];
  });
  assert.ok(stubs.length >= 2, 'phải phát hiện ít nhất 2 bài có locale stub (ramcleaner-business, ramcleaner-earlybird)');
  for (const { slug, locales, en } of stubs) {
    assert.ok(locales.includes('vi') && locales.includes('en'), `${slug} vẫn có bản vi/en thật`);
    for (const code of ['de', 'es', 'fr', 'ja', 'zh-CN']) {
      if (locales.includes(code)) continue;
      const url = `/${code}/blog/${slug}`;
      const res = await get(url);
      assert.equal(res.status, 308, `${url} phải chuyển 308 về /en thay vì phục vụ bản cắt ngắn`);
      assert.equal(res.location, `https://shop.example/en/blog/${slug}`, `đích redirect của ${url}`);
      assert.ok(!res.body.includes('adsbygoogle'), `${url} không mang quảng cáo`);
    }
    // Positive control: bản en thật vẫn trả 200 và có nội dung đầy đủ.
    const real = await get(`/en/blog/${slug}`);
    assert.equal(real.status, 200);
    assert.ok(real.body.includes(en.slice(0, 80).replace(/<[^>]+>/g, '').trim()), '/en vẫn phục vụ nội dung thật');
    assert.ok(real.body.includes('pagead2.googlesyndication.com'), '/en có loader AdSense vì là nội dung thật');
  }
  const sm = await (await fetch(`${base}/sitemap.xml`)).text();
  for (const { slug, locales } of stubs) {
    for (const code of ['de', 'es', 'fr', 'ja', 'zh-CN']) {
      if (locales.includes(code)) continue;
      assert.ok(!sm.includes(`/${code}/blog/${slug}`), `sitemap không được khai URL trùng/mỏng /${code}/blog/${slug}`);
    }
  }
});
