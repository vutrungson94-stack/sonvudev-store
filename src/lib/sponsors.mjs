// First-party sponsor slots, shared by config.js and pages.js.
//
// One concern, one implementation: a slot is a name + an http(s) URL + an
// optional tagline. renderSponsorAd() decides how it is rendered; this module
// decides which slots are usable and which slot a given day gets. No network,
// no script, no third party — just plain data from the environment.
const DAY_MS = 86_400_000;

export function isHttpUrl(raw) {
  try {
    const url = new URL(String(raw == null ? "" : raw).trim());
    return /^https?:$/i.test(url.protocol);
  } catch {
    return false;
  }
}

export function normalizeSponsor(item) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const name = String(item.name ?? "").trim();
  const url = String(item.url ?? "").trim();
  if (!name || !isHttpUrl(url)) return null;
  const slot = { name, url, tagline: String(item.tagline ?? "").trim() };
  // A context names where on the page the slot belongs (accessory near the
  // test-preparation copy, official under the result explanation, pick in the
  // closing shortlist). An unknown context is dropped, not guessed: the slot
  // stays a general one rather than landing somewhere it does not fit.
  if (SPONSOR_CONTEXTS.includes(item.context)) slot.context = item.context;
  // Optional trust badge shown on the card (e.g. "Chính hãng SanDisk"). Owner
  // supplied like name/tagline, capped so a stray config cannot blow up the card.
  const badge = String(item.badge ?? "").trim();
  if (badge) slot.badge = badge.slice(0, 48);
  // Optional product slug scoping: a slot with a slug only ever renders for
  // that product (USB storage ads belong on the Spark Capacity Tester page,
  // never on the MouseWheel page). Absent slug means the slot is global.
  const slug = String(item.slug ?? "").trim().toLowerCase();
  if (/^[a-z0-9-]+$/.test(slug)) slot.slug = slug;
  return slot;
}

// Where a slot may appear. Absent context means the general rotating slot.
export const SPONSOR_CONTEXTS = ['accessory', 'official', 'pick'];

/** Parse SPONSORS_JSON. Invalid JSON or invalid entries are ignored, never fatal. */
export function normalizeSponsors(raw) {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return [];
  let parsed;
  try { parsed = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const slots = [];
  for (const item of parsed) {
    const slot = normalizeSponsor(item);
    if (slot) slots.push(slot);
  }
  return slots;
}

/**
 * Deterministic UTC-day rotation. Product HTML is cached for a day at the edge,
 * so a per-visitor rotation would never be seen; a day bucket stays stable on
 * all three origins and needs no client-side script.
 */
export function sponsorForDay(slots, now = Date.now()) {
  if (!Array.isArray(slots) || !slots.length) return null;
  const day = Math.floor(now / DAY_MS);
  const index = ((day % slots.length) + slots.length) % slots.length;
  return slots[index];
}

/**
 * The slot for one page context. Contextual slots rotate among themselves by
 * day, exactly like the general slot. Only 'official' falls back to the
 * general rotation: an uncontexted slot is a storage product link, which is
 * the right thing under the PASS/FAIL explanation, while the accessory slot
 * must never show a USB stick where a card reader belongs.
 */
export function sponsorSlotFor(slots, context, slug, now = Date.now()) {
  if (!Array.isArray(slots)) return null;
  const matchesSlug = (slot) => !slot.slug || (slug && slot.slug === slug);
  const contextual = slots.filter((slot) => slot.context === context && matchesSlug(slot));
  if (contextual.length) return sponsorForDay(contextual, now);
  if (context === 'official') {
    return sponsorForDay(slots.filter((slot) => !slot.context && matchesSlug(slot)), now);
  }
  return null;
}

/**
 * The closing shortlist: up to three 'pick' slots in configured order (a
 * curated table, not a rotation). There is deliberately no fallback to the
 * general rotation — when no pick slot is configured the shortlist simply
 * does not render, and the general slot keeps its one placement (official).
 * excludeUrl guards against the same link being configured in two contexts.
 */
export function sponsorPicks(slots, excludeUrl = '', slug, limit = 3) {
  if (!Array.isArray(slots)) return [];
  const excluded = String(excludeUrl || '').trim();
  const matchesSlug = (slot) => !slot.slug || (slug && slot.slug === slug);
  return slots
    .filter((slot) => slot.context === 'pick' && matchesSlug(slot) && String(slot.url).trim() !== excluded)
    .slice(0, limit);
}
