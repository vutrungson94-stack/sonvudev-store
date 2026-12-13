import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import './helpers/env.mjs';

process.env.NODE_ENV = 'test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { GMC_TARGET_COUNTRIES } = await import('../src/pages.js');
const expectedShipping = GMC_TARGET_COUNTRIES.map((country) => `${country}:0.00 VND:0:0:0:0`).join(',');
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
    // The old assertion banned the substring 'shipping' outright. That was
    // aimed at shipping_weight/dimensions, which make GMC read a download as
    // a physical parcel — but it also banned the `shipping` PRICE attribute,
    // which Google's spec (answer/12471847) requires us to submit as 0 for
    // software downloads in countries such as Australia. Ban the physical
    // attributes precisely; require the price attribute.
    assert.ok(lines[0].includes('shipping(country:price:min_handling_time:max_handling_time:min_transit_time:max_transit_time)'),
      'hàng số phải khai shipping cost 0 qua thuộc tính shipping');
    assert.ok(lines[0].includes('additional_image_link'), 'phải có ảnh phụ cho điểm chất lượng ảnh');
    for (const physical of ['shipping_weight', 'shipping_length', 'shipping_width', 'shipping_height']) {
      assert.ok(!lines[0].includes(physical), `không khai ${physical} cho hàng số`);
    }
  });

  test('shipping is the declared free digital rate and images are hi-res square + cover', () => {
    const header = lines[0].split('\t');
    const shipIdx = header.indexOf('shipping(country:price:min_handling_time:max_handling_time:min_transit_time:max_transit_time)');
    const addIdx = header.indexOf('additional_image_link');
    const imgIdx = header.indexOf('image_link');
    assert.ok(shipIdx > 0 && addIdx > 0 && imgIdx > 0);
    for (const line of lines.slice(1)) {
      const cols = line.split('\t');
      assert.equal(cols[shipIdx], expectedShipping,
        'giao hàng số: 0, xử lý/vận chuyển 0 ngày, cho cả 5 thị trường phục vụ — tất cả bằng VND, tiền tệ của price: GMC chỉ cho MỘT đơn vị tiền tệ trên mỗi sản phẩm cho mọi thuộc tính giá, khai nhiều tiền tệ (AUD/CAD/GBP/USD) đã làm cả 5 item bị "Không được phê duyệt" ngày 09/12');
      assert.match(cols[imgIdx], /\/img\/products\/[a-z0-9-]+\.png$/,
        'ảnh chính là cover vuông 1200x1200 độ phân giải cao, không phải /og/ 1200x630');
      assert.match(cols[addIdx], /\/og\/[a-z0-9-]+\.png$/,
        'ảnh phụ là cover /og/ — mỗi mặt hàng có 2 ảnh khác nhau');
    }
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
      assert.ok(cols.length >= 13, `row has ${cols.length} columns`);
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

  test('google_product_category declares the software taxonomy (CAD for the SolidWorks macro)', () => {
    // GMC read Save As Files Auto as a digital book on 2026-12-09: the feed
    // carried no google_product_category, product_type was the raw catalogue
    // word, and the description opened on the export formats (STEP, PDF,
    // DWG). The fix declares the taxonomy and leads with the macro itself.
    const header = lines[0].split('\t');
    const catIdx = header.indexOf('google_product_category');
    const typeIdx = header.indexOf('product_type');
    const descIdx = header.indexOf('description');
    assert.ok(catIdx > 0, 'feed phải khai cột google_product_category');
    let sawCad = false;
    for (const line of lines.slice(1)) {
      const cols = line.split('\t');
      assert.match(cols[catIdx], /^\d+$/, `${cols[0]}: mã danh mục Google phải là số`);
      assert.match(cols[typeIdx], /^Software > Computer Software/, `${cols[0]}: product_type phải là đường dẫn phần mềm`);
      if (cols[0] === 'solidworks-save-as-files') {
        sawCad = true;
        assert.equal(cols[catIdx], '5299', 'macro SolidWorks là CAD & CAM Software (5299)');
        assert.equal(cols[typeIdx], 'Software > Computer Software > CAD & CAM Software');
        assert.match(cols[descIdx].slice(0, 90), /macro/i, 'mô tả feed phải mở đầu bằng macro/phần mềm, không phải PDF');
      }
    }
    assert.ok(sawCad, 'feed phải có hàng solidworks-save-as-files');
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
