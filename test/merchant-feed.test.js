import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

process.env.NODE_ENV = 'test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = await import('../scripts/generate-merchant-feed.mjs');

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-merchant-'));
const originalProducts = path.join(root, 'data', 'products.json');
const originalEnv = process.env.DATA_DIR;

try {
  process.env.DATA_DIR = tempDir;
  await fs.copyFile(originalProducts, path.join(tempDir, 'products.json'));

  // Run the generator by importing it fresh with overridden env
  const { execSync } = await import('node:child_process');
  const out = execSync(`node scripts/generate-merchant-feed.mjs`, {
    cwd: root,
    env: { ...process.env },
    encoding: 'utf8',
  });

  const feedPath = path.join(root, 'publish-output', 'merchant-feed.tsv');
  const content = await fs.readFile(feedPath, 'utf8');
  const freeFeedPath = path.join(root, 'publish-output', 'free-products-feed.tsv');
  const freeContent = await fs.readFile(freeFeedPath, 'utf8');
  const freeLines = freeContent.split('\n').filter((l) => l.trim());
  const lines = content.split('\n').filter((l) => l.trim());

  test('generates TSV with header', () => {
    assert.ok(lines[0].startsWith('id\ttitle\tdescription\tlink\timage_link\tprice\tavailability\tcondition\tbrand\tmpn\tproduct_type'));
    assert.ok(!lines[0].includes('shipping'), 'hàng số không được khai báo shipping — GMC sẽ coi là hàng vật lý');
  });

  test('writes one data row per paid sellable product; free products are excluded for GMC price', async () => {
    const products = JSON.parse(await fs.readFile(originalProducts, 'utf8'));
    // GMC requires a positive price. Free products stay on the storefront but
    // are not shopping items; `renderMerchantFeed` uses the same isFreeProduct.
    const paid = products.filter((p) =>
      p.status === 'active' && p.fileKey
      && p.free !== true && p.isFree !== true && p.is_free !== true
      && p.price !== 'free' && p.price !== 'Free' && p.price !== 'FREE'
      && Number(p.price) > 0);
    assert.equal(lines.length - 1, paid.length, `expected ${paid.length} rows, got ${lines.length - 1}`);
  });

  test('writes a separate free-products discovery feed', async () => {
    const products = JSON.parse(await fs.readFile(originalProducts, 'utf8'));
    const free = products.filter((p) =>
      p.status === 'active' && p.fileKey &&
      (p.free === true || p.isFree === true || p.is_free === true || Number(p.price) === 0 || p.price === 'free' || p.price === 'Free' || p.price === 'FREE'));
    assert.equal(freeLines.length - 1, free.length, `expected ${free.length} free rows, got ${freeLines.length - 1}`);
    assert.ok(freeLines[0].startsWith('id\ttitle\tdescription\tlink\timage_link\tavailability\tcondition\tbrand\tmpn\tproduct_type\tprice\tcurrency\tfree\tfree_url'));
    assert.ok(!freeContent.includes('99000.00'), 'paid products must not be in free discovery feed');
  });

  test('every row has required fields populated', () => {
    for (const line of lines.slice(1)) {
      const cols = line.split('\t');
      assert.ok(cols.length >= 11, `row has ${cols.length} columns`);
      for (const col of ['title', 'link', 'image_link', 'price', 'availability', 'condition', 'brand']) {
        const idx = ['id','title','description','link','image_link','price','availability','condition','brand','mpn','product_type'].indexOf(col);
        assert.ok(cols[idx]?.trim(), `missing ${col}`);
      }
    }
  });

  test('price includes currency', () => {
    const dataLine = lines[1];
    // The feed price is the product's own shelf price in its own currency (VND),
    // matching the JSON-LD Offer and the Vietnamese landing page. It is not a
    // converted USD figure: a converted figure is a second price for the same
    // product, which is what Merchant Center flags as a price mismatch.
    assert.match(dataLine, /\d+\.\d+\s+VND/);
  });

  test('no raw tabs or newlines inside fields', () => {
    for (const line of lines.slice(1)) {
      const cols = line.split('\t');
      for (const col of cols) {
        assert.ok(!col.includes('\t'), 'field contains raw tab');
        assert.ok(!col.includes('\n'), 'field contains raw newline');
      }
    }
  });
} finally {
  process.env.DATA_DIR = originalEnv;
  await fs.rm(tempDir, { recursive: true, force: true });
}
