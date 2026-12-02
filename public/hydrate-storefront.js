// Loads the two largest storefront scripts after window.load so they do not
// block first paint or contribute to Total Blocking Time. i18n.js must load
// before app.js because app.js uses window.I18N.
//
// The loader's own URL carries the build version (see scripts/build-web.mjs),
// and that version is forwarded to both scripts. Without it the browser asks
// for /i18n.js and /app.js unversioned; express answers with max-age=31536000,
// so a deploy that fixed app.js stayed invisible to returning visitors for a
// year — the free-product redirect shipped and those visitors still opened a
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
  window.addEventListener('load', function () {
    load('/i18n.js').then(function () { return load('/app.js'); });
  });
})();