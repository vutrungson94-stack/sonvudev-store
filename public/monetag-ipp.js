// Monetag In-Page Push loader (owner decision 14/12, ADR-0005).
//
// The dashboard hands out an INLINE snippet that appends nap5k.com/tag.min.js.
// The site's CSP refuses inline scripts (script-src 'self' + nonce), so the
// same snippet lives here as an external file and the server passes the
// numeric zone in data-zone (monetagIppMeta() in src/pages.js). The zone id is
// public by design: it ships in the page markup. No zone, no network script.
(function () {
  var tag = document.currentScript;
  var zone = tag ? String(tag.dataset.zone || '').trim() : '';
  if (!/^\d+$/.test(zone)) return;
  var s = document.createElement('script');
  s.dataset.zone = zone;
  s.src = 'https://nap5k.com/tag.min.js';
  s.async = true;
  (document.body || document.documentElement).appendChild(s);
})();
