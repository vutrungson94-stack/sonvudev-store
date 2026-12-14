import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chosenLanguage, deviceLanguage, languageRedirectFor, isBotUserAgent } from '../src/app.js';
import { renderProductPage } from '../src/pages.js';

// Device-language negotiation at the origin (mirror of the Cloudflare Worker
// rule in test/origin-balancer.test.js; owner request 2026-12-09). A human
// following a search-result link to /product/<slug> — for EVERY product, not
// only the .NET updater in the screenshot — lands in the device's default
// language; a device language the shop does not ship lands in English; a bot,
// a Vietnamese device or a header-less request keeps the unprefixed page that
// crawlers index and auditors measure.
const HUMAN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36';

test('deviceLanguage: first tag wins, shipped maps through the registry, unshipped falls back to English', () => {
  assert.equal(deviceLanguage('en-US,en;q=0.9'), 'en');
  assert.equal(deviceLanguage('de-DE,de;q=0.9'), 'de');
  assert.equal(deviceLanguage('zh-TW,zh;q=0.9'), 'zh-CN', 'zh base alias maps to the shipped zh-CN');
  assert.equal(deviceLanguage('vi-VN,vi;q=0.9'), 'vi');
  assert.equal(deviceLanguage('pt-BR,pt;q=0.9,en-US;q=0.8'), 'en', 'unshipped device language -> English');
  assert.equal(deviceLanguage('ko-KR,ko;q=0.9'), 'en');
  assert.equal(deviceLanguage(''), null, 'missing header is not a vote for anything');
  assert.equal(deviceLanguage('*'), null, 'bare * (node fetch, some crawlers) is no preference');
  assert.equal(deviceLanguage(undefined), null);
});

test('languageRedirectFor: homepage and every product slug negotiate; everything else is untouched', () => {
  assert.equal(languageRedirectFor('/product/dotnet-sdk-portable-updater', 'en-US', HUMAN), '/en/product/dotnet-sdk-portable-updater');
  assert.equal(languageRedirectFor('/product/pc-cleanup', 'ja-JP,ja;q=0.9', HUMAN), '/ja/product/pc-cleanup');
  assert.equal(languageRedirectFor('/product/ramcleaner-business', 'es-ES,es;q=0.9', HUMAN), '/es/product/ramcleaner-business');
  assert.equal(languageRedirectFor('/product/spark-capacity-tester-pro', 'pt-PT,pt;q=0.9', HUMAN), '/en/product/spark-capacity-tester-pro');
  assert.equal(languageRedirectFor('/', 'fr-FR', HUMAN), '/fr/');
  assert.equal(languageRedirectFor('/index.html', 'en-US', HUMAN), '/en/');
  assert.equal(languageRedirectFor('/product/pc-cleanup', 'vi-VN', HUMAN), null, 'vi device keeps the source page');
  assert.equal(languageRedirectFor('/product/pc-cleanup', '', HUMAN), null);
  assert.equal(languageRedirectFor('/product/pc-cleanup', 'en-US', 'Googlebot/2.1'), null, 'crawler is never redirected');
  assert.ok(isBotUserAgent('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'));
  assert.ok(isBotUserAgent('Mozilla/5.0 (X11; Linux x86_64) HeadlessChrome/131.0 Chrome-Lighthouse'));
  assert.ok(!isBotUserAgent(HUMAN));
  assert.equal(languageRedirectFor('/en/product/pc-cleanup', 'de-DE', HUMAN), null, 'prefixed URL answers for itself');
  assert.equal(languageRedirectFor('/de/product/pc-cleanup', 'en-US', HUMAN), null);
  assert.equal(languageRedirectFor('/blog/con-lan-chuot-vba', 'en-US', HUMAN), null, 'blog scope unchanged (stored choice)');
  assert.equal(languageRedirectFor('/about', 'en-US', HUMAN), null, 'legal pages keep serving Vietnamese unprefixed');
  assert.equal(languageRedirectFor('/product/pc-cleanup/', 'en-US', HUMAN), null, 'trailing-slash 308 owns this shape first');
  assert.equal(languageRedirectFor('/og/pc-cleanup.png', 'en-US', HUMAN), null, 'machine paths are never localized');
  assert.equal(languageRedirectFor('/robots.txt', 'en-US', HUMAN), null);
});

test('lựa chọn ngôn ngữ của người đọc (cookie svd_lang) thắng Accept-Language', () => {
  assert.equal(chosenLanguage('svd_lang=vi'), 'vi');
  assert.equal(chosenLanguage('a=1; svd_lang=zh-CN; b=2'), 'zh-CN');
  assert.equal(chosenLanguage('svd_lang=xx-YY'), null, 'locale lạ không tính');
  assert.equal(chosenLanguage(''), null);
  assert.equal(languageRedirectFor('/', 'en-US', HUMAN, 'vi'), null, 'chọn vi thì không bị đẩy về /en/');
  assert.equal(languageRedirectFor('/product/pc-cleanup', 'en-US', HUMAN, 'vi'), null);
  assert.equal(languageRedirectFor('/', 'en-US', HUMAN, 'de'), '/de/', 'chọn de thì đi đúng prefix de');
  assert.equal(languageRedirectFor('/en/product/pc-cleanup', 'de-DE', HUMAN, 'de'), null, 'prefixed URL vẫn thắng cookie');
});

// The mixed-language page in the owner screenshot: Vietnamese chrome with an
// English description body. The cause was catalogue data, not routing — three
// products stored the English copy in their Vietnamese column. Negotiation
// alone cannot fix a Vietnamese device's page, so those columns now hold
// Vietnamese (data/products.json, synced live by sync-catalog); this holds
// both directions so a future import cannot silently re-English the vi page.
test('trang tiếng Việt của 3 sản phẩm từng lẫn tiếng Anh nay đọc tiếng Việt trọn vẹn, bản /en/ giữ tiếng Anh', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const products = JSON.parse(readFileSync(path.join(root, 'data', 'products.json'), 'utf8'));
  const cases = [
    {
      slug: 'dotnet-sdk-portable-updater',
      vi: 'Cài .NET SDK trên bất kỳ máy nào',
      en: 'Install the .NET SDK on any machine',
    },
    {
      slug: 'ramcleaner-business',
      vi: 'dành cho doanh nghiệp quản lý bộ nhớ trên nhiều máy',
      en: 'for enterprises managing memory across multiple machines',
    },
    {
      slug: 'excel-trusted-locations-setup',
      vi: 'Chạy tiện ích này để xử lý việc Excel chặn macro',
      en: 'Run this file to make your Excel workspace stop blocking macros',
    },
  ];
  for (const { slug, vi, en } of cases) {
    const product = products.find((p) => p.slug === slug);
    assert.ok(product, `${slug} phải có trong catalogue`);
    const viPage = renderProductPage(product, 'vi', [], []);
    assert.ok(viPage.includes(vi), `${slug} (vi): phải hiện bản dịch tiếng Việt`);
    assert.ok(!viPage.includes(en), `${slug} (vi): không được lẫn đoạn tiếng Anh của bản gốc`);
    const enPage = renderProductPage(product, 'en', [], []);
    assert.ok(enPage.includes(en), `${slug} (en): phải giữ nguyên bản tiếng Anh`);
    assert.ok(!enPage.includes(vi), `${slug} (en): không được lẫn tiếng Việt`);
  }
});
