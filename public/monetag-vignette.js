// Monetag Vignette loader (owner decision 14/12: install all three zones,
// knowing a vignette is an interstitial with a Close button).
//
// Same rule as monetag-ipp.js: the dashboard snippet is inline and the site's
// CSP refuses inline scripts, so the loader is external and the server passes
// the numeric zone in data-zone (monetagVignetteMeta() in src/pages.js). The
// zone id is public by design. No zone, no network script.
(function () {
  var tag = document.currentScript;
  var zone = tag ? String(tag.dataset.zone || '').trim() : '';
  if (!/^\d+$/.test(zone)) return;
  var s = document.createElement('script');
  s.dataset.zone = zone;
  s.src = 'https://n6wxm.com/vignette.min.js';
  s.async = true;
  (document.body || document.documentElement).appendChild(s);
})();
