// Owner notification for the growth operator.
//
// The workflow used to mail only when the plan changed (P0 appeared or a task
// dropped). A critical SLO early warning — the thing the owner actually needs
// to see — never triggered a mail. This module consumes the warnings that
// scripts/lib/slo.mjs already computes and writes the same Resend mail, in
// Vietnamese, through the same channel. Kept as a module so the decision and
// the body are testable; the workflow just calls the main guard below.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function readJson(file) {
  try {
    return JSON.parse(await readFile(path.join(root, file), 'utf8'));
  } catch {
    // A measurement absent is not a measurement of zero. The mail simply has
    // no warning lines, exactly as when there are no warnings.
    return null;
  }
}

export function criticalWarnings(slo) {
  return (slo?.earlyWarnings || []).filter((w) => w && w.level === 'critical');
}

/**
 * Mail is for decisions, not noise: an unchanged plan still mails on a P0,
 * a dropped task, a manual dispatch, or a critical early warning. A mere
 * "warning" level does not wake anyone — it stays in metrics-slo.json.
 */
export function shouldSendMail(state, slo, manual = false) {
  if (manual) return true;
  if ((state?.summary?.P0 || 0) > 0) return true;
  if ((state?.summary?.dropped || 0) > 0) return true;
  return criticalWarnings(slo).length > 0;
}

export function buildMail(state, slo, issueUrl = '(xem GitHub issues)') {
  const tasks = (state?.tasks || []).slice(0, 12).map(
    (t) => `- [${t.priority}] ${t.title}${t.approvalRequired ? ' [CẦN BẠN XÁC NHẬN]' : ''}`,
  );
  const dropped = (state?.dropped || []).map((d) => `- đã rụng: ${d.id}`);
  const warnings = criticalWarnings(slo).map(
    (w) => `- [CẢNH BÁO] ${w.id} = ${w.value}${w.unit} vượt ngưỡng ${w.threshold}${w.unit} (docs/SLO.md)${w.partialWindow ? ' — cửa sổ chưa đủ 30 ngày, chưa kết luận' : ''}`,
  );
  const s = state?.summary || {};
  const lines = [
    `SonVuDev báo cáo ${state?.generatedAt ? String(state.generatedAt).slice(0, 10) : '(chưa rõ ngày)'} (giờ VN: cron 01:00 ICT).`,
    '',
    `Issue: ${issueUrl}`,
    '',
    `Kế hoạch hiện tại (P0=${s.P0 || 0} P1=${s.P1 || 0} P2=${s.P2 || 0}):`,
    ...tasks,
    ...(dropped.length ? ['', ...dropped] : []),
    ...(warnings.length ? ['', 'Cảnh báo SLO cần bạn xem:', ...warnings] : []),
    '',
    'Mục [CẦN BẠN XÁC NHẬN] cần bạn duyệt/giá/phát hành. Chi tiết: docs/AUTONOMOUS-GROWTH-PLAN.md',
  ];
  return {
    subject: warnings.length
      ? `SonVuDev: cảnh báo SLO (${warnings.length}) — P0=${s.P0 || 0} P1=${s.P1 || 0}`
      : `SonVuDev growth: P0=${s.P0 || 0} P1=${s.P1 || 0} P2=${s.P2 || 0}`,
    text: lines.join('\n'),
  };
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  (async () => {
    const state = await readJson('docs/growth-state.json');
    const slo = await readJson('metrics-slo.json');
    const manual = process.env.MANUAL_RUN === 'true';
    if (!shouldSendMail(state, slo, manual)) {
      console.log('mail: kế hoạch không đổi và không có cảnh báo critical, bỏ qua');
      return;
    }
    if (!process.env.RESEND_API_KEY || !process.env.SUPPORT_EMAIL || !process.env.EMAIL_FROM) {
      console.log('mail: RESEND_API_KEY/SUPPORT_EMAIL/EMAIL_FROM chưa đủ, bỏ qua');
      return;
    }
    const issue = process.env.ISSUE_NUMBER
      ? `https://github.com/${process.env.GITHUB_REPOSITORY || 'vutrungson94-stack/sonvudev-store'}/issues/${process.env.ISSUE_NUMBER}`
      : '(xem GitHub issues)';
    const { subject, text } = buildMail(state, slo, issue);
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [process.env.SUPPORT_EMAIL], subject, text }),
    });
    console.log(`mail: resend status ${r.status}`);
    if (!r.ok) process.exitCode = 1;
  })().catch((e) => {
    console.error('mail failed:', e.message);
    process.exitCode = 1;
  });
}
