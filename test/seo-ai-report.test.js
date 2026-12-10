import test from 'node:test';
import assert from 'node:assert/strict';
// Shared test environment first, then the report script (main-guarded, so
// importing it runs nothing and makes no network call).
import './helpers/env.mjs';

const { buildSeoAiPrompt, parseGeminiText } = await import('../scripts/seo-queries-report.mjs');

test('buildSeoAiPrompt chỉ gửi truy vấn đã ẩn danh và gắn ràng buộc không bịa', () => {
  const prompt = buildSeoAiPrompt(
    [
      { q: 'dọn ram máy tính', lang: 'vi', hits: 5, zero: 2 },
      { q: 'someone@example.com', lang: 'vi', hits: 9, zero: 0 },
    ],
    [{ slug: 'ramcleaner-personal', nameEn: 'RAMCleaner Personal' }],
  );
  assert.ok(prompt.includes('dọn ram máy tính'), 'truy vấn thật phải có trong prompt');
  assert.ok(prompt.includes('ramcleaner-personal'), 'danh mục sản phẩm phải có trong prompt');
  assert.ok(!prompt.includes('someone@example.com'), 'email không bao giờ được gửi đi');
  assert.ok(prompt.includes('không bịa'), 'ràng buộc chống bịa phải có trong prompt');
});

test('parseGeminiText ghép các part và chịu payload rỗng', () => {
  assert.equal(parseGeminiText({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] }), 'ab');
  assert.equal(parseGeminiText({}), '');
  assert.equal(parseGeminiText(null), '');
});
