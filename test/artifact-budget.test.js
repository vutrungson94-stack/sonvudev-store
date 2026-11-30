import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { measureArtifactBytes, checkArtifactBudget } from '../scripts/lib/artifact.mjs';

// The budget must read bytes from disk. A test that hardcodes "within budget"
// would be the self-certifying metric this repo forbids.

test('measures only the declared groups and ignores unrelated reports', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-artifact-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'release'), { recursive: true });
  await fs.mkdir(path.join(root, 'build-reports'), { recursive: true });
  await fs.mkdir(path.join(root, 'public'), { recursive: true });
  await fs.writeFile(path.join(root, 'release', 'package.zip'), Buffer.alloc(2048), 'utf8');
  await fs.writeFile(path.join(root, 'build-reports', 'lh-final.json'), Buffer.alloc(1024));
  await fs.writeFile(path.join(root, 'build-reports', 'web-build.json'), Buffer.alloc(4096));
  await fs.writeFile(path.join(root, 'public', 'app.js'), Buffer.alloc(512));

  const measured = await measureArtifactBytes(root);
  assert.equal(measured.releaseFiles, 1);
  assert.equal(measured.releaseTrackedKB, 2);
  assert.equal(measured.lighthouseFiles, 1);
  assert.equal(measured.lighthouseJsonTrackedKB, 1);
  assert.equal(measured.shippedAssetsKB, 0.5);
});

test('missing directories measure as zero, not as a perfect score', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-artifact-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  const measured = await measureArtifactBytes(root);
  assert.equal(measured.releaseTrackedKB, 0);
  assert.equal(measured.lighthouseJsonTrackedKB, 0);
});

test('budget violation names the group and the limit', () => {
  const result = checkArtifactBudget(
    { releaseTrackedKB: 25000, lighthouseJsonTrackedKB: 500, shippedAssetsKB: 100 },
    { releaseTrackedKB: 20480, lighthouseJsonTrackedKB: 1024, shippedAssetsKB: 5000 },
  );
  assert.equal(result.ok, false);
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].key, 'releaseTrackedKB');
  assert.equal(result.violations[0].actualKB, 25000);
});

test('all groups within budget passes', () => {
  const result = checkArtifactBudget(
    { releaseTrackedKB: 1, lighthouseJsonTrackedKB: 1, shippedAssetsKB: 100 },
    { releaseTrackedKB: 20480, lighthouseJsonTrackedKB: 1024, shippedAssetsKB: 5000 },
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.violations, []);
});
