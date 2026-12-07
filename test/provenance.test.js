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
  // The probe must target the container itself on loopback. With no argument
  // health-check.mjs fetches APP_URL (the public apex): hairpin through
  // Cloudflare to an arbitrary origin, and every GCP container reported
  // unhealthy (FailingStreak 256) despite /api/health answering ok=true.
  assert.match(dock, /HEALTHCHECK[^\n]*127\.0\.0\.1/, 'HEALTHCHECK phải gọi loopback trong container');
  // Both npm ci stages mount the npm cache (run #518: runtime install alone
  // re-downloaded 96 packages in 55s). Mounts need BuildKit: the VM guard V4
  // exports DOCKER_BUILDKIT=1 (installed 2026-12-07, Docker 20.10.24) — the
  // day mounts landed before that guard, run #520 failed in 14s. Removing
  // the mounts is a speed regression; removing the guard is a broken deploy.
  assert.equal((dock.match(/--mount=type=cache,target=\/root\/\.npm/g) || []).length >= 2, true,
    'cả hai stage npm ci phải dùng cache mount (/root/.npm)');
});
