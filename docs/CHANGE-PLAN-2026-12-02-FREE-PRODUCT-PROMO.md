# Change plan — 2026-12-02 — Free-product promo block (first-party advertising)

rev: 1 — initial plan: promo on free product pages only.
rev: 2 — show the same first-party promo on **paid** product pages as a
cross-promo into `/free`. Google's product data spec forbids `price: 0` for
software and requires feed price = landing page = checkout, so a 0đ item cannot
be a GMC shopping item; paid items remain in the feed at their real price and
feed traffic is cross-promoted to the free tool. Explicitly excluded: a fake 1đ
feed price (price mismatch → GMC disapproval/account suspension, cf. 14/11/2026)
and any third-party ad/analytics tag (banned by WORKFLOW §7.5).

```yaml
task: "Show a first-party promo for free/0đ products that leads into the existing /free funnel"

scope:
  - file: src/pages.js
    region: "renderFreePromo() near freeLabel(); call it in renderProductPage() after the product hero on every product page (free tool CTA on free products, cross-promo on paid products)"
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
  whose upsell already leads to paid products. Rev 2: GMC also forbids `price: 0`
  for software, so the free item cannot be a shopping ad at all. Paid items stay
  in the feed at their real price and the free tool is cross-promoted on their
  product pages, which turns GMC traffic into leads without a price mismatch.

invariants_checked:
  purchase_links: "promo CTA is 'Tải miễn phí' -> /free, the same destination as the existing free buy button; never /?buy= for a free product"
  no_third_party: "no <script>, no ad/analytics host, no attribution/Permissions-Policy feature added"
  i18n: "reads free.eyebrow / blog.freeCta / free.cta from the locale JSON at render time; no data-i18n on product pages because test/seo.test.js forbids depending on i18n.js there"
  styles: "reuses .detail-block/.button/.button-primary; styles.css and styles.min.css are untouched, so asset hashing/CLS/font gates stay as they are"
  gmc: "merchant feed, JSON-LD Offer price and data/products.json are untouched — no price claim changes anywhere"
  scope: "no changes to product data, no new dependencies, no weakening of tests"

tests:
  existing: "baseline before edit: npm test 832/832, audit 0, lint/case/workflow PASS, gtest 832/832 — all green"
  added:
    - "test/free-product-promo.test.js — promo exists on both free and paid product pages, links to /free (locale-prefixed), carries the existing i18n keys, adds no third-party tag, and never replaces the paid product's own /?buy= button"
  changed: "none — the rev-1 test that asserted no promo on paid products was corrected in the same change because rev 2 deliberately reverses that expectation; the production fix was written first and the old assertion then failed against it"

risk:
  wrong_behavior: "the promo replaces the paid product's own /?buy= button, its CTA starts a checkout instead of /free, a non-VI route serves Vietnamese text, or data-i18n appears on a product page"
  detection: "new test + seo.test.js + purchase-link-contract + static-localized + analytics-defer gates; live smoke on /product/pc-cleanup and /de/product/spark-capacity-tester-pro"

verified:
  - cmd: baseline (npm test / audit / lint / case / workflow / gtest), untouched tree
    result: "PASS — npm test 832/832 (126 files), audit 0 issues, lint 276 files, case 448 refs, workflow 9, gtest 832/832"
  - cmd: rev-1 test against rev-2 production code (git show HEAD:test/free-product-promo.test.js)
    result: "EXPECTED FAIL — old assertion expected no promo on paid pages, actual had one; proves the test edit is legitimate"
  - cmd: node --test test/free-product-promo.test.js test/seo.test.js test/purchase-link-contract.test.js
    result: "PASS — 34/34"
  - cmd: npm test (rev 1)
    result: "PASS — 836/836 (127 files), 0 fail"
  - cmd: npm test / npm run build / gtest / gbuild (mid rev 2, before data-i18n removal)
    result: "FAIL — test/seo.test.js:84 forbids data-i18n on product pages; build CSS-minify step also raced with a parallel build. Fixed by rendering locale text server-side (no data-i18n) and re-running gates sequentially. No gate was weakened."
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
