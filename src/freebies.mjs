// The lead magnet: one free tool, one guide, one honest lead record.
//
// This definition ships from src/ (AGENTS.md §4: data/ is runtime state only).
// The binary stays the existing Spark Capacity Tester release; this module does
// not pretending to gate Quick vs Full — that would require a different EXE.
import { promises as fs } from 'node:fs';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { env, isConfigured } from './config.js';
import { supabaseRequest } from './supabase-http.js';
import { projectRoot } from './store.js';

export const FREE_MAGNET = Object.freeze({
  route: '/free',
  guideSlug: 'kiem-tra-dung-luong-usb',
  productSlug: 'spark-capacity-tester-pro',
  table: 'free_leads',
});

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Exported so the retention sweep in src/nurture.mjs prunes this exact file
// instead of rebuilding the path from a second guess.
export const freeLeadOutboxPath = path.join(projectRoot, 'data', 'outbox', 'free-leads.jsonl');

/**
 * Validate the form without trusting the client. Consent must be an explicit
 * true: an omitted or string "on" checkbox is not consent.
 *
 * @param {unknown} body
 */
export function validFreeRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const email = String(body.email || '').trim().toLowerCase();
  const slug = String(body.slug || '');
  const lang = String(body.lang || 'vi');
  // Optional: which free product the visitor picked on /free. The `slug: 'free'`
  // marker stays mandatory; without a productSlug the request keeps the legacy
  // behaviour (the original tool). No per-product config is needed.
  const productSlug = String(body.productSlug || '').trim();
  if (slug !== FREE_MAGNET.route.slice(1)) return null;
  if (productSlug && !/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(productSlug)) return null;
  if (!EMAIL.test(email) || email.length > 254) return null;
  if (body.consent !== true) return null;
  return {
    email, slug,
    ...(productSlug ? { productSlug } : {}),
    lang: ['vi', 'en', 'de', 'es', 'fr', 'ja', 'zh-CN'].includes(lang) ? lang : 'vi',
  };
}

/**
 * Whether this address already claimed a trial of this product.
 *
 * A trial is handed out once per email: its 30-day clock is meant to start at
 * the first download, so a second copy must not be offered - the customer has
 * to buy to keep using GTest. Supabase is the shared record; a host without it
 * falls back to the local lead outbox (weaker, per origin, but better than
 * nothing). An unreachable lead store never blocks a visitor - our outage must
 * not look like their mistake - and the failure is logged.
 */
export async function trialAlreadyClaimed(email, productSlug) {
  if (isConfigured.supabase) {
    try {
      const rows = await supabaseRequest(`${env.freeDownload.leadTable}?email=eq.${encodeURIComponent(email)}&product_slug=eq.${encodeURIComponent(productSlug)}&select=email&limit=1`);
      return Array.isArray(rows) && rows.length > 0;
    } catch (error) {
      console.error(`[free] claim lookup failed: ${String(error.message).slice(0, 200)}`);
    }
  }
  try {
    if (!existsSync(freeLeadOutboxPath)) return false;
    for (const line of readFileSync(freeLeadOutboxPath, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line);
        if (String(entry.email || '').toLowerCase() === email && entry.productSlug === productSlug) return true;
      } catch { /* a torn line is not a claim */ }
    }
  } catch { }
  return false;
}

/**
 * Persist a lead. Supabase is the shared store across origins; on a host with no
 * Supabase the lead is appended to a runtime outbox so the event is not lost and
 * the source is named honestly in the response. Never fails the download: a
 * broken lead store must not punish a visitor who only wanted a free tool.
 */
export async function recordFreeLead({ email, slug, lang, productSlug = FREE_MAGNET.productSlug }) {
  const entry = { email, slug, productSlug, lang, consent: true, createdAt: new Date().toISOString() };
  if (isConfigured.supabase) {
    try {
      // Column names are snake_case in Postgres; posting the camelCase entry
      // as-is made PostgREST reject the row (unknown column), so every lead
      // silently fell through to the per-origin outbox file. Map explicitly:
      // the outbox copy below keeps the camelCase entry for humans reading it.
      const row = {
        email, slug, lang, consent: entry.consent,
        created_at: entry.createdAt,
        ...(productSlug ? { product_slug: productSlug } : {}),
      };
      await supabaseRequest(env.freeDownload.leadTable, { method: 'POST', body: JSON.stringify(row) });
      return { via: 'supabase', ok: true };
    } catch (error) {
      console.error(`[free] lead store failed: ${String(error.message).slice(0, 200)}`);
    }
  }
  try {
    await fs.mkdir(path.dirname(freeLeadOutboxPath), { recursive: true });
    await fs.appendFile(freeLeadOutboxPath, `${JSON.stringify(entry)}\n`, 'utf8');
    return { via: 'outbox', ok: true };
  } catch (error) {
    console.error(`[free] lead outbox failed: ${String(error.message).slice(0, 200)}`);
    return { via: 'unavailable', ok: false };
  }
}
