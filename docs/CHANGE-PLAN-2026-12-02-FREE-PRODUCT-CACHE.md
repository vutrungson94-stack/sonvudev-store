# Change plan — 2026-12-02 — free product opened checkout for returning visitors

task: "Version the deferred hydration loader so a cached app.js cannot keep sending free products to checkout after a deploy"

scope:
  - file: public/hydrate-storefront.js
    region: "read the loader's own ?v= and append it to /i18n.js and /app.js"
  - file: scripts/build-web.mjs
    region: "publish hydrate-storefront.js under a hash covering itself, i18n.js and app.js"
  - file: test/html-cache.test.js
    region: "new contract test for the loader version chain"
  - file: WORKFLOW.md
    region: "§7.5 asset-versions bullet"

why: |
  Spark Capacity Tester showed "Miễn phí" on the live grid, but clicking it opened
  the PayPal/MoMo checkout modal instead of /free. The product data is correct
  (price 0, free true), and commit 17720ec added the free branch to app.js plus a
  server-rendered href="/free". Returning visitors never received that app.js:

    GET https://sonvudev.com/hydrate-storefront.js?v=c959a7febbaf
      load("/i18n.js").then(function(){ return load("/app.js") })

    GET https://sonvudev.com/app.js
      Cache-Control: public, max-age=31536000
      cf-cache-status: HIT

  The pre-17720ec app.js had no isFreeProduct branch in openPurchaseForm(), and
  its global .buy-btn[data-buy-id] handler intercepted the new href="/free" CTA,
  so the free product still reached openCheckout(). The loader was the one asset
  the build's HTML rewriter could not see, because it names those two scripts in
  JavaScript rather than in an src attribute. The browser therefore kept the old
  app.js for up to a year after the fix.

invariants_checked:
  purchase-flow: "?buy and every buy CTA still call openPurchaseForm; free still routes to /free"
  asset-versions: "the loader URL is a hash covering the loader, i18n.js and app.js, so it changes when either loaded file changes"
  cache: "static responses keep the existing one-year policy; no cache header is changed"
  no-parser-blocking: "i18n.js and app.js still load after window.load, in that order"
  i18n: "the loader stays locale-agnostic; URL-prefix ownership is untouched"

tests:
  existing: "test/free-price.test.js (free CTA), test/html-cache.test.js (static assets stay one year)"
  added:
    - "test/html-cache.test.js: the loader extracts its own ?v= and forwards it to both scripts; build-web.mjs combines the three hashes for the loader entry"
  changed: "none"

risk:
  wrong_behavior: "the loader keeps requesting unversioned scripts, or its composite version does not change when app.js/i18n.js change"
  detection: "npm test; npm run build; inspect publish-output/node/public/hydrate-storefront.js and asset-manifest.json; live smoke after deploy"

verified:
  - cmd: npm run lint
    result: "PASS — 274 JavaScript files"
  - cmd: npm run audit
    result: "PASS — 35 nhóm, 0 vấn đề"
  - cmd: npm run case
    result: "PASS — 498 tham chiếu"
  - cmd: npm run workflow
    result: "PASS — 9 workflow"
  - cmd: npm test
    result: "baseline PASS — 824 tests, 126 files"
  - cmd: npm run build
    result: "baseline PASS — 236 deploy files"
