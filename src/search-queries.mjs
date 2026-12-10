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
import { projectRoot } from "./store.js";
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

/**
 * Record one search event. Fire-and-forget by contract: Supabase failures
 * (including a missing table before migration) log and return instead of
 * throwing into the beacon route.
 */
export async function recordSearchQuery({ q, lang, results } = {}) {
  const norm = normalizeSearchQuery(q, lang);
  if (!norm) return { recorded: false, reason: "invalid" };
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
