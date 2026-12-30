import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, chmodSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
// Shared fixture environment contract (required by test/env-contract.test.js).
import './helpers/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflowPath = path.join(root, '.github', 'workflows', 'stock-delegate.yml');
const readWorkflow = () => readFileSync(workflowPath, 'utf8');

const PRIVATE_REPO = 'vutrungson94-stack/sonvudev-growth-wakeup';
const PAT_EXPR = '${{ secrets.WAKEUP_STOCK_PAT }}';
const GUARD_IF = "steps.preflight.outputs.enabled == 'true'";

// Minimal indentation reader for the `steps:` list of this one workflow.
// check-workflows.mjs documents why this repo has no YAML package dependency
// (metrics counts dependencies as a regression), so we read block structure
// without importing anything.
function parseSteps(source) {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const stepsIdx = lines.findIndex((l) => /^\s+steps:\s*$/.test(l));
  assert.ok(stepsIdx >= 0, 'workflow must declare a steps: block');
  const stepsKeyIndent = lines[stepsIdx].length - lines[stepsIdx].trimStart().length;
  const itemIndent = stepsKeyIndent + 2;
  const itemRe = new RegExp(`^ {${itemIndent}}- `);
  const starts = [];
  for (let i = stepsIdx + 1; i < lines.length; i++) {
    const raw = lines[i];
    if (!raw.trim()) continue;
    const indent = raw.length - raw.trimStart().length;
    if (indent <= stepsKeyIndent) break;
    if (itemRe.test(raw)) starts.push(i);
  }
  const propIndent = itemIndent + 2;
  return starts.map((start, idx) => {
    const end = idx + 1 < starts.length ? starts[idx + 1] : lines.length;
    let blockEnd = end;
    for (let i = start + 1; i < end; i++) {
      const raw = lines[i];
      if (raw.trim() && (raw.length - raw.trimStart().length) <= stepsKeyIndent) { blockEnd = i; break; }
    }
    const block = lines.slice(start, blockEnd).map((l, i) => (i === 0 ? `${' '.repeat(propIndent)}${l.slice(itemIndent + 2)}` : l));
    const props = {};
    for (let i = 0; i < block.length; i++) {
      const line = block[i];
      if (!line.trim()) continue;
      const indent = line.length - line.trimStart().length;
      if (indent !== propIndent) continue;
      const m = line.trim().match(/^([A-Za-z_-][\w-]*):(?:\s*(.*))?$/);
      if (!m) continue;
      const [, key, rawVal = ''] = m;
      if (rawVal === '|' || rawVal === '|-') {
        const body = [];
        let j = i + 1;
        for (; j < block.length; j++) {
          const b = block[j];
          if (!b.trim()) { body.push(''); continue; }
          if (b.length - b.trimStart().length <= propIndent) break;
          body.push(b.slice(propIndent + 2));
        }
        props[key] = body.join('\n').trimEnd();
        i = j - 1;
      } else if (rawVal === '' && (key === 'env' || key === 'with')) {
        const map = {};
        let j = i + 1;
        for (; j < block.length; j++) {
          const b = block[j];
          if (!b.trim()) continue;
          const bi = b.length - b.trimStart().length;
          if (bi <= propIndent) break;
          const cm = b.trim().match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
          if (cm && bi === propIndent + 2) map[cm[1]] = cm[2].trim();
        }
        props[key] = map;
        i = j - 1;
      } else {
        props[key] = rawVal.trim();
      }
    }
    return {
      text: block.join('\n'),
      name: props.name || '',
      id: props.id || '',
      ifCond: (props.if || '').replace(/^\$\{\{\s*|\s*\}\}$/g, '').trim(),
      uses: props.uses || '',
      run: props.run || '',
      env: props.env && typeof props.env === 'object' ? props.env : {},
      with: props.with && typeof props.with === 'object' ? props.with : {},
    };
  });
}

const unquote = (v) => String(v || '').replace(/^["']|["']$/g, '');

/**
 * Pure safety contract for running PRIVATE position-tracking code on a PUBLIC
 * runner. Returns human-readable violation strings; [] means all hold.
 * Tested directly against in-memory regressions (negative controls below).
 */
export function findSafetyViolations(source) {
  const bad = [];
  const steps = parseSteps(source);

  if (!/cron:\s*["']?\*\/30 2-8 \* \* 1-5["']?/.test(source)) bad.push('cron must be */30 2-8 * * 1-5 (VN trading hours Mon-Fri only, never weekends)');
  const tm = source.match(/timeout-minutes:\s*(\d+)/);
  if (!tm || Number(tm[1]) < 1 || Number(tm[1]) > 15) bad.push('job timeout-minutes must be set between 1 and 15');
  if (!/contents:\s*read/.test(source) || /issues:\s*write/.test(source) || /contents:\s*write/.test(source)) {
    bad.push('store GITHUB_TOKEN must have contents: read only (never issues: write or contents: write)');
  }
  if (!/cancel-in-progress:\s*false/.test(source) || /cancel-in-progress:\s*true/.test(source)) {
    bad.push('concurrency must not cancel an in-flight watch/mail run');
  }
  if (/GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/.test(source)) {
    bad.push('GH_TOKEN must never be github.token on this delegated job');
  }
  if (!source.includes('secrets.WAKEUP_STOCK_PAT')) bad.push('workflow must use secrets.WAKEUP_STOCK_PAT');

  const ghRepoLines = [...source.matchAll(/^\s*GH_REPO:\s*(.+)$/gm)].map((m) => m[1].trim());
  if (ghRepoLines.length < 2 || !ghRepoLines.every((v) => unquote(v) === PRIVATE_REPO)) {
    bad.push(`every GH_REPO must be pinned to ${PRIVATE_REPO} (never github.repository -> would file [stock-watch] issues on public store)`);
  }

  const checkouts = steps.filter((s) => s.uses.startsWith('actions/checkout'));
  if (checkouts.length < 2 || !checkouts.every((s) => unquote(s.with['persist-credentials']) === 'false')) {
    bad.push('every actions/checkout must set persist-credentials: false');
  }
  const privateCheckout = checkouts.find((s) => s.with.repository === PRIVATE_REPO);
  if (!privateCheckout || privateCheckout.with.path !== 'wakeup' || privateCheckout.with.token !== PAT_EXPR) {
    bad.push('private wakeup checkout must use repository, path: wakeup and token: secrets.WAKEUP_STOCK_PAT');
  }

  const preflight = steps.find((s) => s.id === 'preflight');
  if (!preflight) bad.push('missing preflight step with id: preflight');
  const afterPreflight = preflight ? steps.slice(steps.indexOf(preflight) + 1) : [];
  if (afterPreflight.length < 5 || !afterPreflight.every((s) => s.ifCond === GUARD_IF)) {
    bad.push(`every step after preflight must be guarded with if: ${GUARD_IF}`);
  }

  const watch = steps.find((s) => s.run.includes('stock-watch.mjs') && !s.run.includes('stock-mail.mjs'));
  if (!watch || !watch.run.includes('unset GITHUB_STEP_SUMMARY')) {
    bad.push('watch run block must unset GITHUB_STEP_SUMMARY so quote summaries never land on the public run page');
  }
  if (watch && unquote(watch.env.GH_TOKEN || '') !== PAT_EXPR) bad.push('watch step GH_TOKEN must be the scoped PAT');

  const mail = steps.find((s) => s.run.includes('node scripts/stock-mail.mjs') && !s.run.includes('node --test'));
  if (!mail) bad.push('missing stock-mail.mjs step');
  else {
    if (unquote(mail.env.STOCK_QUIET_LOG) !== '1') bad.push('mail step must set STOCK_QUIET_LOG: "1" so position notes are not printed to public logs');
    const stateTitle = unquote(mail.env.STOCK_MAIL_STATE_ISSUE);
    if (!stateTitle || stateTitle.includes('sell-target')) bad.push('STOCK_MAIL_STATE_ISSUE must be set and must never contain sell-target');
    if (unquote(mail.env.GH_TOKEN || '') !== PAT_EXPR) bad.push('mail step GH_TOKEN must be the scoped PAT');
  }

  if (!source.includes('node scripts/gha-read-render-secret.mjs')) {
    bad.push('must reuse scripts/gha-read-render-secret.mjs to read the fresh Render Resend key');
  }
  return bad;
}

// --- Static + negative-control tests ---------------------------------------

test('stock delegate: workflow tồn tại, chạy đúng khung giờ và qua toàn bộ kiểm tra an toàn chạy hộ', () => {
  const src = readWorkflow();
  assert.deepEqual(findSafetyViolations(src), []);
  const steps = parseSteps(src);
  const guarded = steps.filter((s) => s.ifCond === GUARD_IF);
  assert.equal(guarded.length, 6, `expected 6 guarded steps, got ${guarded.map((s) => s.name).join(' | ')}`);
  if (process.env.APP_URL) {
    try { assert.ok(!src.includes(new URL(process.env.APP_URL).hostname), 'workflow must not hardcode APP_URL host'); } catch { /* fixture URL always parseable */ }
  }
});

test('stock delegate negative controls: validator đỏ khi rò rỉ quyền/ghi nhật ký hoặc nhắm nhầm repo', () => {
  const clean = readWorkflow();
  assert.deepEqual(findSafetyViolations(clean), [], 'precondition: clean workflow is safe');

  const mutations = [
    ['alert issue rơi vào repo public', (s) => s.replaceAll(`GH_REPO: ${PRIVATE_REPO}`, 'GH_REPO: ${{ github.repository }}')],
    ['dùng github.token cho gh thay vì PAT', (s) => s.replace('GH_TOKEN: ${{ secrets.WAKEUP_STOCK_PAT }}', 'GH_TOKEN: ${{ github.token }}')],
    ['tắt STOCK_QUIET_LOG để thân mail lộ ghi chú vị thế', (s) => s.replace(/STOCK_QUIET_LOG:\s*"1"/, 'STOCK_QUIET_LOG: "0"')],
    ['không unset GITHUB_STEP_SUMMARY', (s) => s.replace(/unset GITHUB_STEP_SUMMARY\r?\n/, '')],
    ['lưu PAT vào git config trên runner', (s) => s.replaceAll('persist-credentials: false', 'persist-credentials: true')],
    ['cấp issues: write cho GITHUB_TOKEN của store', (s) => s.replace(/(\s+)contents: read\r?\n/, (m, sp) => `${m}${sp}issues: write\n`)],
    ['bỏ guard if của bước watch để chạy mù khi thiếu PAT', (s) => {
      const target = '      - name: run price watch on private rules\n        if: steps.preflight.outputs.enabled == \'true\'\n';
      assert.ok(s.includes(target), 'mutation anchor must exist');
      return s.replace(target, '      - name: run price watch on private rules\n');
    }],
    ['cron chạy cả cuối tuần', (s) => s.replace('cron: "*/30 2-8 * * 1-5"', 'cron: "*/30 2-8 * * *"')],
    ['đổi tên state issue thành chứa sell-target đánh thức máy nhà', (s) => s.replace('STOCK_MAIL_STATE_ISSUE: "[stock-mail] state auto do-not-edit"', 'STOCK_MAIL_STATE_ISSUE: "[stock-watch] sell-target state"')],
  ];

  for (const [label, mutate] of mutations) {
    const mutated = mutate(clean);
    assert.notEqual(mutated, clean, `mutation must change text: ${label}`);
    assert.ok(findSafetyViolations(mutated).length > 0, `validator PHẢI bắt lỗi: ${label}`);
  }
});

// --- Real bash execution of the workflow's own run blocks -------------------

const bashBin = process.platform === 'win32'
  ? (['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'].find((p) => existsSync(p)) || 'bash')
  : 'bash';
const toBashPath = (p) => p.replace(/\\/g, '/');

function runBash(script, extraEnv = {}, timeout = 30000) {
  return spawnSync(bashBin, ['-c', script], {
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
    timeout,
  });
}

test('stock delegate bash: mọi khối run đều qua cú pháp bash -n', () => {
  const steps = parseSteps(readWorkflow()).filter((s) => s.run);
  assert.ok(steps.length >= 4, `expected run steps to syntax-check, got ${steps.length}`);
  const dir = mkdtempSync(path.join(tmpdir(), 'stock-bash-syntax-'));
  try {
    steps.forEach((s, i) => {
      const file = path.join(dir, `step-${i}.sh`);
      writeFileSync(file, s.run, 'utf8');
      const res = runBash(`bash -n "${toBashPath(file)}"`, {}, 15000);
      assert.equal(res.status, 0, `bash -n failed on "${s.name}" (${s.run}):\n${res.stderr}`);
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stock delegate preflight bash: chưa đặt PAT thì lịch tự động exit 0 không spam mail lỗi, chạy tay thì báo lỗi rõ', () => {
  const preflight = parseSteps(readWorkflow()).find((s) => s.id === 'preflight');
  assert.ok(preflight && preflight.run, 'preflight run script found');
  const dir = mkdtempSync(path.join(tmpdir(), 'stock-preflight-'));
  try {
    const outFile = path.join(dir, 'gh-output.txt');
    const runCase = (event, pat) => {
      writeFileSync(outFile, '', 'utf8');
      const res = runBash(preflight.run, {
        GITHUB_EVENT_NAME: event,
        GITHUB_OUTPUT: toBashPath(outFile),
        WAKEUP_STOCK_PAT: pat,
      });
      return { ...res, output: readFileSync(outFile, 'utf8') };
    };

    const schedNoPat = runCase('schedule', '');
    assert.equal(schedNoPat.status, 0, schedNoPat.stderr);
    assert.match(schedNoPat.output, /enabled=false/);
    assert.match(schedNoPat.stdout + schedNoPat.stderr, /::notice::/);
    assert.ok(!(schedNoPat.stdout + schedNoPat.stderr).includes('::error::'), 'schedule skip must not emit ::error::');

    const manualNoPat = runCase('workflow_dispatch', '');
    assert.equal(manualNoPat.status, 1, 'manual dispatch without PAT must fail visibly');
    assert.match(manualNoPat.stdout + manualNoPat.stderr, /::error::WAKEUP_STOCK_PAT/);
    assert.ok((manualNoPat.stdout + manualNoPat.stderr).includes(PRIVATE_REPO));
    assert.match(manualNoPat.stdout + manualNoPat.stderr, /Contents/);
    assert.match(manualNoPat.stdout + manualNoPat.stderr, /Issues/);

    const withPat = runCase('schedule', 'github_pat_fixture_not_real');
    assert.equal(withPat.status, 0, withPat.stderr);
    assert.match(withPat.output, /enabled=true/);
    assert.ok(!withPat.output.includes('enabled=false'));
    assert.ok(!(withPat.stdout + withPat.stderr).includes('github_pat_fixture_not_real'), 'PAT value must never be echoed to logs');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('stock delegate mail bash: truyền đúng env cho stock-mail.mjs (key Render mới thắng fallback, MANUAL_RUN, quiet log, GH_REPO private)', () => {
  const mail = parseSteps(readWorkflow()).find((s) => s.run.includes('node scripts/stock-mail.mjs') && !s.run.includes('node --test'));
  assert.ok(mail, 'mail step found');
  assert.ok(!/\b(env|printenv)\b/.test(mail.run), 'mail run block must never dump environment');
  assert.ok(!mail.run.includes('set -x') && !/\becho\b[^\n]*RESEND/.test(mail.run), 'mail run block must never echo Resend key');

  const dir = mkdtempSync(path.join(tmpdir(), 'stock-mail-env-'));
  try {
    const fakeBin = path.join(dir, 'bin');
    mkdirSync(fakeBin, { recursive: true });
    const stub = '#!/bin/bash\nprintf "ARGS=%s\\nMANUAL_RUN=%s\\nRESEND_API_KEY=%s\\nSTOCK_QUIET_LOG=%s\\nGH_REPO=%s\\nSTATE_ISSUE=%s\\n" "$*" "$MANUAL_RUN" "$RESEND_API_KEY" "$STOCK_QUIET_LOG" "$GH_REPO" "$STOCK_MAIL_STATE_ISSUE"\n';
    writeFileSync(path.join(fakeBin, 'node'), stub, 'utf8');
    chmodSync(path.join(fakeBin, 'node'), 0o755);

    const stepEnv = {};
    for (const [k, raw] of Object.entries(mail.env)) {
      const v = unquote(raw);
      if (v === '${{ secrets.RESEND_API_KEY }}') stepEnv.RESEND_FALLBACK_KEY = 'store-secret-fallback-key';
      else if (v === '${{ secrets.SUPPORT_EMAIL }}') stepEnv.SUPPORT_EMAIL = 'owner@example.test';
      else if (v === '${{ secrets.EMAIL_FROM }}') stepEnv.EMAIL_FROM = 'alerts@example.test';
      else if (v === PAT_EXPR) stepEnv[k] = 'github_pat_fixture_not_real';
      else if (v === '${{ inputs.manual }}') stepEnv[k] = '';
      else stepEnv[k] = v;
    }

    const runMailStep = ({ event, manualInput, resendFromGithubEnv }) => {
      const res = runBash(mail.run, {
        ...stepEnv,
        PATH: `${fakeBin}${path.delimiter}${process.env.PATH}`,
        GITHUB_EVENT_NAME: event,
        MANUAL_INPUT: manualInput,
        RESEND_API_KEY: resendFromGithubEnv || '',
      });
      assert.equal(res.status, 0, `mail step bash failed:\n${res.stdout}\n${res.stderr}`);
      const parsed = {};
      for (const line of res.stdout.split(/\r?\n/)) {
        const i = line.indexOf('=');
        if (i > 0) parsed[line.slice(0, i)] = line.slice(i + 1);
      }
      return parsed;
    };

    const p1 = runMailStep({ event: 'schedule', manualInput: '', resendFromGithubEnv: 'render-fresh-resend-key' });
    assert.match(p1.ARGS || '', /scripts\/stock-mail\.mjs/);
    assert.equal(p1.RESEND_API_KEY, 'render-fresh-resend-key');
    assert.equal(p1.MANUAL_RUN, 'false');
    assert.equal(p1.STOCK_QUIET_LOG, '1');
    assert.equal(p1.GH_REPO, PRIVATE_REPO);
    assert.ok(p1.STATE_ISSUE.length > 0 && !p1.STATE_ISSUE.includes('sell-target'));

    const p2 = runMailStep({ event: 'schedule', manualInput: 'false', resendFromGithubEnv: '' });
    assert.equal(p2.RESEND_API_KEY, 'store-secret-fallback-key');
    assert.equal(p2.MANUAL_RUN, 'false');

    assert.equal(runMailStep({ event: 'workflow_dispatch', manualInput: 'true', resendFromGithubEnv: '' }).MANUAL_RUN, 'true');
    assert.equal(runMailStep({ event: 'workflow_dispatch', manualInput: 'false', resendFromGithubEnv: '' }).MANUAL_RUN, 'false');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
