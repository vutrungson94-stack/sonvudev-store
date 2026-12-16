import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

// A Vietnamese/English/German/Spanish/French field once carried a Chinese word
// ("菜单") pasted from a screenshot caption. It shipped because no gate looks at
// the SCRIPT of shipped copy: the audit checks for missing Vietnamese
// diacritics, and font-coverage deliberately allows non-Latin scripts. The rule
// here is by destination language: Han ideographs only in ja/zh-CN copy, kana
// only in ja, Hangul never (the shop ships no Korean locale).

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SCRIPTS = {
  Han: /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/gu,
  Kana: /[\u3040-\u309f\u30a0-\u30ff\u31f0-\u31ff\uff66-\uff9f]/gu,
  Hangul: /[\u1100-\u11ff\u3130-\u318f\ua960-\ua97f\uac00-\ud7af]/gu,
};

// Locales that may contain each script. Everything not listed is foreign.
const ALLOWED = {
  ja: ['Han', 'Kana'],
  'zh-CN': ['Han'],
};

/**
 * Normalize a field suffix or file name to a locale code.
 * @param {string} raw e.g. "Vi", "ZhCN", "zh-CN", "ja"
 */
export function normalizeLocale(raw) {
  const key = String(raw).toLowerCase().replace('-', '');
  if (key === 'zhcn' || key === 'zh') return 'zh-CN';
  return key;
}

/**
 * Find characters written in a script the destination language does not use.
 * @param {string} text
 * @param {string} rawLocale
 * @returns {{script: string, char: string}[]}
 */
export function findForeignScript(text, rawLocale) {
  const locale = normalizeLocale(rawLocale);
  const allowed = ALLOWED[locale] || [];
  const hits = [];
  for (const [script, re] of Object.entries(SCRIPTS)) {
    if (allowed.includes(script)) continue;
    for (const m of String(text).matchAll(re)) hits.push({ script, char: m[0] });
  }
  return hits;
}

function describe(hits) {
  return [...new Set(hits.map((h) => `${h.script}:${h.char}`))].join(', ');
}

function walk(value, locale, where, problems) {
  if (typeof value === 'string') {
    const hits = findForeignScript(value, locale);
    if (hits.length) problems.push(`${where} (${locale}): ${describe(hits)}`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => walk(v, locale, `${where}[${i}]`, problems));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      // Nested locale keys (e.g. ai-summaries: product -> { vi, ja, zh-CN })
      const nested = normalizeLocale(k);
      const isLocaleKey = ['vi', 'en', 'de', 'es', 'fr', 'ja', 'zh-CN'].includes(nested);
      walk(v, isLocaleKey ? nested : locale, `${where}.${k}`, problems);
    }
  }
}

test('blog posts: no foreign script in per-language copy', () => {
  const dir = path.join(ROOT, 'src', 'blog-posts');
  const problems = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const post = JSON.parse(readFileSync(path.join(dir, file), 'utf8'));
    for (const [key, value] of Object.entries(post)) {
      const m = /^(?:title|description|section|content)(Vi|En|De|Es|Fr|Ja|ZhCN)$/.exec(key);
      if (m) walk(value, m[1], `${file}:${key}`, problems);
    }
  }
  assert.deepEqual(problems, [], `Foreign script in blog copy:\n${problems.join('\n')}`);
});

test('locale dictionaries: no foreign script in per-language files', () => {
  const dir = path.join(ROOT, 'public', 'locales');
  const problems = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const locale = normalizeLocale(path.basename(file, '.json'));
    walk(JSON.parse(readFileSync(path.join(dir, file), 'utf8')), locale, file, problems);
  }
  assert.deepEqual(problems, [], `Foreign script in locale dictionaries:\n${problems.join('\n')}`);
});

test('AI summaries: no foreign script outside its own language field', () => {
  const file = path.join(ROOT, 'src', 'ai-summaries.json');
  const problems = [];
  walk(JSON.parse(readFileSync(file, 'utf8')), 'vi', 'ai-summaries.json', problems);
  assert.deepEqual(problems, [], `Foreign script in AI summaries:\n${problems.join('\n')}`);
});

// Negative control: the gate must catch the real defect and must not fire on
// legitimate Japanese/Chinese copy. A gate that never fails proves nothing.
test('detector catches the shipped defect and accepts legitimate CJK', () => {
  assert.ok(findForeignScript('Giao diện chính và 菜单 Quick Select', 'Vi').length > 0, 'Vietnamese field with a Chinese word must fail');
  assert.ok(findForeignScript('Menu 菜单', 'en').length > 0, 'English field with a Chinese word must fail');
  assert.equal(findForeignScript('日本語のメニュー', 'Ja').length, 0, 'Japanese copy may use kanji and kana');
  assert.equal(findForeignScript('中文菜单', 'ZhCN').length, 0, 'Chinese copy may use Han characters');
  assert.ok(findForeignScript('メニュー', 'ZhCN').length > 0, 'kana is foreign to Chinese copy');
  assert.ok(findForeignScript('한국어', 'Ja').length > 0, 'Hangul is never allowed');
  assert.equal(findForeignScript('Dọn RAM máy tính — nén bộ nhớ', 'Vi').length, 0, 'plain Vietnamese passes');
});
