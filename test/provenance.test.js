import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('provenance chạy trong build và ghi sha256', () => {
  assert.match(read('scripts/build-web.mjs'), /provenance\.mjs/, 'build phải chạy provenance');
  assert.match(read('scripts/provenance.mjs'), /sha256/, 'provenance phải băm file');
});

test('artifact loại scratch và deploy từ chối scratch', async () => {
  const { ARTIFACT_EXCLUDE_DIRS } = await import('../scripts/lib/artifact.mjs');
  assert.ok(ARTIFACT_EXCLUDE_DIRS.includes('.wrangler'));
  assert.match(read('deploy/deploy.sh'), /\.wrangler/, 'deploy phải từ chối .wrangler');
});

test('Dockerfile tồn tại và không copy secret', () => {
  const dock = read('Dockerfile');
  assert.match(dock, /FROM node:22-alpine/);
  assert.ok(!/^COPY .*\.env$/m.test(dock), 'Dockerfile không được COPY .env');
  assert.match(dock, /HEALTHCHECK/, 'Dockerfile phải có HEALTHCHECK');
  // No --mount cache anywhere: the GCP VM builder is legacy and a mount
  // fails the whole deploy ("the --mount option requires BuildKit", run
  // #520). Re-adding mounts requires the VM BuildKit guard (gcp-prune V4)
  // to be installed and proven by a green deploy-gcp first.
  assert.doesNotMatch(dock, /--mount=type=cache/,
    'cache mount cần BuildKit mà VM chưa có — gắn lại chỉ sau khi guard V4 đã lên VM và deploy xanh');
});
