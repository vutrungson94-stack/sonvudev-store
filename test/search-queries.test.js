import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Shared test environment first, then this file's own blanks, before src/.
import './helpers/env.mjs';
import { closeTest } from './helpers/teardown.mjs';

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-searchq-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.RESEND_API_KEY = '';
process.env.INDEXNOW_KEY = '';

const { normalizeSearchQuery, recordSearchQuery, searchQueryOutboxPath, buildLexicon, isRelevantQuery } = await import('../src/search-queries.mjs');
const { createApp } = await import('../src/app.js');

let server;
let base;
test.before(async () => {
  server = (await createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { await closeTest(server, tempDir); });

test('normalizeSearchQuery chuẩn hóa và loại nhiễu', () => {
  assert.deepEqual(normalizeSearchQuery('  Dọn   RAM  ', 'vi'), { qNorm: 'dọn ram', lang: 'vi' });
  assert.deepEqual(normalizeSearchQuery('Mouse Scroll Wheel', 'en'), { qNorm: 'mouse scroll wheel', lang: 'en' });
  assert.equal(normalizeSearchQuery('ab', 'vi'), null, 'quá ngắn bị loại');
  assert.equal(normalizeSearchQuery('user@example.com', 'vi'), null, 'email không bao giờ được lưu');
  assert.equal(normalizeSearchQuery('http://spam.example/x', 'vi'), null, 'URL không bao giờ được lưu');
  assert.equal(normalizeSearchQuery('12345', 'vi'), null, 'chỉ số bị loại');
  assert.equal(normalizeSearchQuery('dọn ram', 'xx').lang, 'vi', 'ngôn ngữ lạ rơi về vi');
});

test('isRelevantQuery chỉ giữ cụm thuộc từ vựng sản phẩm/bài guide', () => {
  const lex = buildLexicon(
    [{ slug: 'mousewheel-vba', name: 'MouseWheel for VBA', shortDescription: 'Bật con lăn chuột cho ListBox', descriptionEn: 'mouse wheel scrolling' }],
    [{ slug: 'tang-toc-han-ram', titleVi: 'Dọn RAM máy tính', titleEn: 'Free RAM' }],
  );
  assert.equal(isRelevantQuery('con lăn chuột không cuộn', lex), true);
  assert.equal(isRelevantQuery('mouse scroll wheel', lex), true);
  assert.equal(isRelevantQuery('dọn ram máy tính', lex), true);
  assert.equal(isRelevantQuery('thời tiết hôm nay', lex), false, 'ngoài chủ đề shop thì không lưu');
  assert.equal(isRelevantQuery('bóng đá tối nay', lex), false);
});

test('recordSearchQuery ghi JSONL fallback khi không có Supabase', async () => {
  const lex = buildLexicon([{ slug: 'ramcleaner-personal', name: 'RAMCleaner Personal', shortDescription: 'Dọn RAM máy tính' }], []);
  const out = await recordSearchQuery({ q: 'Dọn RAM máy tính', lang: 'vi', results: 0 }, { lexicon: lex });
  assert.deepEqual(out, { recorded: true, via: 'outbox' });
  const lines = (await fs.readFile(searchQueryOutboxPath, 'utf8')).trim().split('\n');
  const last = JSON.parse(lines.at(-1));
  assert.equal(last.qNorm, 'dọn ram máy tính');
  assert.equal(last.results, 0);
  const rejected = await recordSearchQuery({ q: 'a@b.com', lang: 'vi', results: 0 });
  assert.equal(rejected.recorded, false);
});

test('POST /api/search-query trả 204 và lưu truy vấn hợp lệ, thả truy vấn email', async () => {
  const okRes = await fetch(`${base}/api/search-query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ q: 'dọn ram', lang: 'vi', results: 0 }),
  });
  assert.equal(okRes.status, 204);
  const badRes = await fetch(`${base}/api/search-query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ q: 'someone@example.com', lang: 'vi', results: 0 }),
  });
  assert.equal(badRes.status, 204, 'beacon luôn 204 trừ khi bị throttle — thân trả lời không lộ gì');
  const junkRes = await fetch(`${base}/api/search-query`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ q: 'thời tiết hôm nay', lang: 'vi', results: 0 }),
  });
  assert.equal(junkRes.status, 204);
  const text = await fs.readFile(searchQueryOutboxPath, 'utf8');
  assert.ok(text.includes('dọn ram'), 'truy vấn liên quan sản phẩm phải nằm trong outbox');
  assert.ok(!text.includes('someone@example.com'), 'email không bao giờ được lưu');
  assert.ok(!text.includes('thời tiết'), 'cụm ngoài chủ đề shop bị cổng lọc liên quan chặn từ đầu');
});
