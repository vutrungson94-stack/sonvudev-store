import test from 'node:test';
import assert from 'node:assert/strict';
import './helpers/env.mjs';
import { shouldSendMail, buildMail, criticalWarnings, readJson } from '../scripts/growth-mail.mjs';

const state = {
  generatedAt: '2026-12-13T01:00:00.000Z',
  summary: { P0: 0, P1: 1, P2: 5, dropped: 0 },
  tasks: [{ priority: 'P1', title: 'Availability thấp', approvalRequired: false }],
  dropped: [],
};
const cleanSlo = { earlyWarnings: [] };
const warningSlo = { earlyWarnings: [{ id: 'availability', level: 'warning', value: 99.5, unit: '%', threshold: 99.7 }] };
const criticalSlo = {
  earlyWarnings: [{
    id: 'availability', level: 'critical', value: 94.99, unit: '%', threshold: 99,
    partialWindow: true, message: 'availability crossed critical threshold',
  }],
};

test('shouldSendMail: kế hoạch không đổi và không có cảnh báo thì không gửi (tránh spam)', () => {
  assert.equal(shouldSendMail(state, cleanSlo), false);
  assert.equal(shouldSendMail(state, cleanSlo, false), false);
});

test('shouldSendMail: P0, task rụng, chạy tay hoặc cảnh báo critical thì gửi', () => {
  assert.equal(shouldSendMail({ ...state, summary: { ...state.summary, P0: 1 } }, cleanSlo), true);
  assert.equal(shouldSendMail({ ...state, summary: { ...state.summary, dropped: 2 } }, cleanSlo), true);
  assert.equal(shouldSendMail(state, cleanSlo, true), true);
  assert.equal(shouldSendMail(state, criticalSlo), true);
});

test('shouldSendMail: cảnh báo mức warning không tự gọi mail — nằm trong metrics-slo.json', () => {
  assert.equal(criticalWarnings(warningSlo).length, 0);
  assert.equal(shouldSendMail(state, warningSlo), false);
  assert.equal(criticalWarnings(criticalSlo).length, 1);
});

test('buildMail: thân mail tiếng Việt có dấu, có cảnh báo critical và cửa sổ partial', () => {
  const { subject, text } = buildMail(state, criticalSlo, 'https://github.com/example/issues/16');
  assert.match(subject, /cảnh báo SLO/);
  assert.match(text, /SonVuDev báo cáo 2026-12-13/);
  assert.match(text, /Cảnh báo SLO cần bạn xem:/);
  assert.match(text, /availability = 94\.99% vượt ngưỡng 99%/);
  assert.match(text, /cửa sổ chưa đủ 30 ngày, chưa kết luận/);
  assert.match(text, /\[CẦN BẠN XÁC NHẬN\]/);
  assert.doesNotMatch(text, /undefined|NaN/);
});

test('buildMail: không có cảnh báo thì vẫn là mail kế hoạch cũ, không thêm dòng cảnh báo', () => {
  const { subject, text } = buildMail(state, cleanSlo);
  assert.match(subject, /SonVuDev growth:/);
  assert.doesNotMatch(subject, /cảnh báo SLO/);
  assert.doesNotMatch(text, /Cảnh báo SLO cần bạn xem:/);
});

test('readJson: file thiếu trả null, không trả 0 — đúng luật số liệu chưa đo', async () => {
  assert.equal(await readJson('docs/khong-ton-tai-this-file.json'), null);
});
