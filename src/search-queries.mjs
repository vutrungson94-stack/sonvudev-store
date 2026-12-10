// First-party search-demand recording: what visitors actually type into
// the catalogue search, kept so SEO copy follows measured queries instead
// of guesses (docs/CHANGE-PLAN-2026-12-10-SEARCH-DEMAND.md).
//
// Privacy shape is deliberate: the normalized query text is all that is
// stored — no IP, no account, no page path. Anything that looks like an
// email or a URL is dropped at ingest, short/digit-only strings are
// dropped as noise, and the route is rate-limited per IP upstream. When
// Supabase is configured the row lands in site_search_queries; otherwise
// it appends to the same JSONL outbox pattern free leads use, so local
// development and tests record identically.
import { promises as fs } from "node:fs";
import path from "node:path";
import { env, isConfigured } from "./config.js";
import { projectRoot, listProducts } from "./store.js";
import { loadBlogPosts } from "./blog.js";
import { supabaseRequest } from "./supabase-http.js";
import { LOCALE_CODES } from "./i18n-registry.mjs";

export const searchQueryOutboxPath = path.join(projectRoot, "data", "outbox", "search-queries.jsonl");

/**
 * Normalize a raw search term to its stored form, or null when the term
 * should not be recorded (too short, email/URL-shaped, digits only).
 */
export function normalizeSearchQuery(q, lang) {
  const text = String(q || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
  if (text.length < 3) return null;
  if (text.includes("@") || text.includes("http")) return null;
  if (/^[\d\s.,+\-]+$/.test(text)) return null;
  const code = String(lang || "vi").trim();
  return { qNorm: text, lang: LOCALE_CODES.includes(code) ? code : "vi" };
}

// Selective storage (owner direction 2026-12-10): free-tier space is
// limited, so only queries that belong to this shop's world are kept.
// Relevance is measured against the live catalogue + guide vocabulary:
// a query is kept when at least two of its folded tokens appear in that
// vocabulary, or one hit is distinctive (a product name/slug token) or
// long. Weather, football and failed logins never reach the table; a
// zero-result query inside the vocabulary — the most valuable kind — does.
export function tokenizeForMatch(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

// Folded stopwords: without these, any sentence that merely contains
// "hôm nay" or "thời gian" somewhere in a guide would pass the relevance
// gate (the blog corpus is large enough that common words always hit).
const STOPWORDS = new Set([
  "hom", "nay", "thoi", "gian", "khong", "duoc", "cho", "voi", "cua", "mot",
  "nhung", "khi", "neu", "thi", "dang", "trong", "tren", "duoi", "sau",
  "truoc", "cach", "con", "the", "and", "for", "with", "you", "your",
  "how", "what", "when", "does", "not", "can", "will", "this", "that",
  "from", "into", "are", "was", "were", "been", "have", "has", "had",
]);

export function buildLexicon(products = [], posts = []) {
  const tokens = new Set();
  const distinctive = new Set();
  const add = (text, distinctiveToo = false) => {
    for (const t of tokenizeForMatch(text)) {
      if (STOPWORDS.has(t)) continue;
      tokens.add(t);
      if (distinctiveToo) distinctive.add(t);
    }
  };
  for (const p of products || []) {
    add(p.slug, true);
    add(p.name, true);
    add([p.shortDescription, p.shortDescriptionEn, p.description, p.descriptionEn, p.category, p.platform, (p.features || []).join(" "), (p.featuresEn || []).join(" ")].filter(Boolean).join(" "));
  }
  for (const post of posts || []) {
    if (post?.relatedProductSlug) add(post.relatedProductSlug, true);
    add([post.titleVi, post.titleEn, post.descriptionVi, post.descriptionEn].filter(Boolean).join(" "));
  }
  return { tokens, distinctive };
}

export function isRelevantQuery(qNorm, lexicon) {
  if (!lexicon?.tokens?.size) return true; // no vocabulary loaded (dev): keep
  const hits = tokenizeForMatch(qNorm).filter((t) => !STOPWORDS.has(t) && lexicon.tokens.has(t));
  if (hits.length >= 2) return true;
  return hits.some((t) => lexicon.distinctive.has(t) || t.length >= 5);
}

let lexiconCache = { at: 0, lexicon: null };
async function currentLexicon() {
  const now = Date.now();
  if (lexiconCache.lexicon && now - lexiconCache.at < 5 * 60 * 1000) return lexiconCache.lexicon;
  let lexicon;
  try {
    const [products, posts] = await Promise.all([
      listProducts().catch(() => []),
      Promise.resolve().then(() => loadBlogPosts()).catch(() => []),
    ]);
    lexicon = buildLexicon(products || [], posts || []);
  } catch {
    lexicon = buildLexicon([], []);
  }
  lexiconCache = { at: now, lexicon };
  return lexicon;
}

/**
 * Record one search event. Fire-and-forget by contract: Supabase failures
 * (including a missing table before migration) log and return instead of
 * throwing into the beacon route. Irrelevant queries are dropped before
 * any storage is touched.
 */
export async function recordSearchQuery({ q, lang, results } = {}, options = {}) {
  const norm = normalizeSearchQuery(q, lang);
  if (!norm) return { recorded: false, reason: "invalid" };
  const lexicon = options.lexicon || (await currentLexicon());
  if (!isRelevantQuery(norm.qNorm, lexicon)) return { recorded: false, reason: "irrelevant" };
  const entry = {
    qNorm: norm.qNorm,
    lang: norm.lang,
    results: Number.isFinite(Number(results)) ? Math.max(0, Math.floor(Number(results))) : 0,
    at: new Date().toISOString(),
  };
  if (isConfigured.supabase) {
    try {
      await supabaseRequest("site_search_queries", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ q_norm: entry.qNorm, lang: entry.lang, results: entry.results }),
      });
      return { recorded: true, via: "supabase" };
    } catch (error) {
      console.warn(`[search-queries] supabase record failed (table migrated?): ${String(error?.message || error).slice(0, 160)}`);
      return { recorded: false, reason: "store-failed" };
    }
  }
  try {
    await fs.mkdir(path.dirname(searchQueryOutboxPath), { recursive: true });
    await fs.appendFile(searchQueryOutboxPath, `${JSON.stringify(entry)}\n`, "utf8");
    return { recorded: true, via: "outbox" };
  } catch (error) {
    console.warn(`[search-queries] outbox record failed: ${String(error?.message || error).slice(0, 160)}`);
    return { recorded: false, reason: "store-failed" };
  }
}
