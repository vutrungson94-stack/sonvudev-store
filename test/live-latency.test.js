import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeTest } from './helpers/teardown.mjs';

// /api/status used to report latencyP95 as null even while the server was
// serving requests: the access-log middleware measured every duration and then
// discarded it. The live recorder must keep a bounded sample of those REAL
// durations, exclude the monitor's own probes, and never invent a number.
const { resetLatency, recordLatency, latencyStats, percentile } = await import('../src/lib/latency.mjs');

test('percentile lấy đúng giá trị nearest-rank trên mảng đã sắp', () => {
  const asc = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(percentile(asc, 50), 5);
  assert.equal(percentile(asc, 95), 10);
  assert.equal(percentile([], 95), null);
  assert.equal(percentile(null, 95), null);
});

test('khoảng trống không có mẫu thì mọi percentile là null, không phải 0', () => {
  resetLatency();
  const stats = latencyStats();
  assert.equal(stats.samples, 0);
  assert.equal(stats.recorded, 0);
  assert.equal(stats.p50Ms, null);
  assert.equal(stats.p95Ms, null);
  assert.equal(stats.p99Ms, null);
  assert.equal(stats.maxMs, null);
  assert.equal(stats.window, 'since process start');
});

test('mẫu thật được giữ, số liệu chỉ lấy từ duration đo được', () => {
  resetLatency();
  for (const ms of [5, 10, 15, 20, 400]) assert.equal(recordLatency(ms, { path: '/product/a' }), true);
  const stats = latencyStats();
  assert.equal(stats.samples, 5);
  assert.equal(stats.recorded, 5);
  assert.equal(stats.p50Ms, 15);
  assert.equal(stats.p95Ms, 400);
  assert.equal(stats.maxMs, 400);
  assert.ok(stats.since && !Number.isNaN(Date.parse(stats.since)), 'có mốc bắt đầu window');
});

test('probe của chính hệ thống bị loại, không làm đẹp p95', () => {
  resetLatency();
  assert.equal(recordLatency(9999, { path: '/api/health' }), false);
  assert.equal(recordLatency(9999, { path: '/api/status' }), false);
  assert.equal(latencyStats().samples, 0, 'monitor không được tính là traffic người mua');
  assert.equal(recordLatency(12, { path: '/product/a' }), true);
  assert.equal(latencyStats().samples, 1);
});

test('giá trị không hợp lệ bị bỏ, không làm hỏng stats', () => {
  resetLatency();
  assert.equal(recordLatency(Number.NaN, {}), false);
  assert.equal(recordLatency(-3, {}), false);
  assert.equal(recordLatency(undefined, {}), false);
  assert.equal(latencyStats().samples, 0);
});

test('bộ đệm có giới hạn: không tăng vô hạn trên VM nhỏ', () => {
  resetLatency();
  for (let i = 0; i < 5000; i += 1) recordLatency(i, { path: '/product/a' });
  const stats = latencyStats();
  assert.equal(stats.samples, 4096, 'bộ đệm phải bị chặn ở CAPACITY');
  assert.equal(stats.recorded, 5000, 'số request đã thấy vẫn được đếm đầy đủ');
  assert.ok(stats.maxMs <= 4999);
});

// Integration: the middleware in app.js has to actually call the recorder, and
// the value has to reach /api/status. Read after generating real requests.
test('/api/status exposes a liveLatency block built from served requests', async () => {
  resetLatency();
  process.env.NODE_ENV = 'test';
  process.env.SUPABASE_URL = '';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  process.env.ADMIN_API_TOKEN = 'test-admin-token';
  process.env.RESEND_API_KEY = '';
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-live-latency-'));
  process.env.DATA_DIR = tempDir;

  const { createApp } = await import('../src/app.js');
  const server = (await createApp()).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    for (let i = 0; i < 3; i += 1) {
      const response = await fetch(`${base}/api/products`);
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    }
    const response = await fetch(`${base}/api/status`);
    const body = await response.json();
    assert.ok(body.liveLatency, 'phải có khối liveLatency');
    assert.ok(body.liveLatency.samples >= 3, `phải đo ít nhất 3 request thật, có ${body.liveLatency.samples}`);
    assert.equal(typeof body.liveLatency.p95Ms, 'number', 'p95 phải là số đo được');
    assert.ok(body.liveLatency.p95Ms >= 0);
    assert.equal(body.liveLatency.window, 'since process start');
    // The certified SLO field is a separate thing and must not be replaced.
    assert.ok('slo' in body, 'không được xoá khối slo 30 ngày');
  } finally {
    await closeTest(server, tempDir);
  }
});
