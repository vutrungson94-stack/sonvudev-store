import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import './helpers/env.mjs';

// The guide must tell a buyer what happens AFTER the updater downloads the SDK:
// it reuses DOTNET_ROOT when present, otherwise installs beside the exe, and
// `dotnet --list-sdks` verifies the result. Without this, a customer who had
// an SDK already got a second copy in their downloads folder with no warning.

const post = JSON.parse(readFileSync(new URL('../src/blog-posts/cai-dotnet-sdk-khong-admin.json', import.meta.url), 'utf8'));

test('mọi ngôn ngữ đều có hướng dẫn sau khi cập nhật', () => {
  for (const suffix of ['Vi', 'En', 'De', 'Es', 'Fr', 'Ja', 'ZhCN']) {
    const key = 'content' + suffix;
    const content = post[key];
    assert.ok(typeof content === 'string' && content.length > 200, `${key} thiếu nội dung`);
    for (const phrase of ['DOTNET_ROOT', 'dotnet --list-sdks', '-Dir', '-SetEnv', '-Schedule', 'Task Scheduler']) {
      assert.ok(content.includes(phrase), `${key} thiếu hướng dẫn "${phrase}"`);
    }
  }
});

test('đoạn hướng dẫn mới không hứa đổi PATH máy hay cấp quyền admin', () => {
  const vi = post.contentVi;
  const start = vi.indexOf('<h2>Sau khi cập nhật</h2>');
  assert.ok(start >= 0, 'phải có đoạn hướng dẫn mới');
  const next = vi.indexOf('<h2', start + 1);
  const section = vi.slice(start, next < 0 ? vi.length : next);
  assert.match(section, /phạm vi người dùng/, 'chỉ ghi env ở user scope, không máy');
  assert.ok(!/quyền Administrator|Tự động cấp quyền/.test(section), 'đoạn mới không hứa cấp quyền admin');
});
