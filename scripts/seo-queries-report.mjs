// Demand report for SEO copy decisions: what visitors actually type into
// the on-site search (site_search_queries / JSONL fallback), each query
// matched to the catalogue product it most likely intends, plus an
// optional owner-supplied Google Search Console Performance export
// (Queries sheet CSV) so Google-side demand sits next to on-site demand.
// This is the monthly review input (see .github/workflows/seo-demand.yml):
// deterministic aggregation first, human/AI copy decisions second.
//
//   npm run ops:seo-queries
//   node scripts/seo-queries-report.mjs --gsc <path-to-Queries.csv>
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env, isConfigured } from "../src/config.js";
import { supabaseRequest } from "../src/supabase-http.js";
import { listProducts } from "../src/store.js";
import { loadBlogPosts } from "../src/blog.js";
import { searchQueryOutboxPath, tokenizeForMatch } from "../src/search-queries.mjs";

export async function fetchRows() {
  if (isConfigured.supabase) {
    const rows = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await supabaseRequest(`site_search_queries?select=*&limit=1000&offset=${offset}`);
      if (!Array.isArray(page)) throw new Error("site_search_queries: expected an array");
      rows.push(...page.map((r) => ({ q: r.q_norm, lang: r.lang || "vi", results: Number(r.results) || 0, at: r.created_at || "" })));
      if (page.length < 1000) return { rows, source: "supabase" };
    }
  }
  try {
    const text = await readFile(searchQueryOutboxPath, "utf8");
    const rows = text.split("\n").filter(Boolean).map((line) => {
      try {
        const e = JSON.parse(line);
        return { q: e.qNorm, lang: e.lang || "vi", results: Number(e.results) || 0, at: e.at || "" };
      } catch { return null; }
    }).filter(Boolean);
    return { rows, source: "jsonl fallback" };
  } catch {
    return { rows: [], source: "none (no supabase, no outbox yet)" };
  }
}

const DAY_MS = 86_400_000;
export function aggregate(rows) {
  const now = Date.now();
  const map = new Map();
  for (const r of rows) {
    if (!r.q) continue;
    const key = `${r.lang}|${r.q}`;
    const cur = map.get(key) || { q: r.q, lang: r.lang, hits: 0, zero: 0, last: "", last30: 0, prior30: 0 };
    cur.hits += 1;
    if (r.results === 0) cur.zero += 1;
    const at = Date.parse(r.at || "");
    if (String(r.at) > cur.last) cur.last = String(r.at);
    if (Number.isFinite(at)) {
      if (now - at < 30 * DAY_MS) cur.last30 += 1;
      else if (now - at < 60 * DAY_MS) cur.prior30 += 1;
    }
    map.set(key, cur);
  }
  return [...map.values()];
}

export function productTokenSets(products) {
  return (products || []).map((p) => ({
    slug: p.slug,
    toks: new Set(tokenizeForMatch([p.slug, p.name, p.seoTitle, p.seoTitleEn, p.seoDescription, p.seoDescriptionEn, p.shortDescription, p.shortDescriptionEn, p.description, p.descriptionEn, p.category].filter(Boolean).join(" "))),
    distinctive: new Set([...tokenizeForMatch(p.slug), ...tokenizeForMatch(p.name)]),
  }));
}

export function bestProduct(q, sets) {
  const qt = tokenizeForMatch(q);
  let best = null;
  for (const s of sets) {
    const hits = qt.filter((t) => s.toks.has(t));
    if (!hits.length) continue;
    const score = hits.length + (hits.some((t) => s.distinctive.has(t)) ? 2 : 0);
    if (!best || score > best.score) best = { slug: s.slug, score, hits: hits.length };
  }
  return best && (best.hits >= 2 || best.score >= 3) ? best.slug : "-";
}

/**
 * Prompt for the optional Gemini pass (--ai). Only aggregated, anonymized
 * query terms and product names leave the machine — and only when a key
 * is configured. The output is suggestions for a human to approve, never
 * auto-applied copy.
 */
export function buildSeoAiPrompt(aggRows, products) {
  const safe = (aggRows || []).filter((r) => r && r.q && !String(r.q).includes("@"));
  const lines = [...safe].sort((a, b) => b.hits - a.hits).slice(0, 50)
    .map((r) => `- [${r.lang}] hits=${r.hits} zero=${r.zero} ${r.q}`);
  const zero = safe.filter((r) => r.zero > 0).sort((a, b) => b.zero - a.zero).slice(0, 15)
    .map((r) => `- [${r.lang}] zero=${r.zero} ${r.q}`);
  const cats = (products || []).map((p) => `${p.slug}: ${(p.nameEn || p.name || "").trim()}`).filter((s) => !s.endsWith(":")).join("; ");
  return [
    "Bạn là trợ lý SEO cho SonVuDev, một shop phần mềm tải về cho Windows, macOS và Linux.",
    "Dưới đây là các truy vấn tìm kiếm thật của khách trên site (đã ẩn danh: chỉ gồm cụm từ truy vấn, ngôn ngữ, số lượt và số lượt không ra kết quả) và danh mục sản phẩm hiện có.",
    "Hãy đề xuất tối đa 8 thay đổi cụ thể cho SEO: mỗi đề xuất gồm (1) truy vấn liên quan, (2) trang đích cần sửa (dùng slug sản phẩm hoặc bài viết có sẵn), (3) thay đổi chính xác (title/meta/FAQ/mục chọn công cụ).",
    "Ràng buộc bắt buộc: chỉ dựa trên dữ liệu dưới đây; không bịa tính năng, giá, giảm giá hay cam kết nào; không đề xuất nhồi nhét từ khóa; nếu dữ kiện chưa đủ, ghi rõ \"chưa đủ dữ kiện\". Viết tiếng Việt, ngắn gọn, dạng danh sách.",
    "",
    `Danh mục sản phẩm (slug: tên): ${cats}`,
    "",
    "Truy vấn phổ biến nhất:",
    ...(lines.length ? lines : ["- (chưa có dữ liệu)"]),
    "",
    "Truy vấn không ra kết quả:",
    ...(zero.length ? zero : ["- (không có)"]),
  ].join("\n");
}

export function parseGeminiText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts.map((p) => String(p?.text || "")).join("").trim();
}

export async function fetchGeminiSuggestions({ apiKey, model, prompt, fetchImpl = fetch }) {
  const init = {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      // 2400 leaves room for the model's thinking tokens on top of the
      // visible answer; at 64 a thinking model returns empty text (measured).
      generationConfig: { temperature: 0.2, maxOutputTokens: 2400 },
    }),
    signal: AbortSignal.timeout(30000),
  };
  // The *-latest alias rides the newest stable Flash, which spikes into 503s
  // and long queues under demand (measured 2026-12-10: flash-latest 503
  // twice and once >60s, while gemini-3.5-flash answered in 3.6s). Try the
  // configured model twice with a pause, then fall back to gemini-3.5-flash
  // once — short timeouts reach the fallback fast; the caller fail-softs
  // the whole AI section if every attempt fails.
  const models = [...new Set([model, "gemini-3.5-flash"].filter(Boolean))];
  let lastError = null;
  for (const m of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
    const maxAttempts = m === models[0] ? 2 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        const res = await fetchImpl(url, init);
        if (res.ok) {
          const text = parseGeminiText(await res.json());
          if (text) return text;
          lastError = new Error(`Gemini ${m} returned empty text`);
          break;
        }
        lastError = new Error(`Gemini HTTP ${res.status}`);
        if (res.status !== 503 && res.status !== 429) break;
      } catch (e) {
        lastError = e;
      }
      if (attempt < maxAttempts - 1) await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw lastError || new Error("Gemini request failed");
}

function parseCsv(text) {
  const rows = [];
  let row = []; let field = ""; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field); field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function gscSection(gscPath) {
  const text = await readFile(gscPath, "utf8");
  const rows = parseCsv(text.replace(/^\uFEFF/, ""));
  if (!rows.length) return;
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name) => header.indexOf(name);
  const qi = idx("query"); const ii = idx("impressions"); const ci = idx("clicks"); const pi = idx("position");
  if (qi < 0 || ii < 0) { console.log("\n[gsc] CSV không có cột Query/Impressions — bỏ qua phần Google."); return; }
  const parsed = rows.slice(1).map((r) => ({
    q: (r[qi] || "").trim(),
    impressions: Number(String(r[ii] || "0").replace(/[^0-9.]/g, "")) || 0,
    clicks: ci >= 0 ? Number(String(r[ci] || "0").replace(/[^0-9.]/g, "")) || 0 : 0,
    position: pi >= 0 ? Number(String(r[pi] || "0").replace(/[^0-9.]/g, "")) || 0 : 0,
  })).filter((r) => r.q).sort((a, b) => b.impressions - a.impressions).slice(0, 25);
  console.log("\n== Google Search Console (từ file xuất) — top theo hiển thị ==");
  for (const r of parsed) console.log(`  imp=${r.impressions}\tclk=${r.clicks}\tpos=${r.position || "?"}\t${r.q}`);
}

async function main() {
const { rows, source } = await fetchRows().catch((error) => {
  console.error(`[seo-queries] Không đọc được nguồn dữ liệu: ${error.message}`);
  return { rows: [], source: "error" };
});
const agg = aggregate(rows);
const sets = productTokenSets(await listProducts().catch(() => []));
try { loadBlogPosts(); } catch { /* product matching does not need posts */ }
console.log(`== Tìm kiếm tại chỗ (${source}, ${rows.length} lượt ghi) ==`);
if (!agg.length) {
  console.log("  (chưa có dữ liệu — chờ khách tìm kiếm, hoặc bảng site_search_queries chưa migrate)");
} else {
  console.log("-- Top truy vấn theo lượt (kèm sản phẩm khớp nhất) --");
  for (const r of [...agg].sort((a, b) => b.hits - a.hits).slice(0, 30)) {
    console.log(`  hits=${r.hits}\tzero=${r.zero}\t30d=${r.last30}/${r.prior30}\t[${r.lang}] ${r.q}  -> ${bestProduct(r.q, sets)}`);
  }
  const zeroTop = agg.filter((r) => r.zero > 0).sort((a, b) => b.zero - a.zero).slice(0, 15);
  if (zeroTop.length) {
    console.log("-- Không ra kết quả (ưu tiên bổ sung nội dung) --");
    for (const r of zeroTop) console.log(`  zero=${r.zero}\thits=${r.hits}\t[${r.lang}] ${r.q}  -> ${bestProduct(r.q, sets)}`);
  }
}

const gscIdx = process.argv.indexOf("--gsc");
if (gscIdx > -1 && process.argv[gscIdx + 1]) {
  await gscSection(process.argv[gscIdx + 1]).catch((e) => console.error(`[seo-queries] Đọc file GSC thất bại: ${e.message}`));
}

if (process.argv.includes("--ai")) {
  console.log("\n== Đề xuất AI (cần người duyệt, không tự áp dụng) ==");
  if (!isConfigured.gemini) {
    console.log("  Bỏ qua: chưa cấu hình GEMINI_API_KEY trên Render.");
  } else {
    try {
      const prompt = buildSeoAiPrompt(agg, await listProducts().catch(() => []));
      const text = await fetchGeminiSuggestions({ apiKey: env.gemini.apiKey, model: env.gemini.model, prompt });
      console.log(text || "  (mô hình trả về rỗng)");
    } catch (e) {
      console.log(`  Bỏ qua phần AI: ${e.message}`);
    }
  }
}
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((error) => {
    console.error(`[seo-queries] LỖI: ${error.message}`);
    process.exit(1);
  });
}
