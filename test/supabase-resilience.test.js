import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';

// 18/12/2026: Cloudflare in front of Supabase trả 526 nhiều giờ liền và mọi
// lần đọc catalogue thành một trang 500. Các test này ghim hai lớp phòng thủ:
// đọc gặp lỗi chớp tắt thì thử lại, và catalogue giữ bản snapshot cũ khi lần
// làm mới thất bại. Ghi vẫn một phát, trừ khi caller tự khai `retries`.

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-supabase-resilience-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = 'https://sbtestproject.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';

const realFetch = globalThis.fetch;
let handler = async () => { throw new Error('mock fetch chưa được đặt'); };
globalThis.fetch = (url, init) => handler(String(url), init);

const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;

const { supabaseRequest, supabaseCount } = await import('../src/supabase-http.js');
const store = await import('../src/store.js');

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', ...headers },
});

let calls = 0;

test.after(async () => {
  globalThis.fetch = realFetch;
  Date.now = realNow;
  await fs.rm(tempDir, { recursive: true, force: true });
});

test('đọc gặp 526 thì thử lại rồi trả dữ liệu', async () => {
  calls = 0;
  handler = async () => {
    calls += 1;
    return calls < 3 ? new Response('<html>526</html>', { status: 526 }) : json([{ id: 'p1' }]);
  };
  const rows = await supabaseRequest('products?select=*');
  assert.deepEqual(rows, [{ id: 'p1' }]);
  assert.equal(calls, 3, '526 phải được thử tối đa 3 lần');
});

test('lỗi 400 không thử lại', async () => {
  calls = 0;
  handler = async () => {
    calls += 1;
    return json({ message: 'bad request', code: 'PGRST100' }, 400);
  };
  await assert.rejects(() => supabaseRequest('products'), (error) => error.status === 400 && error.code === 'PGRST100');
  assert.equal(calls, 1);
});

test('ghi không tự thử lại; chỉ thử lại khi caller đặt retries', async () => {
  calls = 0;
  handler = async () => {
    calls += 1;
    return new Response('<html>526</html>', { status: 526 });
  };
  await assert.rejects(() => supabaseRequest('orders', { method: 'POST', body: '{}' }));
  assert.equal(calls, 1, 'POST mặc định chỉ gửi một lần');

  calls = 0;
  handler = async () => {
    calls += 1;
    return calls === 1 ? new Response('<html>526</html>', { status: 526 }) : json([{ id: 'o1' }], 201);
  };
  const rows = await supabaseRequest('orders', { method: 'POST', body: '{}', retries: 3 });
  assert.deepEqual(rows, [{ id: 'o1' }]);
  assert.equal(calls, 2);
});

test('đứt kết nối được thử lại, timeout thì không', async () => {
  calls = 0;
  handler = async () => {
    calls += 1;
    if (calls === 1) throw new TypeError('fetch failed');
    return json([]);
  };
  assert.deepEqual(await supabaseRequest('products'), []);
  assert.equal(calls, 2);

  calls = 0;
  handler = async () => {
    calls += 1;
    throw new DOMException('aborted', 'TimeoutError');
  };
  await assert.rejects(() => supabaseRequest('products'), /aborted/);
  assert.equal(calls, 1, 'timeout không được thử lại vì câu lệnh có thể vẫn đang chạy');
});

test('supabaseCount cũng thử lại khi 526', async () => {
  calls = 0;
  handler = async () => {
    calls += 1;
    return calls === 1
      ? new Response('526', { status: 526 })
      : new Response(null, { status: 200, headers: { 'content-range': '0-0/7' } });
  };
  assert.equal(await supabaseCount('orders', 'select=id'), 7);
  assert.equal(calls, 2);
});

const productRow = {
  id: 'demo-id', slug: 'demo', name: 'Demo', price: 99000, currency: 'VND',
  status: 'active', created_at: '2026-01-01T00:00:00.000Z',
};

test('catalogue giữ bản cũ khi Supabase 526 sau khi hết TTL', async () => {
  store.invalidateCatalogue();
  calls = 0;
  handler = async (url) => {
    calls += 1;
    assert.match(url, /\/rest\/v1\/products\?/);
    return json([productRow]);
  };
  const first = await store.listProducts();
  assert.equal(first.length, 1);
  assert.equal(first[0].slug, 'demo');
  assert.equal(calls, 1);

  clock += 30_000;
  await store.listProducts();
  assert.equal(calls, 1, 'trong TTL phải trả cache, không gọi mạng');

  clock += 31_000;
  calls = 0;
  handler = async () => {
    calls += 1;
    return new Response('<html>526</html>', { status: 526 });
  };
  const stale = await store.listProducts();
  assert.equal(stale.length, 1);
  assert.equal(stale[0].slug, 'demo');
  assert.equal(calls, 3, 'làm mới thất bại vẫn thử lại 3 lần rồi trả bản cũ');

  const bySlug = await store.getProductBySlug('demo');
  assert.equal(bySlug.id, 'demo-id', 'trang sản phẩm vẫn tìm được slug từ cache');
  assert.equal(calls, 3);
});

test('sửa sản phẩm thì xoá cache catalogue', async () => {
  store.invalidateCatalogue();
  calls = 0;
  handler = async (url, init) => {
    calls += 1;
    if (init?.method === 'PATCH') return json([{ ...productRow, name: 'Demo mới' }]);
    return json([productRow]);
  };
  await store.listProducts();
  assert.equal(calls, 1);
  await store.updateProduct('demo-id', { name: 'Demo mới' });
  await store.listProducts();
  assert.equal(calls, 3, 'sau PATCH phải đọc lại từ DB');
});

test('createOrder thử lại POST khi 526 và trả đơn đã tạo', async () => {
  calls = 0;
  handler = async (_url, init) => {
    calls += 1;
    if (calls === 1) return new Response('<html>526</html>', { status: 526 });
    assert.equal(init.method, 'POST');
    return json([{ id: 'o1', idempotencyKey: 'k1', status: 'pending' }], 201);
  };
  const order = await store.createOrder({ id: 'o1', idempotencyKey: 'k1', status: 'pending' });
  assert.equal(order.id, 'o1');
  assert.equal(calls, 2);
});
