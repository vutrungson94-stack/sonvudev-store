import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-free-funnel-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.RESEND_API_KEY = '';
await fs.mkdir(path.join(tempDir, 'data'), { recursive: true });
await fs.copyFile(path.join(root, 'data', 'products.json'), path.join(tempDir, 'data', 'products.json'));

const { notifyFreeLead, outboxPath } = await import('../src/notify.js');

test.after(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

async function outboxBodyFor(slugFragment) {
  // Welcome outbox files are named by the deliver id (free-<slug>-welcome),
  // not by recipient — unlike nurture mail.
  const files = await fs.readdir(outboxPath);
  const hit = files.find((f) => f.endsWith('.txt') && f.includes(slugFragment));
  assert.ok(hit, `phải có file outbox welcome cho ${slugFragment}, thấy: ${files.join(', ')}`);
  return fs.readFile(path.join(outboxPath, hit), 'utf8');
}

test('/free: câu upsell là liên kết khám phá về catalog, không phải luồng mua', async () => {
  const html = await fs.readFile(path.join(root, 'public', 'free.html'), 'utf8');
  const line = html.split('\n').find((l) => l.includes('free.upsell')) || '';
  assert.match(line, /<a class="text-link" href="\/\#products">/, 'câu upsell phải bấm được về danh mục sản phẩm');
  assert.doesNotMatch(line, /\?buy=/, 'đây là liên kết khám phá, không được mở form thanh toán');
  assert.match(line, /data-i18n="free\.upsell"/, 'vẫn giữ khoá dịch như cũ');
});

test('email chào mừng nêu tên tool vừa tải và link trang sản phẩm, bỏ copy ổ trống của Spark', async () => {
  const result = await notifyFreeLead('mouse-lead@example.com', 'mousewheel-vba', 'vi');
  assert.equal(result.sent, true, JSON.stringify(result));
  const body = await outboxBodyFor('free-mousewheel-vba-welcome');
  assert.match(body, /MouseWheel/i, 'email phải nêu tool vừa tải');
  assert.match(body, /\/product\/mousewheel-vba/, 'email phải link trang sản phẩm đúng tool');
  assert.doesNotMatch(body, /ổ trống|empty drive/i, 'không gửi hướng dẫn ổ trống (copy Spark) cho tool khác');
});

test('email chào mừng tiếng Anh gắn locale đúng vào link sản phẩm', async () => {
  const result = await notifyFreeLead('dotnet-lead@example.com', 'dotnet-sdk-portable-updater', 'en');
  assert.equal(result.sent, true, JSON.stringify(result));
  const body = await outboxBodyFor('free-dotnet-sdk-portable-updater-welcome');
  assert.match(body, /dotnet-sdk-portable-updater/, 'email EN phải nêu/link đúng tool');
  assert.match(body, /\/en\/product\/dotnet-sdk-portable-updater/, 'link sản phẩm EN phải giữ locale');
});

test('slug chung "free" vẫn gửi bản generic, không bịa sản phẩm', async () => {
  const result = await notifyFreeLead('generic-lead@example.com', 'free', 'vi');
  assert.equal(result.sent, true, JSON.stringify(result));
  const body = await outboxBodyFor('free-free-welcome');
  assert.match(body, /công cụ miễn phí/, 'slug cũ vẫn được bản generic như trước');
  assert.doesNotMatch(body, /\/product\//, 'không bịa link sản phẩm khi không rõ tool');
});
