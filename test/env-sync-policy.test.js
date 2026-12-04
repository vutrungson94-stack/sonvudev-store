import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
// Shared shop environment first, like every other test file.
import './helpers/env.mjs';

const {
  planHostWrites,
  listFlySecretNames,
  readFlySecrets,
  reloadFlyMachines,
  hashValue,
  envFingerprint,
  readSyncCache,
  writeSyncCache,
  cacheIsFresh,
} = await import('../src/lib/host-env-sync.mjs');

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

test('chỉ key nằm trong pushDifferent mới được update khi không bật updateKeys', () => {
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

test('key có giá trị rỗng trên host vẫn là ĐÃ CÓ, không phải thiếu', () => {
  const value = 'https://s.shopee.vn/new';
  const { writes } = planHostWrites({
    keys: ['SPONSOR_URL'],
    presence: { render: new Set(['SPONSOR_URL']), fly: new Set(['SPONSOR_URL']), gcp: new Set(['SPONSOR_URL']) },
    values: {
      render: new Map([['SPONSOR_URL', '']]),
      gcp: new Map([['SPONSOR_URL', '']]),
    },
    digests: { fly: new Map([['SPONSOR_URL', 'digest-1']]) },
    source: new Map([['SPONSOR_URL', value]]),
    sourceHashes: new Map([['SPONSOR_URL', hashValue(value)]]),
    cache: { fly: { SPONSOR_URL: { sourceHash: hashValue(value), digest: 'digest-1' } } },
    updateKeys: ['SPONSOR_URL'],
  });
  assert.deepEqual(writes, [
    { key: 'SPONSOR_URL', host: 'render', action: 'update' },
    { key: 'SPONSOR_URL', host: 'gcp', action: 'update' },
  ], 'host có dòng KEY= rỗng phải được update, không phải thêm dòng thứ hai');
});

test('updateKeys chỉ update khi giá trị đọc được khác nguồn', () => {
  const oldValue = 'https://old.example/ad';
  const newValue = 'https://new.example/ad';
  const source = new Map([['SPONSOR_URL', newValue]]);
  const { writes, skipped } = planHostWrites({
    keys: ['SPONSOR_URL'],
    presence: { render: new Set(['SPONSOR_URL']), fly: new Set(['SPONSOR_URL']), gcp: new Set(['SPONSOR_URL']) },
    values: {
      render: new Map([['SPONSOR_URL', oldValue]]),
      gcp: new Map([['SPONSOR_URL', oldValue]]),
    },
    digests: { fly: new Map([['SPONSOR_URL', 'digest-1']]) },
    source,
    sourceHashes: new Map([['SPONSOR_URL', hashValue(newValue)]]),
    cache: { fly: { SPONSOR_URL: { sourceHash: hashValue(oldValue), digest: 'digest-1' } } },
    updateKeys: ['SPONSOR_URL'],
  });
  assert.deepEqual(writes, [
    { key: 'SPONSOR_URL', host: 'render', action: 'update' },
    { key: 'SPONSOR_URL', host: 'fly', action: 'update' },
    { key: 'SPONSOR_URL', host: 'gcp', action: 'update' },
  ]);
  assert.equal(skipped.length, 0);
});

test('updateKeys bỏ qua khi giá trị đã khớp và Fly digest không đổi', () => {
  const value = 'https://same.example/ad';
  const { writes, skipped } = planHostWrites({
    keys: ['SPONSOR_URL'],
    presence: { render: new Set(['SPONSOR_URL']), fly: new Set(['SPONSOR_URL']), gcp: new Set(['SPONSOR_URL']) },
    values: {
      render: new Map([['SPONSOR_URL', value]]),
      gcp: new Map([['SPONSOR_URL', value]]),
    },
    digests: { fly: new Map([['SPONSOR_URL', 'digest-1']]) },
    source: new Map([['SPONSOR_URL', value]]),
    sourceHashes: new Map([['SPONSOR_URL', hashValue(value)]]),
    cache: { fly: { SPONSOR_URL: { sourceHash: hashValue(value), digest: 'digest-1' } } },
    updateKeys: ['SPONSOR_URL'],
  });
  assert.deepEqual(writes, []);
  assert.equal(skipped.filter((s) => s.reason === 'same').length, 3);
});

test('Fly chưa có fingerprint thì ghi một lần từ nguồn tin cậy', () => {
  const value = 'https://same.example/ad';
  const { writes, skipped } = planHostWrites({
    keys: ['SPONSOR_URL'],
    presence: { render: new Set(['SPONSOR_URL']), fly: new Set(['SPONSOR_URL']), gcp: new Set(['SPONSOR_URL']) },
    values: {
      render: new Map([['SPONSOR_URL', value]]),
      gcp: new Map([['SPONSOR_URL', value]]),
    },
    source: new Map([['SPONSOR_URL', value]]),
    sourceHashes: new Map([['SPONSOR_URL', hashValue(value)]]),
    updateKeys: ['SPONSOR_URL'],
  });
  assert.deepEqual(writes, [{ key: 'SPONSOR_URL', host: 'fly', action: 'update' }]);
  assert.equal(skipped.filter((s) => s.host === 'fly').length, 0);
});

test('Fly digest đổi ngoài script thì key quản lý được update lại', () => {
  const value = 'https://same.example/ad';
  const { writes } = planHostWrites({
    keys: ['SPONSOR_URL'],
    presence: { render: new Set(['SPONSOR_URL']), fly: new Set(['SPONSOR_URL']), gcp: new Set(['SPONSOR_URL']) },
    values: {
      render: new Map([['SPONSOR_URL', value]]),
      gcp: new Map([['SPONSOR_URL', value]]),
    },
    digests: { fly: new Map([['SPONSOR_URL', 'digest-2']]) },
    source: new Map([['SPONSOR_URL', value]]),
    sourceHashes: new Map([['SPONSOR_URL', hashValue(value)]]),
    cache: { fly: { SPONSOR_URL: { sourceHash: hashValue(value), digest: 'digest-1' } } },
    updateKeys: ['SPONSOR_URL'],
  });
  assert.deepEqual(writes, [{ key: 'SPONSOR_URL', host: 'fly', action: 'update' }]);
});

test('token xoay vòng được ghi đè khi Render là nguồn', () => {
  const newToken = 'new-admin-token';
  const { writes } = planHostWrites({
    keys: ['ADMIN_API_TOKEN'],
    presence: {
      render: new Set(['ADMIN_API_TOKEN']),
      fly: new Set(['ADMIN_API_TOKEN']),
      gcp: new Set(['ADMIN_API_TOKEN']),
    },
    values: {
      render: new Map([['ADMIN_API_TOKEN', newToken]]),
      gcp: new Map([['ADMIN_API_TOKEN', 'old-admin-token']]),
    },
    digests: { fly: new Map([['ADMIN_API_TOKEN', 'digest-new']]) },
    source: new Map([['ADMIN_API_TOKEN', newToken]]),
    sourceHashes: new Map([['ADMIN_API_TOKEN', hashValue(newToken)]]),
    cache: { fly: { ADMIN_API_TOKEN: { sourceHash: hashValue('old-admin-token'), digest: 'digest-old' } } },
    updateKeys: ['ADMIN_API_TOKEN'],
  });
  assert.deepEqual(writes, [
    { key: 'ADMIN_API_TOKEN', host: 'fly', action: 'update' },
    { key: 'ADMIN_API_TOKEN', host: 'gcp', action: 'update' },
  ], 'token mới trên Render phải tới Fly và GCP, không cần sửa code');
});

test('envFingerprint ổn định theo thứ tự và đổi khi giá trị đổi', () => {
  const a = envFingerprint(new Map([['A', '1'], ['B', '2']]));
  const b = envFingerprint(new Map([['B', '2'], ['A', '1']]));
  const c = envFingerprint(new Map([['A', '1'], ['B', '3']]));
  assert.equal(a, b);
  assert.notEqual(a, c);
});

test('cache ghi/đọc được và chỉ tươi trong TTL', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'svd-cache-'));
  const file = path.join(dir, 'env-sync.json');
  try {
    writeSyncCache(file, { result: 'in-sync', checkedAt: new Date().toISOString(), checkedHosts: ['render', 'fly'] });
    const cache = readSyncCache(file);
    assert.equal(cache.result, 'in-sync');
    assert.deepEqual(cache.checkedHosts, ['render', 'fly']);
    assert.equal(cacheIsFresh(cache, { ttlSeconds: 900 }), true);
    assert.equal(cacheIsFresh(cache, { ttlSeconds: 0 }), false);
    assert.equal(cacheIsFresh({ ...cache, checkedAt: new Date(Date.now() - 3600_000).toISOString() }, { ttlSeconds: 900 }), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Fly đọc secrets qua Machines API, không phải GraphQL app.secrets', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return {
      ok: true,
      text: async () => JSON.stringify([
        { name: 'SPONSOR_NAME', digest: 'digest-a' },
        { name: 'ADMIN_API_TOKEN', digest: 'digest-b' },
      ]),
    };
  };
  const secrets = await readFlySecrets(fetchImpl, { apiToken: 'fake', appName: 'sonvudev-store' });
  assert.equal(calls[0].url, 'https://api.machines.dev/v1/apps/sonvudev-store/secrets');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(secrets.get('SPONSOR_NAME').digest, 'digest-a');
  assert.deepEqual([...secrets.keys()], ['SPONSOR_NAME', 'ADMIN_API_TOKEN']);
});

test('listFlySecretNames trả về tên từ Machines API', async () => {
  const fetchImpl = async () => ({
    ok: true,
    text: async () => JSON.stringify({ secrets: [{ name: 'SPONSOR_NAME' }, { name: 'ADMIN_API_TOKEN' }] }),
  });
  const names = await listFlySecretNames(fetchImpl, { apiToken: 'fake', appName: 'sonvudev-store' });
  assert.deepEqual([...names], ['SPONSOR_NAME', 'ADMIN_API_TOKEN']);
});

test('Fly báo lỗi rõ ràng khi Machines API trả errors', async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => JSON.stringify({ errors: [{ message: 'no such app' }] }) });
  await assert.rejects(() => listFlySecretNames(fetchImpl, { apiToken: 'fake', appName: 'missing' }), /no such app/);
});

test('Fly ghi secret xong phải cập nhật machine đang chạy để nạp secret, bỏ qua machine suspended', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/machines') && init.method === 'GET') {
      return {
        ok: true,
        text: async () => JSON.stringify([
          { id: 'machine-started', state: 'started' },
          { id: 'machine-suspended', state: 'suspended' },
        ]),
      };
    }
    if (url.endsWith('/machines/machine-started') && init.method === 'GET') {
      return {
        ok: true,
        text: async () => JSON.stringify({ id: 'machine-started', region: 'sin', config: { image: 'img', env: { PORT: '3000' } } }),
      };
    }
    return { ok: true, text: async () => JSON.stringify({ id: 'machine-started', state: 'created' }) };
  };
  const ids = await reloadFlyMachines(fetchImpl, { apiToken: 'fake', appName: 'sonvudev-store' });
  assert.deepEqual(ids, ['machine-started']);
  assert.equal(calls[0].url, 'https://api.machines.dev/v1/apps/sonvudev-store/machines');
  assert.equal(calls[1].url, 'https://api.machines.dev/v1/apps/sonvudev-store/machines/machine-started');
  assert.equal(calls[2].url, 'https://api.machines.dev/v1/apps/sonvudev-store/machines/machine-started');
  assert.equal(calls[2].init.method, 'POST');
  const body = JSON.parse(calls[2].init.body);
  assert.equal(body.region, 'sin');
  assert.equal(body.config.image, 'img');
  assert.equal(body.skip_launch, false);
  assert.equal(calls.length, 3, 'không được cập nhật machine suspended');
});
