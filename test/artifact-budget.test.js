import './helpers/env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { measureArtifactBytes, checkArtifactBudget, computeShippedBudgetKB, SHIPPED_BUDGET_FORMULA } from '../scripts/lib/artifact.mjs';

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

// The shipped-assets limit used to be a hand-raised constant (5000 -> 5850
// across three days of content additions). It is now computed from the
// catalogue inventory: shell + og covers (every product + the shop-wide
// card) + square covers (every product since owner decision 2026-12-17;
// paid only before that) + blog media per post, each at the allowance
// calibrated from the measured inventory (see the formula comment in
// lib/artifact.mjs). Adding the next product must raise the budget by
// exactly its allowances — and nothing else may move it.
test('shipped budget is computed from the catalogue inventory, not a constant', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-budget-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'data'), { recursive: true });
  await fs.mkdir(path.join(root, 'src', 'blog-posts'), { recursive: true });
  await fs.writeFile(path.join(root, 'data', 'products.json'), JSON.stringify([
    { slug: 'paid-a', price: 100000 },
    { slug: 'paid-b', price: 50000 },
    { slug: 'free-c', price: 0, free: true },
  ]));
  await fs.writeFile(path.join(root, 'src', 'blog-posts', 'one.json'), '{}');
  await fs.writeFile(path.join(root, 'src', 'blog-posts', 'two.json'), '{}');

  const budget = await computeShippedBudgetKB(root);
  const f = SHIPPED_BUDGET_FORMULA;
  assert.deepEqual(budget.counts, { products: 3, paid: 2, squares: 3, ogCovers: 4, blogPosts: 2 });
  assert.equal(budget.parts.shellKB, f.shellKB);
  assert.equal(budget.parts.ogKB, 4 * f.ogCoverKB, 'og covers = mọi sản phẩm + bìa shop-wide');
  assert.equal(budget.parts.squareKB, 3 * f.squareCoverKB, 'bìa vuông cho mọi sản phẩm kể cả free (quyết định 17/12) — free-c ở đây là đối chứng phân biệt chính sách cũ');
  assert.equal(budget.parts.blogMediaKB, 2 * f.blogMediaPerPostKB);
  assert.equal(budget.totalKB, f.shellKB + 4 * f.ogCoverKB + 3 * f.squareCoverKB + 2 * f.blogMediaPerPostKB);
});

test('shipped budget fails loudly without a readable catalogue', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-budget-'));
  test.after(() => fs.rm(root, { recursive: true, force: true }));
  await assert.rejects(() => computeShippedBudgetKB(root), /ENOENT|not a product array/);
});

test('all groups within budget passes', () => {
  const result = checkArtifactBudget(
    { releaseTrackedKB: 1, lighthouseJsonTrackedKB: 1, shippedAssetsKB: 100 },
    { releaseTrackedKB: 20480, lighthouseJsonTrackedKB: 1024, shippedAssetsKB: 5000 },
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.violations, []);
});
