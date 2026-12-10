import test from 'node:test';
import assert from 'node:assert/strict';
// Shared test environment first, then the report script (main-guarded, so
// importing it runs nothing and makes no network call).
import './helpers/env.mjs';

const { buildSeoAiPrompt, parseGeminiText, fetchGeminiSuggestions } = await import('../scripts/seo-queries-report.mjs');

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

test('fetchGeminiSuggestions thử lại model chính rồi rơi xuống bản dự phòng', async () => {
  const urls = [];
  const stub = async (url) => {
    urls.push(String(url));
    if (urls.length < 3) return { ok: false, status: 503, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'đề xuất mẫu' }] } }] }) };
  };
  const text = await fetchGeminiSuggestions({ apiKey: 'test-key', model: 'gemini-flash-latest', prompt: 'p', fetchImpl: stub });
  assert.equal(text, 'đề xuất mẫu');
  assert.equal(urls.length, 3, 'hai lần model chính 503 rồi mới chuyển dự phòng');
  assert.ok(urls[2].includes('gemini-3.5-flash'), 'lần gọi thứ ba dùng model dự phòng');
});

test('parseGeminiText ghép các part và chịu payload rỗng', () => {
  assert.equal(parseGeminiText({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] }), 'ab');
  assert.equal(parseGeminiText({}), '');
  assert.equal(parseGeminiText(null), '');
});
