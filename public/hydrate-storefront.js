// Loads the two largest storefront scripts without blocking first paint or
// contributing to Total Blocking Time. i18n.js must load before app.js because
// app.js uses window.I18N.
//
// Two modes:
//   default       load both after window.load (homepage: the grid needs them).
//   data-on-intent load only when the reader shows intent on a buy CTA
//                 (product page: the page is complete without them, and
//                 i18n.js alone is 145 KB - paying that on every product view
//                 for a form most visitors never open is the slowdown the
//                 owner reported on 23/12). The first click is intercepted,
//                 the canonical ?buy=<id> query is put in the URL and app.js's
//                 own ?buy handling opens the form once it has loaded.
//
// The loader's own URL carries the build version (see scripts/build-web.mjs),
// and that version is forwarded to both scripts. Without it the browser asks
// for /i18n.js and /app.js unversioned; express answers with max-age=31536000,
// so a deploy that fixed app.js stayed invisible to returning visitors for a
// year - the free-product redirect shipped and those visitors still opened a
// zero-dong checkout.
(function () {
  var self = document.currentScript || document.querySelector('script[src*="hydrate-storefront.js"]');
  var match = self && /[?&]v=([^&]+)/.exec(self.src || '');
  var version = match ? '?v=' + match[1] : '';
  function load(src) {
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = src + version;
      s.async = false;
      s.onload = resolve;
      s.onerror = resolve;
      document.head.appendChild(s);
    });
  }
  var pending = null;
  function loadStorefront() {
    if (pending) return pending;
    pending = load('/i18n.js').then(function () { return load('/app.js'); });
    return pending;
  }
  if (self && self.hasAttribute('data-on-intent')) {
    document.addEventListener('pointerover', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-buy-id]')) loadStorefront();
    }, true);
    document.addEventListener('focusin', function (e) {
      if (e.target && e.target.closest && e.target.closest('[data-buy-id]')) loadStorefront();
    }, true);
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-buy-id]') : null;
      if (!btn) return;
      // app.js is loaded (its function declaration is global): its own
      // delegated handler owns the click from here on.
      if (typeof window.openPurchaseForm === 'function') return;
      e.preventDefault();
      var id = btn.getAttribute('data-buy-id');
      var href = btn.getAttribute('href') || '/?buy=' + encodeURIComponent(id);
      try { history.replaceState(null, '', location.pathname + '?buy=' + encodeURIComponent(id) + location.hash); }
      catch (_) { location.assign(href); return; }
      loadStorefront().then(function () {
        // app.js reads ?buy on startup; if it somehow missed it, retry here.
        if (typeof window.openPurchaseForm === 'function' && !document.querySelector('#product-modal:not([hidden])')) {
          window.openPurchaseForm(id);
        }
      }).catch(function () { location.assign(href); });
    }, true);
    return;
  }
  window.addEventListener('load', function () { loadStorefront(); });
})();
