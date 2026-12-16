/**
 * Auto-apply safe SEO copy for search queries that clearly match a product.
 *
 *   node scripts/seo-auto.mjs            # dry-run, prints planned patches
 *   node scripts/seo-auto.mjs --apply    # patch data/products.json + state
 *
 * The query filter, aggregation and product match are the SAME owners used by
 * scripts/seo-queries-report.mjs — no second copy. Only seoTitle/seoDescription
 * (and their English twins) are touched: never price, fileKey, status or copy.
 * Every patch is validated (length, banned claims, idempotence) and recorded in
 * src/seo-auto-state.json so a query is never applied twice.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../src/config.js";
import { listProducts } from "../src/store.js";
import { truncateAtWord } from "../src/format.js";
import { tokenizeForMatch } from "../src/search-queries.mjs";
import { fetchRows, aggregate, productTokenSets, bestProduct } from "./seo-queries-report.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cataloguePath = path.join(root, "data", "products.json");
const statePath = path.join(root, "src", "seo-auto-state.json");
const apply = process.argv.includes("--apply");
const MAX_PER_RUN = 5;

// Claims that must never be inserted by an automatic copy change. The paid
// variant also bans "free"/"miễn phí", which the free products use honestly.
const BANNED = /giảm\s*giá|rẻ nhất|số\s*1|tốt nhất|100\s*%|cam kết|bảo hành|crack|key\s*gen|kiềm tiền|kiếm tiền|https?:\/\/|@/i;
const BANNED_PAID = /miễn\s*phí|\bfree\b/i;

const readJson = (file, fallback) => {
  if (!existsSync(file)) return fallback;
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
};
const norm = (value) => String(value || "").trim().replace(/\s+/g, " ");
const fold = (value) => tokenizeForMatch(String(value || "")).join(" ");

/**
 * Pure builder + validator. Returns { slug, lang, query, titleField,
 * descriptionField, title, description, reason? } or null when the row is not
 * safe to auto-apply. Exported for negative-control tests.
 */
export function buildSeoPatch(product, row, brand = "SonVuDev") {
  const q = norm(row?.q);
  if (!product || !q || q.length > 80) return null;
  if (row.lang !== "vi" && row.lang !== "en") return null;
  if (BANNED.test(q) || BANNED.test(String(product.name || "") + " " + String(product.nameEn || ""))) return null;
  const isPaid = Number(product.price) > 0;
  if (isPaid && (BANNED_PAID.test(q) || BANNED_PAID.test(String(product.seoTitle || "") + " " + String(product.seoDescription || "")))) return null;

  const lang = row.lang;
  const name = norm(lang === "en" ? (product.nameEn || product.name || product.slug) : (product.name || product.nameEn || product.slug));
  const titleField = lang === "en" ? "seoTitleEn" : "seoTitle";
  const descriptionField = lang === "en" ? "seoDescriptionEn" : "seoDescription";
  const oldTitle = String(product[titleField] || "");
  const oldDescription = String(product[descriptionField] || "");
  // Already covered by the existing title: nothing to improve, never re-apply.
  const qTokens = tokenizeForMatch(q);
  const titleTokens = new Set(tokenizeForMatch(oldTitle));
  if (qTokens.length && qTokens.every((t) => titleTokens.has(t))) return null;

  const baseTitle = oldTitle.replace(/\s*\|\s*SonVuDev\s*$/i, "") || name;
  const title = `${truncateAtWord(`${baseTitle} — ${q}`, 55)} | ${brand}`;
  const suffix = lang === "en"
    ? "portable software for Windows, macOS and Linux."
    : "phần mềm portable cho Windows, macOS và Linux.";
  const description = truncateAtWord(`${oldDescription || name} ${q}: ${suffix}`, 175);
  if (title.length > 70 || description.length > 175) return null;
  const titleFold = fold(title);
  const descFold = fold(description);
  if (!qTokens.every((t) => titleFold.includes(t)) || !qTokens.every((t) => descFold.includes(t))) return null;
  if (BANNED.test(title) || BANNED.test(description)) return null;
  if (isPaid && (BANNED_PAID.test(title) || BANNED_PAID.test(description))) return null;
  return { slug: product.slug, lang, query: q, titleField, descriptionField, title, description };
}

async function main() {
  const catalogue = readJson(cataloguePath, []);
  const state = readJson(statePath, { applied: {} });
  if (!Array.isArray(catalogue) || !state.applied || typeof state.applied !== "object") {
    throw new Error("data/products.json hoặc src/seo-auto-state.json sai cấu trúc");
  }
  const rows = await fetchRows();
  const agg = aggregate(rows.rows);
  const sets = productTokenSets(await listProducts().catch(() => catalogue));
  const liveByName = new Map(catalogue.map((p) => [p.slug, p]));

  const patches = [];
  const seen = new Set();
  for (const r of [...agg].sort((a, b) => b.hits - a.hits || b.zero - a.zero)) {
    const slug = bestProduct(r.q, sets);
    if (slug === "-" || seen.has(slug)) continue;
    const product = liveByName.get(slug);
    const patch = buildSeoPatch(product, r, env.brand?.name || "SonVuDev");
    if (!patch) continue;
    const key = `${slug}|${r.lang}|${fold(patch.query)}`;
    if (state.applied[key]) continue;
    seen.add(slug);
    patches.push({ ...patch, key, hits: r.hits, zero: r.zero });
    if (patches.length >= MAX_PER_RUN) break;
  }

  console.log(`== Auto SEO (${apply ? "ÁP DỤNG" : "dry-run"}) ==`);
  if (!patches.length) {
    console.log("  Không có truy vấn nào đủ điều kiện tự động (đã khớp sản phẩm + chưa áp + hợp lệ).");
    return;
  }
  for (const p of patches) {
    console.log(`  ${p.slug} [${p.lang}] hits=${p.hits} zero=${p.zero}`);
    console.log(`    title: ${p.title}`);
    console.log(`    desc : ${p.description}`);
    if (!apply) continue;
    const product = liveByName.get(p.slug);
    product[p.titleField] = p.title;
    product[p.descriptionField] = p.description;
    state.applied[p.key] = new Date().toISOString();
  }
  if (!apply) {
    console.log("  Dry-run xong. Thêm --apply để ghi vào data/products.json + state.");
    return;
  }
  writeFileSync(cataloguePath, `${JSON.stringify(catalogue, null, 2)}\n`, "utf8");
  writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
  console.log(`  Đã ghi ${patches.length} patch(es). Chạy npm run ops:seo:apply để đẩy lên Supabase rồi deploy.`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main().catch((error) => { console.error(`[seo-auto] LỖI: ${error.message}`); process.exitCode = 1; });
