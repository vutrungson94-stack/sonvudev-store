// Repo ↔ live catalogue parity gate (price, the GMC-critical field).
//
// `data/products.json` is the version-controlled source of truth; Supabase is
// the runtime store the storefront and /merchant-feed.tsv read. A repo edit that
// is never pushed to Supabase leaves the web quoting a price the repo no longer
// has, and Merchant Center reporting the same stale number. This gate is the
// last step of the auto-sync: after ops:catalog:apply, compare the two lists by
// slug and fail if any price still differs.
//
// Honest: only fields that exist on both sides are compared, a missing live
// product is a failure, and an empty/malformed live answer is a failure - not
// a pass with zero products compared.
import "dotenv/config";
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/**
 * Pure comparison for unit tests.
 * @param {Array<object>} local products from data/products.json
 * @param {Array<object>} live products from GET /api/products
 * @returns {{ok:boolean, compared:number, missing:string[], mismatched:Array<{slug:string, local:number, live:number}>}}
 */
export function compareCatalogParity(local, live) {
  const bySlug = new Map();
  for (const item of Array.isArray(live) ? live : []) {
    if (item && item.slug) bySlug.set(String(item.slug), item);
  }
  const missing = [];
  const mismatched = [];
  let compared = 0;

  for (const item of Array.isArray(local) ? local : []) {
    if (!item || !item.slug || item.status !== 'active' || !item.fileKey) continue;
    const slug = String(item.slug);
    const liveItem = bySlug.get(slug);
    if (!liveItem) {
      missing.push(slug);
      continue;
    }
    const expected = Number(item.price);
    const actual = Number(liveItem.price);
    compared += 1;
    if (!Number.isFinite(expected) || !Number.isFinite(actual) || expected !== actual) {
      mismatched.push({ slug, local: expected, live: actual });
    }
  }

  return {
    ok: compared > 0 && missing.length === 0 && mismatched.length === 0,
    compared,
    missing,
    mismatched,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const getArg = (name, fallback) => {
    const eq = args.find((a) => a.startsWith(`--${name}=`));
    return eq ? eq.slice(name.length + 3) : fallback;
  };
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const appUrl = String(getArg('app-url', process.env.APP_URL || '')).replace(/\/+$/, '');
  if (!appUrl) {
    console.error('[catalog:parity] APP_URL is required.');
    process.exit(2);
  }

  const local = JSON.parse(await readFile(path.join(root, 'data', 'products.json'), 'utf8'));
  const response = await fetch(`${appUrl}/api/products`, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) {
    console.error(`[catalog:parity] GET /api/products failed: HTTP ${response.status}`);
    process.exit(2);
  }
  const body = await response.json();
  if (!body || !Array.isArray(body.products) || body.products.length === 0) {
    console.error('[catalog:parity] live catalogue empty or malformed - nothing to compare.');
    process.exit(2);
  }

  const result = compareCatalogParity(local, body.products);
  console.log(`[catalog:parity] compared ${result.compared} active product(s)`);
  for (const slug of result.missing) console.error(`[catalog:parity] MISSING live: ${slug}`);
  for (const item of result.mismatched) {
    console.error(`[catalog:parity] PRICE MISMATCH ${item.slug}: repo=${item.local} live=${item.live}`);
  }
  if (!result.ok) process.exit(1);
  console.log('[catalog:parity] PASS: live prices match the repo.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => { console.error('[catalog:parity] failed:', error.message); process.exit(2); });
}
