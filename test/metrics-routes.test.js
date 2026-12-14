import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const execFileAsync = promisify(execFile);

// Regression: a07a630 registered /app-ads.txt in array form
// (app.get(["/ads.txt", "/app-ads.txt"], …)). The counter only matched the
// string form, so routes read 51 -> 50, the metrics gate failed, and the
// Render build (npm run build) aborted. The gate must count array paths.
test('metrics: bộ đếm route đọc cả dạng mảng (app.get(["/ads.txt", "/app-ads.txt"]))', async () => {
  const { stdout } = await execFileAsync(process.execPath, ['scripts/metrics.mjs'], { cwd: root, timeout: 120000 });
  assert.doesNotMatch(stdout, /REGRESSION/, 'không chỉ số nào được ghi nhận lùi so với baseline');
  const routesMatch = stdout.match(/routes\s+51 ->\s+(\d+)/);
  assert.ok(routesMatch && Number(routesMatch[1]) >= 52,
    'cả /ads.txt lẫn /app-ads.txt (và các route mảng khác) phải được đếm — trước khi sửa là 50');
});
