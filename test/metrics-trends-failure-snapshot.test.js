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
const execFileAsync = promisify(execFile);

// Regression: scheduled run 52278078890 (2026-12-28) failed metrics:trends on
// the Monday DORA refresh and exited BEFORE analyzeTrends() appended the daily
// snapshot. metrics-trends.yml commits its snapshot with `if: always()` so a
// failing gate must not throw away the point that grows the SPC series. This
// fixture forces one regression (`tests` 99999 -> 0) and proves the gate still
// fails (exit 1) while the snapshot is recorded.
test('metrics --trends: gate đỏ vẫn ghi snapshot vào metrics-trends.json (không mất điểm SPC)', async () => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'svd-metrics-'));
  try {
    await mkdir(path.join(tmp, 'scripts', 'lib'), { recursive: true });
    await mkdir(path.join(tmp, 'src'), { recursive: true });
    await copyFile(path.join(root, 'scripts', 'metrics.mjs'), path.join(tmp, 'scripts', 'metrics.mjs'));
    await copyFile(path.join(root, 'scripts', 'lib', 'files.mjs'), path.join(tmp, 'scripts', 'lib', 'files.mjs'));
    await writeFile(path.join(tmp, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0', dependencies: {} }));
    await writeFile(path.join(tmp, 'src', 'pages.js'), 'export function notTheRenderer() {}\n');
    await writeFile(
      path.join(tmp, 'metrics-baseline.json'),
      JSON.stringify({ generatedAt: '2026-12-30T00:00:00.000Z', measurements: { tests: { value: 99999 } } }),
    );
    await writeFile(
      path.join(tmp, 'metrics-trends.json'),
      JSON.stringify({ schema: 3, history: [] }),
    );

    let failure = null;
    try {
      await execFileAsync(process.execPath, [path.join(tmp, 'scripts', 'metrics.mjs'), '--trends'], {
        cwd: tmp,
        timeout: 60000,
      });
    } catch (err) {
      failure = err;
    }
    assert.ok(failure, 'cổng metrics phải exit 1 khi có hồi quy');
    assert.equal(failure.code, 1, 'exit code phải giữ nguyên 1');
    assert.match(String(failure.stderr), /FAIL .*chi so lui ve/, 'thông báo hồi quy vẫn được in');

    const trends = JSON.parse(await readFile(path.join(tmp, 'metrics-trends.json'), 'utf8'));
    assert.equal(trends.history.length, 1, 'snapshot phải được ghi dù cổng đỏ');
    assert.equal(trends.history[0].measurements.tests, 0);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
