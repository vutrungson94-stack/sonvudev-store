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
  return { name, url, tagline: String(item.tagline ?? "").trim() };
}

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
