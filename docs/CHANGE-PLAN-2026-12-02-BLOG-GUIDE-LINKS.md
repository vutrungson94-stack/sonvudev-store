# Change plan — 2026-12-02 — Make usage guides discoverable

rev: 1 — initial plan. Placement chosen after codebase survey: an inline SSR
guide link directly under the product hero (free and paid), plus one link on
`/free`. Not inside the sticky buy card (competes with the purchase CTA).

```yaml
task: "Let shoppers find the matching usage-guide blog post from every product page and from /free"

scope:
  - file: src/pages.js
    region: "renderProductGuideLink() near renderFreePromo(); call it in renderProductPage() right after the hero; add freeGuideHref to PAGE_TOKENS and pageTokenValues()"
  - file: public/free.html
    region: "one .text-link paragraph after the free.upsell line, using {{freeGuideHref}} and the existing product.seeGuide key"
  - file: test/guide-links.test.js
    region: "new test file — free/paid product pages, locale prefix, localized title, no ?buy, no data-i18n, graceful when no post matches"
  - file: test/free-funnel.test.js
    region: "add assertions that /free and /de/free carry the localized guide href and no unfilled token"
  - file: WORKFLOW.md
    region: "§7.5 — one bullet recording the discovery link pattern (inline, first-party, never ?buy)"
  - file: docs/CHANGE-PLAN-2026-12-02-BLOG-GUIDE-LINKS.md
    region: "this plan"

why: |
  The owner's screenshot of /free showed no way to reach the detailed usage
  guide, and SSR product pages have no blog link at all. The only related-article
  UI lives in the client-side homepage modal and never runs on SSR pages. Every
  shipped post already carries relatedProductSlug, so the mapping is data, not a
  hand-maintained list. A single server-rendered .text-link under the hero is
  visible without scrolling, adds no card/border/script/CSS, and keeps product
  pages free of data-i18n. /free already links to the blog only in the other
  direction, so the new link closes the loop.

invariants_checked:
  purchase_links: "guide link is discovery -> /<lang>/blog/<slug>, never /?buy=; the buy button stays untouched"
  i18n: "product-page label/title rendered server-side from locale JSON and post title<Locale>; no data-i18n on product pages; /free keeps data-i18n and gets a server-filled locale-prefixed href"
  no_new_assets: "reuses .detail-block / .eyebrow / .text-link and the existing product.seeGuide key; no new CSS, dictionary key, script or third-party host"
  graceful: "a product with no matching post renders no guide block; all placeholder tokens are filled"
  scope: "no product data, pricing, feed or payment changes"

tests:
  existing: "baseline after sponsor push: npm test 841/841, build/lint/workflow/gtest/gbuild all green"
  added:
    - "test/guide-links.test.js — mapping, locale prefix, localized title, no ?buy, no data-i18n, no-match case"
    - "test/free-funnel.test.js — added assertions for /free and /de/free guide href"
  changed: "none beyond adding assertions; no passing assertion was weakened"

risk:
  wrong_behavior: "a guide link opens checkout, stays Vietnamese under /de/, leaks {{token}}, or a future product without a post gets an empty box"
  detection: "new tests + seo.test.js + purchase-link-contract + free-funnel + product-page-i18n + i18n-completeness gates; live smoke on /product/pc-cleanup and /free"

verified:
  - cmd: node --test test/guide-links.test.js test/free-funnel.test.js test/seo.test.js test/purchase-link-contract.test.js test/product-page-i18n.test.js test/legal-page-tokens.test.js
    result: "PASS — 48/48"
  - cmd: npm test
    result: "PASS — 846/846 (129 files), 0 fail"
  - cmd: npm run build; npm run lint; npm run workflow
    result: "PASS — 89 required files, 279 JS files, 238 deploy files packaged; lint 279 files; workflow 9"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS — 846/846, exit 0"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS — security 0 critical / 0 high / 0 vulnerabilities, SAST 0 findings, policy passed"
```
