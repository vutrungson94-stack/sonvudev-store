// Mirror Supabase into MongoDB Atlas as a daily upsert snapshot.
//
// Supabase stays the system of record (orders/products/free_leads in
// Postgres; the storefront never reads MongoDB). This script is the
// off-Supabase copy: every order, lead and product becomes one document
// keyed by its stable id, refreshed in place — so the mirror survives a
// Supabase pause or outage and keeps archived orders queryable after
// archive-orders.yml deletes them from Postgres. It only ever upserts:
// a row deleted upstream stays in the mirror, which is the point of a
// backup. Token/secret-shaped fields are stripped before any write.
//
//   node scripts/backup-to-mongo.mjs            # apply (needs MONGODB_URI)
//   node scripts/backup-to-mongo.mjs --dry-run  # fetch + count, write nothing
import { MongoClient } from "mongodb";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env, isConfigured } from "../src/config.js";
import { supabaseRequest } from "../src/supabase-http.js";
import { listProducts } from "../src/store.js";

const SENSITIVE_KEY = /token|secret|password|api[_-]?key/i;

/** Deep copy without credential-shaped keys (order access tokens, etc.). */
export function stripSensitive(value) {
  if (Array.isArray(value)) return value.map(stripSensitive);
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (!SENSITIVE_KEY.test(k)) out[k] = stripSensitive(v);
    }
    return out;
  }
  return value;
}

/**
 * Deterministic snapshot documents for the three mirrored collections.
 * Pure (clock injected) so tests can pin the shape without a database.
 */
export function buildSnapshotDocs({ orders = [], leads = [], products = [], searches = [] } = {}, snapshotAt = new Date().toISOString()) {
  const base = { snapshotAt, source: "supabase" };
  return {
    orders: orders.map((order) => ({
      _id: `order:${order.id}`,
      ...base,
      kind: "order",
      sourceId: String(order.id),
      data: stripSensitive(order),
    })),
    leads: leads.map((lead) => {
      const slug = lead.product_slug || lead.productSlug || "";
      const created = lead.created_at || lead.createdAt || "";
      return {
        _id: `lead:${lead.email || ""}|${slug}|${created}`,
        ...base,
        kind: "free_lead",
        sourceId: `${lead.email || ""}|${slug}|${created}`,
        data: stripSensitive(lead),
      };
    }),
    products: products.map((product) => ({
      _id: `product:${product.slug || product.id}`,
      ...base,
      kind: "product",
      sourceId: String(product.slug || product.id),
      data: stripSensitive(product),
    })),
    searches: searches
      .filter((row) => row && row.q_norm)
      .map((row) => ({
        _id: `search:${row.q_norm}|${row.lang || "vi"}|${row.created_at || ""}`,
        ...base,
        kind: "site_search",
        sourceId: `${row.q_norm}|${row.lang || "vi"}`,
        data: stripSensitive(row),
      })),
  };
}

async function fetchAll(table) {
  const rows = [];
  const limit = 500;
  for (let offset = 0; ; offset += limit) {
    const page = await supabaseRequest(`${table}?select=*&limit=${limit}&offset=${offset}`);
    if (!Array.isArray(page)) throw new Error(`${table}: expected an array, got ${typeof page}`);
    rows.push(...page);
    if (page.length < limit) return rows;
  }
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  if (!isConfigured.supabase) {
    console.error("[mongo-backup] Supabase chưa cấu hình (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY) — không lấy được nguồn để mirror.");
    process.exit(1);
  }
  const [orders, leads, products] = await Promise.all([
    fetchAll("orders"),
    fetchAll("free_leads"),
    listProducts({ includeDrafts: true }),
  ]);
  // Optional pre-migration: the table may not exist on the first deploy.
  let searches = [];
  try {
    searches = await fetchAll("site_search_queries");
  } catch (error) {
    console.warn(`[mongo-backup] chưa lấy được site_search_queries (đã migrate?): ${String(error?.message || error).slice(0, 160)}`);
  }
  const docs = buildSnapshotDocs({ orders, leads, products, searches });
  console.log(`[mongo-backup] nguồn: orders=${docs.orders.length} leads=${docs.leads.length} products=${docs.products.length} searches=${docs.searches.length}`);
  if (dryRun) {
    console.log("[mongo-backup] DRY-RUN: không ghi gì lên MongoDB.");
    return;
  }
  if (!isConfigured.mongodb) {
    console.error("[mongo-backup] Thiếu MONGODB_URI — đặt biến này ở Render (nguồn env) rồi chạy lại. Không ghi gì.");
    process.exit(1);
  }
  const client = new MongoClient(env.mongodb.uri, {
    serverSelectionTimeoutMS: 20_000,
    appName: "sonvudev-backup",
  });
  try {
    await client.connect();
    const db = client.db(env.mongodb.dbName);
    const plan = [
      ["backup_orders", docs.orders],
      ["backup_free_leads", docs.leads],
      ["backup_products", docs.products],
      ["backup_search_queries", docs.searches],
    ];
    for (const [collection, items] of plan) {
      if (!items.length) { console.log(`[mongo-backup] ${collection}: 0 document, bỏ qua`); continue; }
      const result = await db.collection(collection).bulkWrite(
        items.map((doc) => ({ updateOne: { filter: { _id: doc._id }, update: { $set: doc }, upsert: true } })),
        { ordered: false },
      );
      console.log(`[mongo-backup] ${collection}: upserted=${result.upsertedCount} modified=${result.modifiedCount} matched=${result.matchedCount}`);
    }
    console.log("[mongo-backup] PASS: mirror đã cập nhật.");
  } finally {
    await client.close();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(`[mongo-backup] LỖI: ${error.message}`);
    process.exit(1);
  });
}
