// Pure string builders for Lighthouse notes, extracted so they can be tested
// without launching Chrome. lighthouse-check.mjs is a top-level script; anything
// left inline there can only be checked by a full real Lighthouse run.

/**
 * Note for third-party findings (unused-JS / legacy-JS items not on the site's
 * own origin). These are reported, never failed on. `foreign` items are already
 * filtered by the caller; this only renders the message.
 *
 * @param {string} label human label, e.g. "unused JS"
 * @param {Array<{url?: string}>} foreign already-filtered third-party items
 * @returns {string}
 */
export function foreignNote(label, foreign) {
  const list = Array.isArray(foreign) ? foreign : [];
  const urls = list.map((item) => item?.url).filter(Boolean);
  return `${label}: ${list.length} mục của bên thứ ba (${urls.join(", ")}) — không phải của site`;
}
