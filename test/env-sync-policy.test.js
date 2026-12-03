import test from 'node:test';
import assert from 'node:assert/strict';
// Shared shop environment first, like every other test file.
import './helpers/env.mjs';

const { planHostWrites, listFlySecretNames } = await import('../src/lib/host-env-sync.mjs');

const keys = ['SPONSOR_NAME', 'ADMIN_API_TOKEN'];

test('key thiếu trên mọi host thì chỉ định thêm, không ghi đè', () => {
  const { writes, skipped } = planHostWrites({
    keys,
    presence: { render: new Set(), fly: new Set(), gcp: new Set() },
  });
  assert.deepEqual(writes, [
    { key: 'SPONSOR_NAME', host: 'render', action: 'add' },
    { key: 'SPONSOR_NAME', host: 'fly', action: 'add' },
    { key: 'SPONSOR_NAME', host: 'gcp', action: 'add' },
    { key: 'ADMIN_API_TOKEN', host: 'render', action: 'add' },
    { key: 'ADMIN_API_TOKEN', host: 'fly', action: 'add' },
    { key: 'ADMIN_API_TOKEN', host: 'gcp', action: 'add' },
  ]);
  assert.equal(skipped.length, 0);
});

test('key đã có trên host thì bỏ qua dù giá trị local khác', () => {
  const { writes, skipped } = planHostWrites({
    keys,
    presence: {
      render: new Set(['SPONSOR_NAME']),
      fly: new Set(['SPONSOR_NAME', 'ADMIN_API_TOKEN']),
      gcp: new Set(['ADMIN_API_TOKEN']),
    },
  });
  assert.deepEqual(writes, [
    { key: 'SPONSOR_NAME', host: 'gcp', action: 'add' },
    { key: 'ADMIN_API_TOKEN', host: 'render', action: 'add' },
  ]);
  assert.equal(skipped.filter((s) => s.reason === 'exists').length, 4);
  assert.ok(!writes.some((w) => w.action === 'update'), 'không được ghi đè mặc định');
});

test('chỉ key nằm trong pushDifferent mới được update', () => {
  const { writes } = planHostWrites({
    keys,
    presence: {
      render: new Set(keys),
      fly: new Set(keys),
      gcp: new Set(keys),
    },
    pushDifferent: [' ADMIN_API_TOKEN '],
  });
  assert.deepEqual(writes, [
    { key: 'ADMIN_API_TOKEN', host: 'render', action: 'update' },
    { key: 'ADMIN_API_TOKEN', host: 'fly', action: 'update' },
    { key: 'ADMIN_API_TOKEN', host: 'gcp', action: 'update' },
  ]);
});

test('host không check được thì bỏ qua, không coi là thiếu', () => {
  const { writes, skipped } = planHostWrites({
    keys: ['SPONSOR_NAME'],
    presence: { render: new Set(['SPONSOR_NAME']), fly: null, gcp: undefined },
  });
  assert.deepEqual(writes, []);
  assert.deepEqual(skipped.filter((s) => s.reason === 'host-unavailable').map((s) => s.host), ['fly', 'gcp']);
});

test('presence nhận cả Set, Map và object', () => {
  const presence = { render: new Map([['SPONSOR_NAME', 'x']]), fly: { SPONSOR_NAME: 'x' }, gcp: new Set(['SPONSOR_NAME']) };
  const { writes, skipped } = planHostWrites({ keys: ['SPONSOR_NAME'], presence });
  assert.equal(writes.length, 0);
  assert.equal(skipped.filter((s) => s.reason === 'exists').length, 3);
});

test('Fly chỉ trả về TÊN secret, không trả giá trị', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      text: async () => JSON.stringify({ data: { app: { secrets: [{ name: 'SPONSOR_NAME' }, { name: 'ADMIN_API_TOKEN' }] } } }),
    };
  };
  const names = await listFlySecretNames(fetchImpl, { apiToken: 'fake', appName: 'sonvudev-store' });
  assert.deepEqual([...names], ['SPONSOR_NAME', 'ADMIN_API_TOKEN']);
  assert.ok(calls[0].init.body.includes('secrets { name }'));
  assert.ok(!calls[0].init.body.includes('value'), 'không hỏi Fly về giá trị secret');
});

test('Fly báo lỗi rõ ràng khi GraphQL trả errors', async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => JSON.stringify({ errors: [{ message: 'no such app' }] }) });
  await assert.rejects(() => listFlySecretNames(fetchImpl, { apiToken: 'fake', appName: 'missing' }), /no such app/);
});
