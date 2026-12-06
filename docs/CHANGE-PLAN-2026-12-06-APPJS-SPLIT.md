# Change Plan — split app.js: lazy-load the interaction-only chunks

rev: 1 — initial plan. Implementation is a separate round from the
2026-12-05 performance fixes; this plan is the design gate for it
(WORKFLOW.md §3). Baseline first, smallest boundary that removes the
unused-JavaScript finding without touching the `?buy=` contract.

```yaml
task: "Split public/app.js so purchase/modal/order, search-suggestion and blog-card code load on first use instead of at page load"

scope:
  - file: public/app.js
    region: "core stays: helpers/state (lines 1-169), search matching + localized + render() grid (170-460), event wiring, ?buy= handling. Thin stubs replace moved functions and delegate after loadChunk()"
  - file: public/checkout.js (new)
    region: "openPurchaseForm/openProduct/closeModal/openCheckout/submitCheckout/channelCard (461-640), countdown/watch/showOrder/checkOrder/downloadOrder/loadPayOptions (641-end minus blog block), i18n repaint hooks for an open modal"
  - file: public/blog-cards.js (new)
    region: "the homepage blog-cards fetch/render block, loaded by the existing IntersectionObserver trigger"
  - file: scripts/minify-js.mjs
    region: "TARGETS gains checkout.js and blog-cards.js (identifiers still not renamed)"
  - file: scripts/build-web.mjs
    region: "hydration loader hash combines the new files too, so the forwarded ?v= changes when a chunk changes (the manifest itself is cached, so app.js must not fetch it to version a dynamic load)"
  - file: test/helpers/dom.mjs + affected tests
    region: "stub-DOM boot loads core + chunks in order so synchronous expectations (openProduct/openCheckout on window) keep working in tests without a network loader"
  - file: WORKFLOW.md
    region: "§7.5 mobile first-load bullet records the chunk loading contract once landed"

why: |
  Lighthouse (headless, extensions disabled) attributes ~21-23 KiB of
  app.js as unused on load (77-81% of the minified file) and the
  lighthouse gate warns on it by name. The unused code is exactly the
  interaction-only surface: purchase form, order tracking, search
  suggestions, blog cards. docs/CMMI-L5-ROADMAP.md §3.3 already scoped
  this split and forbids doing it inside a general performance batch:
  it touches the purchase flow, the one path that must not break.

invariants_checked:
  - "?buy=<id> still opens the purchase form directly (PURCHASE-LINK-RULES.md): core detects ?buy= at boot and loads the checkout chunk immediately, before openPurchaseForm is called"
  - "free products still route to /free, never checkout (isFreeProduct stays in core render paths)"
  - "mobile first-load order unchanged: format.js -> i18n.js -> order-client.js -> app.js -> quality.js; chunks load after, on intent"
  - "no third-party script: chunks are same-origin files under script-src 'self'; no inline script is added (CSP-safe), no new request at page load"
  - "asset versioning: loader hash covers chunk bytes, so a chunk-only deploy busts the cached app.js pair (the 2026 free-product stale-cache incident)"
  - "i18n: language flip still repaints grid (core) and any open modal (chunk registers its onChange only once loaded)"

tests:
  existing: "test/purchase-link-contract.test.js, test/storefront-i18n.test.js (click -> modal -> checkout, globals), test/product-search.test.js, test/blog.test.js, test/product-grid-fallback.test.js — must pass with harness loading chunks synchronously; assertions unchanged"
  added: "chunk loading contract: no chunk request before first buy intent / ?buy= / section approach; exactly one load per chunk; failed chunk load surfaces the existing toast path instead of a silent dead button"
  changed: "test/helpers/dom.mjs boot list only (load order), with the reason recorded there; no assertion weakened"

risk:
  wrong_behavior: "buy button appears dead (chunk failed or slow), ?buy= deep link lands on a page whose form never opens, or a language switch leaves a Vietnamese modal under English chrome"
  detection: "full npm test incl. purchase-flow DOM tests, then a local artifact click-through (grid card -> detail -> Mua ngay -> checkout shows name/price/total before pay; ?buy= deep link; free product -> /free; search suggestion click; scroll to blog cards; language switch with modal open) in headless Chrome, watching console for CSP/module errors; lighthouse:check unused-JS warning gone on the homepage"
  rollback: "single commit — git revert restores the monolithic app.js; no data migration involved"
```

Acceptance (from docs/CMMI-L5-ROADMAP.md §3.3, unchanged): first-party
`unused-javascript` at ~0 KB on the homepage, purchase-link-contract and
the full suite green, and the click-through above recorded before the
commit lands on `main`.

## Verified (2026-12-06)

- Baseline before the split: targeted purchase/search/blog suite 101/101.
- After: targeted suite 108/108, full `npm test` exit 0, `npm run build`
  PASS (app.js 28,017 → 12,482 bytes minified; chunks 14,919 + 1,993 +
  1,709 bytes, all hashed into the loader version).
- Artifact click-through in headless Chrome: zero chunk requests before
  interaction; buy click loads checkout.js once and the form shows the
  price; Escape closes via the stub; typing loads search.js and shows
  suggestions; scrolling loads blog-cards.js and fills the cards;
  `?buy=<paid>` opens the form directly; `?buy=<free>` redirects to `/free`
  with no form; no console errors.
- `npm run lighthouse:check` on the artifact: PASS with no unused-JS
  warning (previously warned on app.js by name).
