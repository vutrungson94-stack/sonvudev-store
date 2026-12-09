import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-nurture-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = '';
process.env.SUPABASE_SERVICE_ROLE_KEY = '';
process.env.RESEND_API_KEY = '';

const { nextNurtureStep, pruneLeads } = await import('../src/nurture.mjs');
const { freeLeadOutboxPath } = await import('../src/freebies.mjs');
const { notifyNurture, outboxPath } = await import('../src/notify.js');

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);
const daysAgo = (n) => new Date(NOW - n * DAY).toISOString();

test.after(async () => {
  await fs.rm(tempDir, { recursive: true, force: true });
});

test('nextNurtureStep: mốc 2 ngày, rồi cách 5 ngày, rồi cách 7 ngày', () => {
  // Step 0 -> 1 sau 2 ngày kể từ lúc đăng ký tải miễn phí.
  assert.equal(nextNurtureStep({ created_at: daysAgo(1), nurture_step: 0 }, NOW), 0, 'mới 1 ngày: chưa gửi');
  assert.equal(nextNurtureStep({ created_at: daysAgo(2), nurture_step: 0 }, NOW), 1, 'đúng 2 ngày: đến hạn bước 1');
  // Step 1 -> 2 sau 5 ngày kể từ lần gửi trước (nurture_updated_at), không kể từ ngày tạo.
  assert.equal(nextNurtureStep({ created_at: daysAgo(10), nurture_step: 1, nurture_updated_at: daysAgo(4) }, NOW), 0,
    'bước 1 mới gửi 4 ngày trước: chưa tới hạn');
  assert.equal(nextNurtureStep({ created_at: daysAgo(10), nurture_step: 1, nurture_updated_at: daysAgo(5) }, NOW), 2);
  // Step 2 -> 3 sau 7 ngày.
  assert.equal(nextNurtureStep({ created_at: daysAgo(30), nurture_step: 2, nurture_updated_at: daysAgo(6) }, NOW), 0);
  assert.equal(nextNurtureStep({ created_at: daysAgo(30), nurture_step: 2, nurture_updated_at: daysAgo(7) }, NOW), 3);
  // Đã xong chuỗi hoặc đã đóng (99) thì không bao giờ gửi nữa.
  assert.equal(nextNurtureStep({ created_at: daysAgo(40), nurture_step: 3, nurture_updated_at: daysAgo(9) }, NOW), 0);
  assert.equal(nextNurtureStep({ created_at: daysAgo(40), nurture_step: 99, nurture_updated_at: daysAgo(9) }, NOW), 0);
  // Lead tương lai (đồng hồ lệch) không bao giờ âm hạn.
  assert.equal(nextNurtureStep({ created_at: new Date(NOW + DAY).toISOString(), nurture_step: 0 }, NOW), 0);
});

test('notifyNurture bước 1 tiếng Việt chứa link hướng dẫn và ghi ra outbox', async () => {
  const result = await notifyNurture(
    { email: 'lead@example.com', slug: 'spark-capacity-tester-pro', lang: 'vi' },
    1,
    {
      productName: 'Spark Capacity Tester',
      productUrl: 'https://shop.example/product/spark-capacity-tester-pro',
      guideUrl: 'https://shop.example/blog/kiem-tra-dung-luong-usb',
    },
  );
  assert.equal(result.sent, true, `gửi outbox phải thành công: ${JSON.stringify(result)}`);
  const files = await fs.readdir(outboxPath);
  const hit = files.find((f) => f.endsWith('.txt') && f.includes('nurture'));
  assert.ok(hit, `phải có file outbox nurture, thấy: ${files.join(', ')}`);
  const body = await fs.readFile(path.join(outboxPath, hit), 'utf8');
  assert.ok(body.includes('Spark Capacity Tester'), 'thư nhắc tên công cụ đã tải');
  assert.ok(body.includes('https://shop.example/blog/kiem-tra-dung-luong-usb'), 'thư chứa link hướng dẫn');
  assert.ok(body.includes('phản hồi thật'), 'bước 1 mời phản hồi thật cho mọi trải nghiệm, không phân luồng theo mức hài lòng');
});

test('notifyNurture bước 2 tiếng Anh giới thiệu sản phẩm trả phí liên quan, không bịa giảm giá', async () => {
  const result = await notifyNurture(
    { email: 'lead2@example.com', slug: 'spark-capacity-tester-pro', lang: 'en' },
    2,
    {
      productName: 'Spark Capacity Tester',
      productUrl: 'https://shop.example/product/spark-capacity-tester-pro',
      guideUrl: 'https://shop.example/blog/kiem-tra-dung-luong-usb',
      relatedName: 'PC Cleanup',
      relatedUrl: 'https://shop.example/product/pc-cleanup',
    },
  );
  assert.equal(result.sent, true, JSON.stringify(result));
  const files = await fs.readdir(outbookDirSafe(outboxPath));
  const hit = files.find((f) => f.endsWith('.txt') && f.includes('nurture-2'));
  assert.ok(hit, `phải có file outbox bước 2, thấy: ${files.join(', ')}`);
  const body = await fs.readFile(path.join(outboxPath, hit), 'utf8');
  assert.ok(body.includes('PC Cleanup'), 'thư nhắc sản phẩm trả phí liên quan');
  assert.ok(body.includes('https://shop.example/product/pc-cleanup'), 'thư chứa link sản phẩm liên quan');
  assert.ok(!/%\s*off/i.test(body), 'không được bịa phần trăm giảm giá');
});

test('notifyNurture bước 3 cho lead .NET và Spark nhắc RAMCleaner, lead MouseWheel thì không', async () => {
  const dotnet = await notifyNurture(
    { email: 'dotnet-lead@example.com', slug: 'free', product_slug: 'dotnet-sdk-portable-updater', lang: 'vi' },
    3,
    { productName: '.NET SDK Portable Updater', productUrl: 'https://shop.example/product/dotnet-sdk-portable-updater' },
  );
  assert.equal(dotnet.sent, true, JSON.stringify(dotnet));
  const files = await fs.readdir(outboxPath);
  const hit = files.find((f) => f.endsWith('.txt') && f.includes('dotnet-lead@example.com'));
  assert.ok(hit, `phải có outbox của lead .NET, thấy: ${files.join(', ')}`);
  const body = await fs.readFile(path.join(outboxPath, hit), 'utf8');
  assert.ok(body.includes('RAMCleaner'), 'email cuối chuỗi cho lead .NET phải nhắc RAMCleaner');
  assert.ok(body.includes('/product/ramcleaner-personal'), 'email chứa link sản phẩm RAMCleaner');

  const spark = await notifyNurture(
    { email: 'spark-lead@example.com', slug: 'spark-capacity-tester-pro', lang: 'vi' },
    3,
    { productName: 'Spark Capacity Tester', productUrl: 'https://shop.example/product/spark-capacity-tester-pro' },
  );
  assert.equal(spark.sent, true, JSON.stringify(spark));
  const files2 = await fs.readdir(outboxPath);
  const hit2 = files2.find((f) => f.endsWith('.txt') && f.includes('spark-lead@example.com'));
  const body2 = await fs.readFile(path.join(outboxPath, hit2), 'utf8');
  assert.ok(body2.includes('RAMCleaner'), 'lead Spark (kỹ thuật viên/kiểm tra ổ) cũng được nhắc RAMCleaner ở email cuối');

  const other = await notifyNurture(
    { email: 'mouse-lead@example.com', slug: 'mousewheel-vba', lang: 'vi' },
    3,
    { productName: 'MouseWheel for VBA', productUrl: 'https://shop.example/product/mousewheel-vba' },
  );
  assert.equal(other.sent, true, JSON.stringify(other));
  const hit3 = (await fs.readdir(outboxPath)).find((f) => f.endsWith('.txt') && f.includes('mouse-lead@example.com'));
  const body3 = await fs.readFile(path.join(outboxPath, hit3), 'utf8');
  assert.ok(!body3.includes('RAMCleaner'), 'lead MouseWheel không được nhắc RAMCleaner ở bước 3');
});

test('notifyNurture dùng khoá idempotency riêng theo từng lead', async () => {
  const ctx = { productName: 'Spark Capacity Tester', productUrl: 'https://shop.example/product/spark-capacity-tester-pro' };
  await notifyNurture({ email: 'alpha@example.com', slug: 'free', product_slug: 'spark-capacity-tester-pro', lang: 'en' }, 1, ctx);
  await notifyNurture({ email: 'beta@example.com', slug: 'free', product_slug: 'spark-capacity-tester-pro', lang: 'en' }, 1, ctx);
  const files = await fs.readdir(outboxPath);
  const alpha = files.filter((f) => f.includes('alpha@example.com'));
  const beta = files.filter((f) => f.includes('beta@example.com'));
  assert.ok(alpha.length >= 1, `phải có outbox riêng cho alpha: ${files.join(', ')}`);
  assert.ok(beta.length >= 1, `phải có outbox riêng cho beta: ${files.join(', ')}`);
  assert.notEqual(alpha[0], beta[0], 'hai lead cùng bước phải có tên outbox khác nhau');
});

test('pruneLeads xoá lead outbox hết hạn và giữ lead mới', async () => {
  const oldLine = JSON.stringify({ email: 'old@example.com', createdAt: new Date(NOW - 100 * DAY).toISOString() });
  const freshLine = JSON.stringify({ email: 'new@example.com', createdAt: new Date(NOW - 10 * DAY).toISOString() });
  await fs.mkdir(path.dirname(freeLeadOutboxPath), { recursive: true });
  await fs.writeFile(freeLeadOutboxPath, `${oldLine}\n${freshLine}\n`, 'utf8');
  const result = await pruneLeads(NOW);
  assert.equal(result.deletedOutbox, 1, 'chỉ bản ghi quá 90 ngày mới bị xoá');
  const left = await fs.readFile(freeLeadOutboxPath, 'utf8');
  assert.ok(left.includes('new@example.com') && !left.includes('old@example.com'),
    'file outbox phải giữ lead mới và bỏ lead cũ');
});

function outbookDirSafe(p) { return p; }
