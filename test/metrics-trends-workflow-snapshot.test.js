import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, copyFile, writeFile, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflowFile = path.join(root, '.github', 'workflows', 'metrics-trends.yml');
const execFileAsync = promisify(execFile);

const MEASURE_STEP = 'measure and analyse';
const L5_STEP = 'L5 measurement modules';
const COMMIT_STEP = 'commit the snapshot';

// Workflow steps in metrics-trends.yml all start at exactly 6 spaces (`      - `);
// their keys sit at 8 spaces and `run: |` bodies at 10 spaces.
function parseSteps(workflowText) {
  const lines = workflowText.split(/\r?\n/);
  const starts = [];
  lines.forEach((line, i) => {
    if (/^ {6}- /.test(line)) starts.push(i);
  });
  return starts.map((start, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    const slice = lines.slice(start, end);
    const block = slice.join('\n');
    const firstKey = slice[0].slice(8).trim();
    const firstNameMatch = firstKey.match(/^name:\s*(.+)$/);
    const laterNameMatch = block.match(/^ {8}name:\s*(.+)$/m);
    const name = firstNameMatch ? firstNameMatch[1].trim() : (laterNameMatch ? laterNameMatch[1].trim() : null);
    const ifMatch = block.match(/^ {8}if:\s*(.+)$/m);
    return {
      start,
      end,
      slice,
      block,
      name,
      key: name || firstKey,
      ifExpr: ifMatch ? ifMatch[1].trim() : null,
      continueOnError: /^ {8}continue-on-error:\s*true\b/m.test(block),
    };
  });
}

const normalizeIf = (expr) => String(expr || '')
  .replace(/^\$\{\{\s*/, '')
  .replace(/\s*\}\}$/, '')
  .replace(/\s+/g, '');

// Minimal GitHub Actions step-`if` evaluator supporting only the expressions used
// by this workflow (throws on anything else so a new syntax can never silently
// simulate as green). Models run 52278078890's observed behavior: a failed step
// without continue-on-error makes job conclusion `failure` even when a later
// `if: always()` / `if: !cancelled()` step runs and succeeds.
function simulateWorkflow(workflowText, outcomes = {}, { cancelled = false } = {}) {
  let jobFailed = false;
  const executed = {};
  for (const step of parseSteps(workflowText)) {
    const cond = normalizeIf(step.ifExpr || 'success()');
    let shouldRun;
    if (cond === 'success()') shouldRun = !cancelled && !jobFailed;
    else if (cond === '!cancelled()') shouldRun = !cancelled;
    else if (cond === 'always()') shouldRun = true;
    else throw new Error(`Unsupported if expression in simulator: ${step.ifExpr}`);

    executed[step.key] = shouldRun;
    if (shouldRun) {
      const outcome = outcomes[step.name] || 'success';
      if (outcome === 'failure' && !step.continueOnError) jobFailed = true;
    }
  }
  return { executed, jobConclusion: jobFailed ? 'failure' : 'success' };
}

function findSnapshotStepViolations(workflowText) {
  const problems = [];
  const steps = parseSteps(workflowText);
  const byName = (n) => steps.find((s) => s.name === n);
  const measure = byName(MEASURE_STEP);
  const l5 = byName(L5_STEP);
  const commit = byName(COMMIT_STEP);

  if (!measure || !l5 || !commit) {
    problems.push('missing one of measure and analyse / L5 measurement modules / commit the snapshot steps');
    return problems;
  }
  if (!(steps.indexOf(measure) < steps.indexOf(l5) && steps.indexOf(l5) < steps.indexOf(commit))) {
    problems.push('steps out of order: expected measure and analyse -> L5 measurement modules -> commit the snapshot');
  }
  if (!measure.block.includes('npm run metrics:trends')) {
    problems.push(`${MEASURE_STEP} no longer runs npm run metrics:trends`);
  }
  if (!l5.block.includes('npm run spc:check')) {
    problems.push(`${L5_STEP} no longer runs npm run spc:check`);
  }
  if (normalizeIf(l5.ifExpr) !== '!cancelled()') {
    problems.push(`${L5_STEP} must use if: \${{ !cancelled() }} so metrics-spc.json is recomputed after a failed metrics:trends (got ${l5.ifExpr || '<no if>'})`);
  }
  if (normalizeIf(commit.ifExpr) !== 'always()') {
    problems.push(`${COMMIT_STEP} must keep if: always() (got ${commit.ifExpr || '<no if>'})`);
  }
  if (workflowText.includes('continue-on-error')) {
    problems.push('workflow must not use continue-on-error');
  }
  if (workflowText.includes('|| true')) {
    problems.push('workflow must not mask failures with || true');
  }
  return problems;
}

function mutateStep(workflowText, stepName, transform) {
  const lines = workflowText.split('\n');
  const step = parseSteps(workflowText).find((s) => s.name === stepName);
  assert.ok(step, `mutation target step not found: ${stepName}`);
  lines.splice(step.start, step.end - step.start, ...transform(step.slice));
  return lines.join('\n');
}

const setStepIf = (slice, expr) => {
  const withoutIf = slice.filter((l) => !/^ {8}if:/.test(l));
  if (!expr) return withoutIf;
  return [withoutIf[0], `        if: ${expr}`, ...withoutIf.slice(1)];
};

const runNode = async (cwd, scriptRel, args = []) => {
  try {
    const r = await execFileAsync(process.execPath, [path.join(cwd, scriptRel), ...args], { cwd, timeout: 60000 });
    return { code: 0, stdout: r.stdout, stderr: r.stderr };
  } catch (err) {
    return { code: typeof err.code === 'number' ? err.code : 1, stdout: String(err.stdout || ''), stderr: String(err.stderr || '') };
  }
};

test('metrics-trends.yml: spc:check chạy kể cả khi metrics:trends đỏ, cổng vẫn đỏ và tôn trọng cancel', async () => {
  const text = await readFile(workflowFile, 'utf8');
  assert.deepEqual(findSnapshotStepViolations(text), []);

  const greenDay = simulateWorkflow(text);
  assert.equal(greenDay.executed[L5_STEP], true);
  assert.equal(greenDay.executed[COMMIT_STEP], true);
  assert.equal(greenDay.jobConclusion, 'success');

  // Exact run 52278078890 shape after d7bf69b: metrics:trends exits 1 after
  // appending to metrics-trends.json; L5 modules must still run spc:check so
  // metrics-spc.json grows too, and commit must still commit — with job red.
  const mondayRegress = simulateWorkflow(text, { [MEASURE_STEP]: 'failure' });
  assert.equal(mondayRegress.executed[L5_STEP], true, 'L5 measurement modules phải chạy sau metrics:trends fail');
  assert.equal(mondayRegress.executed[COMMIT_STEP], true, 'commit the snapshot phải chạy để lưu cả hai file');
  assert.equal(mondayRegress.jobConclusion, 'failure', 'job phải kết thúc failure, không được che cổng hồi quy');

  const cancelledRun = simulateWorkflow(text, {}, { cancelled: true });
  assert.equal(cancelledRun.executed[L5_STEP], false, 'không chạy thêm phép đo khi job bị cancel');
});

test('negative controls: bản workflow trước vá và mọi biến thể che cổng đều bị phát hiện', async () => {
  const realText = await readFile(workflowFile, 'utf8');

  // 1. Exact pre-fix shape: L5 measurement modules has no `if` (GitHub default success()).
  const preFix = mutateStep(realText, L5_STEP, (slice) => setStepIf(slice, null));
  assert.ok(findSnapshotStepViolations(preFix).length > 0, 'phải bắt được step L5 thiếu if');
  const preFixSim = simulateWorkflow(preFix, { [MEASURE_STEP]: 'failure' });
  assert.equal(preFixSim.executed[L5_STEP], false, 'bản cũ bị skip L5 khi metrics:trends fail (lỗi gốc đang sửa)');
  assert.equal(preFixSim.executed[COMMIT_STEP], true, 'bản cũ vẫn commit snapshot metrics-trends nhưng thiếu metrics-spc');

  // 2. `if: success()` also skips L5 on regression day.
  const successIf = mutateStep(realText, L5_STEP, (slice) => setStepIf(slice, '${{ success() }}'));
  assert.ok(findSnapshotStepViolations(successIf).length > 0);
  assert.equal(simulateWorkflow(successIf, { [MEASURE_STEP]: 'failure' }).executed[L5_STEP], false);

  // 3. continue-on-error on the metrics gate is forbidden.
  const coe = mutateStep(realText, MEASURE_STEP, (slice) => [slice[0], '        continue-on-error: true', ...slice.slice(1)]);
  assert.ok(findSnapshotStepViolations(coe).some((p) => p.includes('continue-on-error')));

  // 4. `|| true` masking on the metrics gate is forbidden.
  const orelse = mutateStep(realText, MEASURE_STEP, (slice) =>
    slice.map((l) => (l.includes('npm run metrics:trends') ? `${l} || true` : l)));
  assert.ok(findSnapshotStepViolations(orelse).some((p) => p.includes('|| true')));

  // 5. Losing `if: always()` on the commit step drops the snapshot on a red gate.
  const noAlwaysCommit = mutateStep(realText, COMMIT_STEP, (slice) => setStepIf(slice, null));
  assert.ok(findSnapshotStepViolations(noAlwaysCommit).length > 0);
  assert.equal(simulateWorkflow(noAlwaysCommit, { [MEASURE_STEP]: 'failure' }).executed[COMMIT_STEP], false);
});

test('end-to-end fixture Thứ Hai 28/12: metrics:trends exit 1, spc:check chạy theo if thật làm metrics-spc.json tăng n', async () => {
  const realWorkflow = await readFile(workflowFile, 'utf8');
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'svd-spc-wf-'));
  try {
    await mkdir(path.join(tmp, 'scripts', 'lib'), { recursive: true });
    await mkdir(path.join(tmp, 'src'), { recursive: true });
    for (const rel of [
      'scripts/metrics.mjs',
      'scripts/lib/files.mjs',
      'scripts/spc-control-chart.mjs',
      'scripts/lib/spc.mjs',
    ]) {
      await copyFile(path.join(root, rel), path.join(tmp, rel));
    }

    await writeFile(path.join(tmp, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', dependencies: {} }));
    await writeFile(path.join(tmp, 'src', 'pages.js'), 'export function notTheRenderer() {}\n');
    // Exact DORA numbers from failing run 52278078890 on 2026-12-28.
    await writeFile(path.join(tmp, 'metrics-dora.json'), JSON.stringify({
      deploymentFrequency: 25.51,
      leadTimeDays: 0.07,
      changeFailureRate: 0.372,
    }));
    await writeFile(path.join(tmp, 'metrics-baseline.json'), JSON.stringify({
      generatedAt: '2026-12-27T00:00:00.000Z',
      measurements: {
        leadTimeDays: { value: 0.05, direction: 'down' },
        changeFailureRate: { value: 0.3581, direction: 'down' },
      },
    }));

    const rebase = '2026-12-22T00:00:00.000Z';
    const history = ['2026-12-23T09:00:00.000Z', '2026-12-24T09:00:00.000Z', '2026-12-25T09:00:00.000Z', '2026-12-26T09:00:00.000Z']
      .map((timestamp) => ({
        timestamp,
        measurements: { leadTimeDays: 0.05, changeFailureRate: 0.3581, deploymentFrequency: 23.02 },
      }));
    await writeFile(path.join(tmp, 'metrics-trends.json'), JSON.stringify({ schema: 3, rebases: [rebase], history }));

    // Baseline SPC chart before the Monday run: n=4 after rebase.
    const initialSpc = await runNode(tmp, 'scripts/spc-control-chart.mjs');
    assert.equal(initialSpc.code, 0, `spc:check initial failed: ${initialSpc.stderr || initialSpc.stdout}`);
    const readSpc = async () => JSON.parse(await readFile(path.join(tmp, 'metrics-spc.json'), 'utf8'));
    assert.equal((await readSpc()).metrics.leadTimeDays.n, 4);

    // Step `measure and analyse` fails with exit 1 on the DORA regression...
    const trendsRun = await runNode(tmp, 'scripts/metrics.mjs', ['--trends']);
    assert.equal(trendsRun.code, 1, 'cổng hồi quy phải exit 1');
    assert.match(trendsRun.stderr, /chi so lui ve/);
    assert.match(trendsRun.stderr, /leadTimeDays/);

    // ...and still records the point in metrics-trends.json (d7bf69b behavior),
    // while metrics-spc.json is NOT updated by metrics.mjs itself.
    const afterTrends = JSON.parse(await readFile(path.join(tmp, 'metrics-trends.json'), 'utf8'));
    assert.equal(afterTrends.history.length, 5);
    assert.equal(afterTrends.history.at(-1).measurements.leadTimeDays, 0.07);
    assert.equal((await readSpc()).metrics.leadTimeDays.n, 4, 'metrics-spc.json vẫn n=4 nếu bước L5 không chạy');

    // Execute the L5 step only when the REAL workflow `if` says it runs.
    const sim = simulateWorkflow(realWorkflow, { [MEASURE_STEP]: 'failure' });
    assert.equal(sim.executed[L5_STEP], true);
    assert.equal(sim.executed[COMMIT_STEP], true);
    assert.equal(sim.jobConclusion, 'failure', 'commit snapshot xong job vẫn đỏ do bước metrics:trends');

    const spcAfter = await runNode(tmp, 'scripts/spc-control-chart.mjs');
    assert.equal(spcAfter.code, 0, `spc:check sau metrics:trends fail phải chạy được (n<25 chỉ cảnh báo): ${spcAfter.stderr || spcAfter.stdout}`);
    const updatedSpc = await readSpc();
    assert.equal(updatedSpc.metrics.leadTimeDays.n, 5, 'mẫu DORA xấu đi phải được tính vào biểu đồ SPC, không bị lọc bỏ');
    assert.equal(updatedSpc.metrics.changeFailureRate.n, 5);
    assert.equal(updatedSpc.metrics.leadTimeDays.latest, 0.07);
    assert.equal(updatedSpc.sampleSufficient, false, 'n=5 vẫn < 25: chưa kết luận');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
