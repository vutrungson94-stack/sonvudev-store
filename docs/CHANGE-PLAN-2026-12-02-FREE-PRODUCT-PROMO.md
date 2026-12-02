# Change plan — 2026-12-02 — Free-product promo block (first-party advertising)

rev: 1 — initial plan. Chosen scope: only the first-party promo. Explicitly excluded:
a 1đ price on GMC (price mismatch → GMC disapproval/account suspension, cf. the
14/11/2026 incident) and any third-party ad/analytics tag (banned by WORKFLOW §7.5).

```yaml
task: "Show a first-party promo for free/0đ products that leads into the existing /free funnel"

scope:
  - file: src/pages.js
    region: "new renderFreePromo() near freeLabel(); call it in renderProductPage() after the product hero for isFreeProduct products only"
  - file: test/free-product-promo.test.js
    region: "new test file — server-rendered block, locale, /free link, no third-party tags"
  - file: WORKFLOW.md
    region: "§7.5 — one bullet recording the new promo and why it stays first-party"
  - file: docs/CHANGE-PLAN-2026-12-02-FREE-PRODUCT-PROMO.md
    region: "this plan"

why: |
  The owner asked to "gắn quảng cáo cho các sản phẩm free/0đ" and to keep revenue
  intact. The two options that pay an ad network are unavailable here: GMC requires
  the feed price to match the landing page (1đ in feed vs "Miễn phí"/0đ on the page
  is "Mismatched product price", which disapproves items and can suspend the
  account — this already happened to 8/8 products on 14/11/2026), and WORKFLOW §7.5
  / CSP / Permissions-Policy forbid third-party scripts. A server-rendered promo
  is the remaining safe surface: it promotes the free tool without a tag, a new
  request, or a price change, and the visitor lands in the existing /free funnel
  whose upsell already leads to paid products.

invariants_checked:
  purchase_links: "promo CTA is 'Tải miễn phí' -> /free, the same destination as the existing free buy button; never /?buy= for a free product"
  no_third_party: "no <script>, no ad/analytics host, no attribution/Permissions-Policy feature added"
  i18n: "reuses free.eyebrow / blog.freeCta / free.cta, which already exist in all 7 locale JSONs and in i18n.js; server-rendered text comes from the locale JSON so no-JS pages are not Vietnamese under /de/ etc."
  styles: "reuses .detail-block/.button/.button-primary; styles.css and styles.min.css are untouched, so asset hashing/CLS/font gates stay as they are"
  gmc: "merchant feed, JSON-LD Offer price and data/products.json are untouched — no price claim changes anywhere"
  scope: "no changes to product data, no new dependencies, no weakening of tests"

tests:
  existing: "baseline before edit: npm test 832/832, audit 0, lint/case/workflow PASS, gtest 832/832 — all green"
  added:
    - "test/free-product-promo.test.js — promo exists only for free products, links to /free (locale-prefixed), carries the existing i18n keys, and adds no third-party tag"
  changed: "none"

risk:
  wrong_behavior: "promo appears on paid products, or its CTA starts a checkout for a 0đ product, or a non-VI route serves Vietnamese promo text"
  detection: "new test + purchase-link-contract + static-localized + analytics-defer gates; live smoke on /product/spark-capacity-tester-pro and /de/product/spark-capacity-tester-pro"

verified:
  - cmd: baseline (npm test / audit / lint / case / workflow / gtest), untouched tree
    result: "PASS — npm test 832/832 (126 files), audit 0 issues, lint 276 files, case 448 refs, workflow 9, gtest 832/832"
  - cmd: node --test test/free-product-promo.test.js
    result: "PASS — 4/4"
  - cmd: npm test
    result: "PASS — 836/836 (127 files), 0 fail"
  - cmd: npm run audit; npm run lint; npm run case; npm run workflow
    result: "PASS — audit 0 issues, lint 277 files, case 450 refs, workflow 9"
  - cmd: npm run build
    result: "PASS — 89 required files, 277 JS files, metrics no regression, 238 deploy files packaged"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS — 836/836, exit 0"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS — security 0 critical / 0 high / 0 vulnerabilities, SAST 0 findings, policy passed"
```
