// Jump controls (owner 23/12): one shared script on every page, icon-only,
// stepping one viewport minus one line so the previous line stays in view.
import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inlineBlogStyles, inlineStyles } from '../src/lib/inline-styles.mjs';

const source = readFileSync(new URL('../public/view-nav.js', import.meta.url), 'utf8');

test('view-nav: mỗi lần nhảy = 1 viewport trừ header dính trừ 1 dòng, dòng gối hiện dưới header', () => {
  assert.match(source, /var line = parseFloat\(window\.getComputedStyle\(doc\.body\)\.lineHeight\)/);
  assert.match(source, /var visible = window\.innerHeight - stickyBarHeight\(\)/, 'phải trừ thanh header đang dính trên cùng');
  assert.match(source, /visible - line/, 'bước nhảy phải gối ít nhất 1 dòng');
  assert.match(source, /'\.site-header', '\.blog-topbar'/, 'đo cả site-header lẫn blog-topbar');
  assert.match(source, /window\.scrollY \+ direction \* step\(\)/, 'lên/xuống cùng một bước');
});

test('view-nav: đầu trang chỉ xuống, giữa có lên+xuống, cuối trang có lên+đầu trang', () => {
  assert.match(source, /var atTop = y <= 2;/);
  assert.match(source, /var atBottom = y >= maxScroll\(\) - 2;/);
  assert.match(source, /buttons\.up\.hidden = atTop;/);
  assert.match(source, /buttons\.down\.hidden = atBottom;/);
  assert.match(source, /buttons\.top\.hidden = !atBottom;/);
});

test('view-nav: ẩn hoàn toàn khi trang ngắn hơn 1 view', () => {
  assert.match(source, /var longEnough = doc\.documentElement\.scrollHeight > window\.innerHeight \+ 8;/);
  assert.match(source, /nav\.hidden = !longEnough;/);
});

test('view-nav: nút chỉ có icon + aria-label, không text thừa', () => {
  assert.match(source, /b\.setAttribute\('aria-label', labels\[kind\]\);/);
  assert.doesNotMatch(source, /b\.textContent/, 'không đặt text vào nút');
  assert.match(source, /'<svg/, 'icon là SVG vẽ');
});

test('view-nav: mọi trang HTML nhận đúng một script dùng chung', () => {
  const page = inlineStyles('<html><body><p>x</p></body></html>');
  assert.match(page, /<script defer src="\/view-nav\.js/);
  assert.equal((page.match(/view-nav\.js/g) || []).length, 1);
  assert.match(inlineBlogStyles('<html><body><p>x</p></body></html>'), /view-nav\.js/);
});
