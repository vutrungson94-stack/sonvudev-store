// Follow-up sequence for free-tool leads: three honest emails after the
// welcome mail — a usage tip, a related paid tool, a last guide nudge.
// Nothing here invents urgency or discounts; copy lives in notify.js.
//
// State lives on the free_leads row itself (nurture_step /
// nurture_updated_at, added by supabase/schema.sql). Until the owner applies
// that migration the queries below fail soft: the runner logs and skips the
// tick instead of throwing into the server boot path. Supabase is the only
// store this reads — a host without it has no shared lead state to sequence
// from, and pretending otherwise would send mail from a stale local file.
import { promises as fs } from "node:fs";
import { env, isConfigured } from "./config.js";
import { supabaseRequest } from "./supabase-http.js";
import { getProductBySlug } from "./store.js";
import { notifyNurture } from "./notify.js";
import { freeLeadOutboxPath } from "./freebies.mjs";

const DAY_MS = 86_400_000;
// Due delay per target step, measured from the previous touch (created_at
// for step 1, nurture_updated_at afterwards): day 2, then +5d, then +7d.
const STEP_DELAYS_MS = { 1: 2 * DAY_MS, 2: 5 * DAY_MS, 3: 7 * DAY_MS };
const DONE_STEP = 99;
const RUN_INTERVAL_MS = 6 * 60 * 60 * 1000;

/**
 * The next step due for a lead at `nowMs`, or 0 when nothing is due.
 * Pure and clock-injected so the schedule is testable without a database.
 */
export function nextNurtureStep(lead, nowMs = Date.now()) {
  const step = Number(lead?.nurture_step ?? lead?.nurtureStep ?? 0) || 0;
  if (step >= 3) return 0;
  const baseRaw = step === 0
    ? (lead?.created_at || lead?.createdAt)
    : (lead?.nurture_updated_at || lead?.nurtureUpdatedAt || lead?.created_at || lead?.createdAt);
  const base = Date.parse(baseRaw || "");
  if (!Number.isFinite(base)) return 0;
  return nowMs - base >= STEP_DELAYS_MS[step + 1] ? step + 1 : 0;
}

// Which paid product a step-2 email may honestly suggest for each free tool.
// Anything unmapped falls back to the catalogue's general cleaner; a step
// with no sellable related product is advanced silently, never sent empty.
const RELATED_PAID_SLUG = {
  "spark-capacity-tester-pro": "pc-cleanup",
  // Free-edition leads already run the basic tasks; step 2 names the Pro
  // edition whose rows are locked in their build (owner decision 2026-12-09).
  "pc-cleanup-free": "pc-cleanup",
  // MouseWheel leads are VBA developers — many of them SolidWorks macro
  // authors, for whom the batch-export macro (owner decision 2026-12-09)
  // is the honest cross-sell; the Excel tool lost the slot to it.
  "mousewheel-vba": "solidworks-save-as-files",
};

async function defaultResolveContext(lead) {
  const productSlug = String(lead?.product_slug || lead?.productSlug || (lead?.slug && lead.slug !== "free" ? lead.slug : "") || "spark-capacity-tester-pro");
  const product = await getProductBySlug(productSlug).catch(() => null);
  const relatedSlug = RELATED_PAID_SLUG[productSlug] || "pc-cleanup";
  const related = relatedSlug === productSlug ? null : await getProductBySlug(relatedSlug).catch(() => null);
  let guideUrl = "";
  try {
    const { loadBlogPosts } = await import("./blog.js");
    const post = (loadBlogPosts() || []).find((item) => item && (item.relatedProductSlug === productSlug || (Array.isArray(item.relatedProductSlugs) && item.relatedProductSlugs.includes(productSlug))));
    if (post?.slug) {
      const lang = ["vi", "en", "de", "es", "fr", "ja", "zh-CN"].includes(lead?.lang) ? lead.lang : "vi";
      guideUrl = `${env.appUrl}${lang === "vi" ? "" : `/${lang}`}/blog/${post.slug}`;
    }
  } catch { /* guide lookup is best-effort; the mail still names the product */ }
  const prefix = lead?.lang && lead.lang !== "vi" ? `/${lead.lang}` : "";
  return {
    productName: product?.name || productSlug,
    productUrl: `${env.appUrl}${prefix}/product/${productSlug}`,
    guideUrl,
    relatedName: related && Number(related.price) > 0 ? related.name : "",
    relatedUrl: related && Number(related.price) > 0 ? `${env.appUrl}${prefix}/product/${related.slug}` : "",
  };
}

const patchLead = async (lead, step, nowIso) => {
  const filter = lead?.product_slug || lead?.productSlug
    ? `product_slug=eq.${encodeURIComponent(lead.product_slug || lead.productSlug)}`
    : `slug=eq.${encodeURIComponent(lead?.slug || "free")}`;
  await supabaseRequest(`free_leads?email=eq.${encodeURIComponent(lead.email)}&${filter}`, {
    method: "PATCH",
    body: JSON.stringify({ nurture_step: step, nurture_updated_at: nowIso }),
  });
};

/**
 * One sweep: send every due step, close the sequence for leads who already
 * bought anything, and advance the step counter only after a successful
 * send (a failed send is retried next tick, never silently skipped past).
 */
export async function runNurtureOnce({ now = Date.now(), resolveContext = defaultResolveContext } = {}) {
  if (env.freeDownload?.nurtureDisabled) return { skipped: "disabled", checked: 0, sent: 0, converted: 0, failed: 0 };
  if (!isConfigured.supabase) return { skipped: "no-supabase", checked: 0, sent: 0, converted: 0, failed: 0 };
  const nowIso = new Date(now).toISOString();
  let leads;
  try {
    leads = await supabaseRequest(
      "free_leads?select=email,slug,product_slug,lang,consent,created_at,nurture_step,nurture_updated_at&consent=eq.true&nurture_step=lt.3&order=created_at.asc&limit=200",
    );
  } catch (error) {
    // Most likely the migration has not been applied yet (columns missing):
    // log once per tick and wait, instead of crashing the timer loop.
    console.warn(`[nurture] lead query failed (migration applied?): ${String(error?.message || error).slice(0, 160)}`);
    return { skipped: "query-failed", checked: 0, sent: 0, converted: 0, failed: 0 };
  }
  const result = { checked: (leads || []).length, sent: 0, converted: 0, failed: 0, advanced: 0 };
  for (const lead of leads || []) {
    const step = nextNurtureStep(lead, now);
    if (!step) continue;
    try {
      const bought = await supabaseRequest(
        `orders?select=id&customer_email=eq.${encodeURIComponent(lead.email)}&paid_count=gt.0&limit=1`,
      ).catch(() => []);
      if ((bought || []).length) {
        await patchLead(lead, DONE_STEP, nowIso);
        result.converted += 1;
        continue;
      }
      const ctx = await resolveContext(lead);
      if (step === 2 && !ctx.relatedName) {
        await patchLead(lead, step, nowIso);
        result.advanced += 1;
        continue;
      }
      const sent = await notifyNurture(lead, step, ctx);
      if (sent?.sent) {
        await patchLead(lead, step, nowIso);
        result.sent += 1;
      } else {
        result.failed += 1;
      }
    } catch (error) {
      console.error(`[nurture] step failed for ${lead?.email}: ${String(error?.message || error).slice(0, 160)}`);
      result.failed += 1;
    }
  }
  return result;
}

/**
 * Keep only leads a refund or support conversation could still need. Leads
 * are marketing records, not orders — the order table is never touched here.
 * The floor of 30 days lives in config.js, so a too-small env value cannot
 * delete a lead while the 30-day refund promise is still open.
 */
export async function pruneLeads(now = Date.now()) {
  const cutoffMs = now - env.freeDownload.retentionDays * DAY_MS;
  const cutoff = new Date(cutoffMs).toISOString();
  let deletedDb = 0;
  let deletedOutbox = 0;
  if (isConfigured.supabase) {
    const removed = await supabaseRequest(`free_leads?created_at=lt.${encodeURIComponent(cutoff)}&select=email`, { method: "DELETE" });
    deletedDb = Array.isArray(removed) ? removed.length : 0;
  }
  try {
    const text = await fs.readFile(freeLeadOutboxPath, "utf8");
    const lines = text.split("\n").filter((line) => line.trim());
    const kept = lines.filter((line) => {
      try { return Date.parse(JSON.parse(line).createdAt) >= cutoffMs; }
      catch { return false; }
    });
    deletedOutbox = lines.length - kept.length;
    if (deletedOutbox) await fs.writeFile(freeLeadOutboxPath, kept.length ? `${kept.join("\n")}\n` : "", "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  return { deletedDb, deletedOutbox };
}

let timer = null;
let running = false;

/** Start the 6-hourly sweep next to the order sweeper; safe to call twice. */
export function startNurtureRunner(deps = {}) {
  if (timer) return timer;
  if (env.freeDownload?.nurtureDisabled) {
    console.log("[nurture] disabled by FREE_NURTURE_DISABLED=1");
    return null;
  }
  if (!isConfigured.supabase) {
    console.log("[nurture] skipped: Supabase not configured (no shared lead state)");
    return null;
  }
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const p = await pruneLeads(deps?.now);
      if (p.deletedDb || p.deletedOutbox) {
        console.log(`[nurture] pruned old leads: supabase=${p.deletedDb} outbox=${p.deletedOutbox}`);
      }
    } catch (error) {
      console.error(`[nurture] lead prune failed: ${String(error?.message || error).slice(0, 160)}`);
    }
    try {
      const r = await runNurtureOnce(deps);
      if (r.sent || r.converted) console.log(`[nurture] sent=${r.sent} converted=${r.converted} failed=${r.failed || 0}`);
    } catch (error) {
      console.error("[nurture]", String(error?.message || error).slice(0, 200));
    } finally {
      running = false;
    }
  };
  const initial = setTimeout(() => { tick(); }, 60_000);
  initial.unref?.();
  timer = setInterval(tick, RUN_INTERVAL_MS);
  timer.unref?.();
  return timer;
}

export function stopNurtureRunner() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
