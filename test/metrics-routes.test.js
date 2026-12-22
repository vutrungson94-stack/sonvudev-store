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
  // Không ghim baseline cụ thể: baseline đổi mỗi lần có tính năng mới hợp lệ.
  // Nếu bộ đếm bỏ sót route dạng mảng thì số mới < baseline và metrics in
  // REGRESSION (đã bị assert trên bắt); ở đây còn kiểm tra số không giảm và
  // vẫn đủ lớn để chứa các route mảng.
  const routesMatch = stdout.match(/routes\s+(\d+) ->\s+(\d+)/);
  assert.ok(routesMatch, 'metrics phải in dòng routes <baseline> -> <hiện tại>');
  assert.ok(Number(routesMatch[2]) >= Number(routesMatch[1]), 'số route không được giảm so với baseline');
  assert.ok(Number(routesMatch[2]) >= 52, 'cả /ads.txt lẫn /app-ads.txt (và các route mảng khác) phải được đếm');
});
