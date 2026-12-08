import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/env.mjs';

// GMC return-policy verification compares the account settings with the
// public page. The account declares a 30-day window and accepts returns for
// defective AND non-defective products; /refund used only the word "hoàn
// tiền" (refund) and never "trả lại hàng" / "khiếm khuyết". This gate keeps
// the honest vocabulary on the page so verification can match — without
// allowing a promise that the refund policy does not actually make.

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const i18n = read('public/i18n.js');
const viBlock = i18n.slice(i18n.indexOf('\n  vi: {'), i18n.indexOf('\n  },', i18n.indexOf('\n  vi: {')));
const enBlock = i18n.slice(i18n.indexOf('\n  en: {'), i18n.indexOf('\n  },', i18n.indexOf('\n  en: {')));
const dictValue = (block) => {
  const m = /'legal\.refund\.p3':\s*'((?:[^'\\]|\\.)*)'/.exec(block);
  assert.ok(m, 'i18n.js phải có legal.refund.p3');
  return m[1].replace(/\\'/g, "'");
};

test('dòng đầu /refund dùng đúng từ Google đối chiếu, vẫn giới hạn bởi các điều kiện', () => {
  const vi = dictValue(viBlock);
  for (const phrase of ['trả lại hàng', '30 ngày', 'khiếm khuyết', 'không khiếm khuyết', 'điều kiện cụ thể dưới đây']) {
    assert.ok(vi.includes(phrase), `legal.refund.p3 thiếu cụm "${phrase}" — GMC không khớp được với trang web`);
  }
  const en = dictValue(enBlock);
  for (const phrase of ['return', '30 days', 'defective', 'non-defective', 'conditions listed below']) {
    assert.ok(en.toLowerCase().includes(phrase.toLowerCase()), `bản en thiếu cụm "${phrase}"`);
  }
  // The page's no-JS fallback must say the same thing as the Vietnamese dict.
  assert.ok(read('public/refund.html').includes(vi),
    'HTML fallback của legal.refund.p3 phải khớp từ điển tiếng Việt');
});

test('không biến chính sách thành hoàn tiền mọi trường hợp', () => {
  const html = read('public/refund.html');
  for (const phrase of ['không hoàn tiền', 'mua nhầm', 'thay đổi ý định']) {
    assert.ok(html.includes(phrase), `phải giữ ngoại lệ "${phrase}" — nếu không là cam kết sai`);
  }
  assert.match(html, /legal\.refund\.n6">Yêu cầu được gửi sau 30 ngày/, 'hạn 30 ngày vẫn phải có trong mục loại trừ');
});

test('cả 7 locale đều có khoá p3 đã cập nhật', () => {
  for (const lang of ['vi', 'en', 'de', 'es', 'fr', 'ja', 'zh-CN']) {
    const json = JSON.parse(read(`public/locales/${lang}.json`));
    const value = json['legal.refund.p3'];
    assert.ok(value && value.length > 20, `${lang} thiếu bản dịch legal.refund.p3`);
    if (lang === 'vi') assert.equal(value, dictValue(viBlock), 'vi locale phải khớp i18n.js');
    if (lang === 'en') assert.equal(value, dictValue(enBlock), 'en locale phải khớp i18n.js');
  }
});
