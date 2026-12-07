// AdSense unit bootstrap (ADR-0004).
//
// Loaded with `defer` only on pages that actually render a manual unit
// (renderAdSenseUnit in src/pages.js), so a site without ADSENSE_CLIENT /
// ADSENSE_SLOT configured never downloads this file. Each <ins> is pushed
// exactly once: the data attribute is the guard, because the same unit can
// be re-rendered by the client-side hydration without a reload.
(function () {
  var init = function () {
    document.querySelectorAll("ins.adsbygoogle:not([data-adsense-init])").forEach(function (el) {
      el.setAttribute("data-adsense-init", "1");
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
