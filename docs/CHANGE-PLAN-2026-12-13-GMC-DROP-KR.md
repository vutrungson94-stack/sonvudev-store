task: "Drop South Korea from the single GMC country list so the feed matches the owner's GMC target countries"

scope:
  - file: src/pages.js
    region: "GMC_TARGET_COUNTRIES comment + array (remove KR)"
  - file: docs/CHANGE-PLAN-2026-12-13-GMC-DROP-KR.md (new, this plan)

why: |
  After the owner clicked Fetch now on 2026-12-13, GMC "Cần chú ý" showed
  three blockers on all 6 products: missing South Korea BRN, "Yêu cầu địa
  phương" (Russia), and "Đơn vị tiền tệ không được hỗ trợ". The owner had
  already unticked South Korea and then Russia in GMC, but the feed's single
  country list still shipped to KR (RU was already absent), so the two sides
  disagreed. Google's own docs (about currency conversion) say conversion is
  unavailable in South Korea, so a VND feed cannot clear the KR currency
  check either. Removing KR from the one list fixes both KR errors without a
  currency change — a currency change is explicitly out of scope here because
  it disapproved all 5 items on 2026-12-09 ("Đơn vị tiền tệ không nhất quán").

invariants_checked:
  - "single source: applicableCountry, shippingDestination and feed shipping all derive from GMC_TARGET_COUNTRIES; three tests derive their expected value from the same export, so no test hardcodes a country count"
  - "no price/currency change: price stays the shelf price in VND; VND shelf price and /merchant-feed.tsv price unchanged"
  - "owner scope: BRN, target-country ticks, shipping service, returns and Ads remain owner clicks in Google accounts"
  - "shipped content: docs/ and src/pages.js only; no data/products.json change -> n/a for WORKFLOW 7.6"

tests:
  baseline: "recorded on bd987b6 (untouched) — lint 326 files, audit 36 groups, case 519 refs, workflow 16, npm test 1021/1021"
  added: "none — the three country-derived tests (merchant-feed, ai-discovery, purchase-link-contract) recompute from the export"
  changed: "none"
  targeted: "node --test test/merchant-feed.test.js test/ai-discovery.test.js test/purchase-link-contract.test.js"

risk:
  wrong_behavior: "dropping a country that should still be advertised"
  detection: "owner already removed KR in GMC; the website still serves KR buyers — only the advertising list narrows by one"

verified:
  - cmd: "node --test test/merchant-feed.test.js test/ai-discovery.test.js test/purchase-link-contract.test.js"
    result: "PASS 8/8 + 23/23 + 5/5 — all three derive expected countries from the single export"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 326 files, audit 36 groups, case 519 refs, workflow 16 files"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1021/1021, 156 test files (same as baseline — no test changed)"
