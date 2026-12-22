// Rate limiter with a pluggable store.
//
// `tooMany` is async so a store can be remote (Supabase, Redis) without
// changing the callers' shape beyond an `await`. The default store is in-memory
// and is used unless RATE_LIMIT_STORE=supabase with Supabase configured.
import { env, isConfigured } from "./config.js";
import { supabaseRequest } from "./supabase-http.js";
import { clientIp } from "./client-ip.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_KEYS = 20000;

export function createMemoryStore() {
  const map = new Map();
  return {
    get: (key) => map.get(key),
    set: (key, value) => { map.set(key, value); },
    delete: (key) => { map.delete(key); },
    keys: () => map.keys(),
    clear: () => { map.clear(); },
    size: () => map.size,
    // Atomic in-process read-modify-write: JS is single-threaded, so no other
    // `touch` can interleave between the filter, push and store. Returns the
    // post-insert count of hits still inside the window.
    touch: (key, now, windowMs) => {
      const recent = (map.get(key) || []).filter((time) => now - time < windowMs);
      recent.push(now);
      map.set(key, recent);
      return recent.length;
    },
  };
}

export function createSupabaseStore() {
  const table = "rate_limit_hits";
  return {
    get: async (key) => {
      try {
        const rows = await supabaseRequest(`${table}?key=eq.${encodeURIComponent(key)}&select=hits&limit=1`);
        return Array.isArray(rows) && rows[0] ? rows[0].hits : undefined;
      } catch { return undefined; }
    },
    set: async (key, value) => {
      try {
        await supabaseRequest(table, { method: "POST", body: JSON.stringify({ key, hits: value, updated_at: new Date().toISOString() }), headers: { Prefer: "resolution=merge-duplicates" } });
      } catch { /* best effort */ }
    },
    delete: async (key) => {
      try { await supabaseRequest(`${table}?key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }); } catch { /* best effort */ }
    },
    keys: () => [],
    clear: () => {},
    size: () => 0,
    // Atomic cross-origin variant via a single Postgres transaction. Falls back
    // (in createRateLimiter) to the non-atomic read-modify-write if the RPC is
    // unavailable - never weaker than before, best-effort on top.
    touch: async (key, now, windowMs) => {
      const count = await supabaseRequest("rpc/rate_limit_touch", {
        method: "POST",
        body: JSON.stringify({ p_key: key, p_now_ms: now, p_window_ms: windowMs }),
      });
      return Number(count);
    },
  };
}

export function resolveRateLimitStore() {
  const mode = String(process.env.RATE_LIMIT_STORE || "").toLowerCase();
  if (mode === "memory") return createMemoryStore();
  if (mode === "supabase") return createSupabaseStore();
  // Default to the shared store when Supabase is configured, so a multi-instance
  // production host does not silently fall back to per-process memory.
  if (isConfigured.supabase) return createSupabaseStore();
  return createMemoryStore();
}

export function createRateLimiter({ windowMs = WINDOW_MS, maxKeys = MAX_KEYS, store = null } = {}) {
  const attempts = store || resolveRateLimitStore();
  const prune = async () => {
    const size = await Promise.resolve(attempts.size());
    if (size > maxKeys) {
      const keys = await Promise.resolve(attempts.keys());
      const it = typeof keys?.next === "function" ? keys : null;
      const oldest = it ? it.next() : { done: true };
      if (!oldest.done) await Promise.resolve(attempts.delete(oldest.value));
    }
  };
  const tooMany = async (key, limit) => {
    const now = Date.now();
    // Prefer an atomic `touch` (in-process or a shared DB transaction) so two
    // origins cannot both read the same count and both admit a request. If it
    // throws, fall back to the non-atomic read-modify-write - no worse than
    // before, never a hard failure that would block all traffic.
    if (typeof attempts.touch === "function") {
      try {
        const count = await Promise.resolve(attempts.touch(key, now, windowMs));
        await prune();
        return count > limit;
      } catch { /* fall back below */ }
    }
    const stored = await Promise.resolve(attempts.get(key));
    const recent = (Array.isArray(stored) ? stored : []).filter((time) => now - time < windowMs);
    recent.push(now);
    await Promise.resolve(attempts.set(key, recent));
    await prune();
    return recent.length > limit;
  };
  const reset = () => { try { attempts.clear(); } catch {} };
  const size = () => attempts.size();
  return { tooMany, reset, size, windowMs, store: attempts };
}

const limiter = createRateLimiter();
const tooMany = (key, limit) => limiter.tooMany(key, limit);
const ipOf = (req) => clientIp(req) || 'unknown';
// Issuing a paid download link, not the bytes (they stream from R2). 60 per
// 15 min/IP (was 20, owner decision 2026-12-11) so a buyer behind a shared
// NAT or re-downloading on several devices is never throttled mid-purchase;
// a valid paid order token is still required for every issuance.
export const downloadThrottled = (req) => tooMany(`download-ip:${ipOf(req)}`, 60);
export const tooManyAttempts = (req) => tooMany(`ip:${ipOf(req)}`, 10);
export const adminThrottled = (req) => tooMany(`admin:${ipOf(req)}`, 30);
export const healthThrottled = (req) => tooMany(`health:${ipOf(req)}`, 10000);
export async function checkoutThrottled(req, email) {
  return await tooMany(`checkout-ip:${ipOf(req)}`, 30)
    || (Boolean(email) && await tooMany(`checkout-email:${email}`, 12));
}
// The free tool must not become an open proxy for the presigned R2 URL: a
// separate budget stops one IP or one inbox hammering the download endpoint
// without sharing the checkout limits (a lead is not a buyer).
export async function freeDownloadThrottled(req, email) {
  return await tooMany(`free-ip:${ipOf(req)}`, env.freeDownload.ipLimit)
    || (Boolean(email) && await tooMany(`free-email:${email}`, env.freeDownload.emailLimit));
}
// Search-demand beacon: generous enough for real typing (the client already
// dedupes per term), tight enough that the table cannot be flooded.
export const searchQueryThrottled = (req) => tooMany(`search-ip:${ipOf(req)}`, 60);
// Activation is unauthenticated by design (the code IS the credential), so the
// IP limit is what stops someone guessing codes in bulk.
export const licenseThrottled = (req) => tooMany(`license-ip:${ipOf(req)}`, 10);