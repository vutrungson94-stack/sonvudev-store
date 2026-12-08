import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/env.mjs';

// One indent rule for the whole project (owner decision 2026-12-08):
// every nesting level is exactly 10px deeper than its parent.
//   level 0  H1 / section root        0px
//   level 1  H2, a line introducing  10px
//            content
//   level 2  the content it          20px
//            introduces
//   level 3  sub-content of that     30px
//            content (e.g. the bullets under a lead line, or the cards
//            under a section heading)
// A bullet is a CHILD of the line above it, never its sibling. The old
// 24/48/72 ladder and every ad-hoc guess (16/32/48, all-flush) are banned.
// Marker insets that only position a list-style bullet (.feature-grid,
// .prose) are typography, not nesting levels, and are excluded here.

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const css = read('public/styles.css');

// Rules that deliberately set a nesting level. Everything here must use the
// 10px ladder; any other value is a regression of the shared rule.
const LADDER_SELECTORS = [
  '.legal h1 ~ *', '.legal h1 ~ ul', '.legal h2 ~ *:not(h2)', '.legal h2 ~ ul',
  '.about-copy h1 ~ *', '.about-copy h1 ~ ul', '.about-copy h2 ~ *:not(h2)', '.about-copy h2 ~ ul',
  '.about-copy h3 ~ *:not(h3)', '.about-copy h3 ~ ul',
  '.free-page h1 ~ *', '.free-page h1 ~ ul', '.free-page .free-products h2',
  '.free-page .free-products .feature-grid', '.free-page #free-form', '.free-page #free-form ~ p',
];

const ruleFor = (selector) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`${escaped}\\{([^{}]*)\\}`).exec(css);
  assert.ok(m, `thiếu rule ${selector} trong styles.css`);
  const px = /padding-left:\s*(\d+)px/.exec(m[1]);
  assert.ok(px, `${selector} phải đặt padding-left bằng px, không dùng biến/skipping`);
  return Number(px[1]);
};

test('mọi rule thụt lề có chủ đích dùng bậc 10/20/30', () => {
  const allowed = new Set([0, 10, 20, 30]);
  for (const selector of LADDER_SELECTORS) {
    const value = ruleFor(selector);
    assert.ok(allowed.has(value), `${selector} đặt ${value}px — chỉ được 0/10/20/30 theo chuẩn chung`);
  }
});

test('không còn thang cũ 24/48/72 trong các rule thụt lề', () => {
  const forbidden = /\.(?:legal|about-copy)[^{}]*\{[^}]*padding-left:(?:24|48|72)px/;
  assert.equal(forbidden.test(css), false,
    'thang pháp lý cũ 24/48/72 vẫn còn — phải chuyển sang 10/20/30 như mọi trang khác');
});

test('bullet là sub-content của dòng dẫn: sâu hơn đúng 10px', () => {
  // Owner's clarification with the red dots: the two bullets belong to the
  // lead line above them. If a future edit puts them on the same column,
  // this catches it without anyone having to look at a screenshot again.
  const lead = ruleFor('.free-page h1 ~ *');
  const bullet = ruleFor('.free-page h1 ~ ul');
  assert.equal(bullet, lead + 10, `bullet ${bullet}px phải sâu hơn dòng dẫn ${lead}px đúng 10px`);
  const heading = ruleFor('.free-page .free-products h2');
  const cards = ruleFor('.free-page .free-products .feature-grid');
  assert.equal(cards, heading + 20, 'khung thẻ phải cách H2 hai bậc (20px), không đoán tuỳ ý');
});

test('WORKFLOW ghi rõ quy tắc để lần sau không đoán lại', () => {
  const workflow = read('WORKFLOW.md');
  assert.match(workflow, /Indent ladder 10px/, 'WORKFLOW.md phải có mục quy tắc thụt lề');
  assert.match(workflow, /0px.*10px.*20px.*30px/s, 'WORKFLOW phải nêu đủ bốn bậc');
  assert.match(workflow, /bullet/i, 'WORKFLOW phải nói rõ bullet là sub-content của dòng dẫn');
});

test('gate phải đỏ trên thang cũ — không phải gate chỉ đọc cho vui', () => {
  const old = read('test/storefront-i18n.test.js');
  assert.match(old, /gate thụt lề pháp lý phải bắt được hai lỗi nó sinh ra/,
    'gate pháp lý cũ phải còn tồn tại để so sánhmutation');
  const sample = '.legal h2 ~ ul{padding-left:72px}';
  const forbidden = /\.(?:legal|about-copy)[^{}]*\{[^}]*padding-left:(?:24|48|72)px/;
  assert.equal(forbidden.test(sample), true, 'gate phải nhận diện được giá trị 72px của thang cũ');
});
