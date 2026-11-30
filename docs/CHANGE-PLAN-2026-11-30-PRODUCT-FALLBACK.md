# Change plan — stop product pages falling back to English/Vietnamese FAQ and related cards

rev: 1
task: "Render the product-page FAQ and related-product cards in the page's locale instead of English/Vietnamese."

scope:
  - file: src/pages.js
    region: "faqSchema() — currently a vi/en-only binary; renderProductPage() related cards — currently raw entry.name and VND money()"
  - file: test/product-page-i18n.test.js
    region: "new falsifiable test for /fr/product/<slug> FAQ + related cards"
  - file: docs/CHANGE-PLAN-2026-11-30-PRODUCT-FALLBACK.md
    region: "this plan"

why: |
  Live `/fr/product/excel-trusted-locations-setup` shows French chrome but the FAQ
  block in English ("How long do I have to pay? An unpaid order is cancelled after
  24 hours...") and related cards with English names and Vietnamese `99.000 đ`
  prices. `faqSchema()` has only a Vietnamese and an English branch, and its
  non-English branch also uses `product.requirements` straight from the Vietnamese
  source row. The related-card branch prints `entry.name` and `money(entry.price,
  entry.currency)` without calling `localize()`. This is the same
  "translated heading, English/Vietnamese body" defect the locale asset was added
  to prevent, now on two surfaces the earlier tests did not cover.
  No checkout, payment, rate limit, Worker, origin, secret, content catalogue,
  locale asset, `_Tests`, or `_Build` behavior is changed.

invariants_checked:
  i18n: "URL prefix still owns the language; `localize()`/locale table stays the single source for product copy; non-vi price presentation matches the product page's USD display"
  content: "no `data/` content or Supabase edit; no repo↔live catalog divergence introduced"
  checkout: "no change to the buy link, modal, price before commitment, or payment conversion"
  scope: "three files; no gate weakened; no new dependency; no paid product"

tests:
  existing: "baseline npm test 736/0/0, lint/audit/case/workflow/build PASS, _Tests 736/0/0, _Build PASS"
  added:
    - "test/product-page-i18n.test.js — French FAQ is French, platform answer uses translated requirements, related names/prices are French/USD, no English or Vietnamese fallback text"
  changed: "none"

repo_live_parity: "n/a (no catalog change; rendering of existing catalog/locales only)"

risk:
  wrong_behavior: "a non-vi reader sees English/Vietnamese FAQ or a VND price on related cards"
  detection: "npm test new test plus full gates; live smoke /fr/product/excel-trusted-locations-setup after deploy"

verified:
  - cmd: npm test
    result: "baseline PASS 736/0/0, 109 files; after change PASS 739/0/0, 110 files; targeted product-page-i18n 3/3"
  - cmd: npm run lint
    result: "PASS 248 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 443 references in 262 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 248 JS checked, 221 deploy files; provenance commit 0febe666"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 739/0/0, 110 files, exit 0; _Tests tree not modified"
