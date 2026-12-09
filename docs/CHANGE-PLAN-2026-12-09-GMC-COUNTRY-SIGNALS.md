# Change plan — GMC store-quality country signals (AU/CA/GB/US)

rev: 2 — same-day correction: per-country currencies in the shipping cell
(AUD/CAD/GBP/USD) made GMC disapprove all five items with "Đơn vị tiền tệ
không nhất quán" (one currency per item across all price attributes).
All shipping entries now use the product price currency (VND); the country
list and schema destinations are unchanged. Tests updated after
demonstrating the two exact-string failures against the corrected code.

task: "Declare free instant-download shipping and the 30-day return policy for
AU, CA, GB and US (in each country's own currency in the feed) so Merchant
Center store quality stops reporting missing signals for those countries."

scope:
  - file: src/pages.js
    region: "renderMerchantFeed shipping cell; digitalShippingDetails
    shippingDestination; merchantReturnPolicy applicableCountry — one shared
    served-country list (VN, AU, CA, GB, US)"
  - file: test/merchant-feed.test.js, test/ai-discovery.test.js
    region: "the two exact-string shipping assertions — updated only after
    demonstrating they fail against the production change alone"
  - file: WORKFLOW.md
    region: "merchant listing invariant bullet (feed shipping VN+AU -> five
    served countries in local currencies)"
  - file: docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md
    region: "new dated section recording the owner-side GMC settings that
    must mirror the feed (shipping service + returns countries, Fetch now)"

why: |
  Owner screenshot 2026-12-09: Merchant Center "Chất lượng cửa hàng" (store
  quality) flags Úc, Canada and Vương quốc Anh as "Thiếu tín hiệu" (missing
  signals) with a "Khắc phục" (fix) action. Root cause, verified in code:
  the feed declared shipping only for VN+AU (in VND), the JSON-LD destinations
  and return-policy countries named VN only, and Google requires a shipping
  cost — 0 for downloads, in the target country's currency (answer/12471847)
  — for Shopping ads/free listings in AU, CA, GB and US. Owner decision
  2026-12-09: the shop does sell to AU/CA/GB/US (download delivery is
  instant and worldwide; PayPal is international), so declare the signals
  rather than removing the countries.

invariants_checked:
  merchant: "feed price still the product's own shelf price/currency (never
    converted); shipping 0 in LOCAL currency per country (0 converts to 0,
    but Google's download-shipping guidance names the target currency);
    returnMethod stays ReturnByMail with applicableCountry now listing every
    served country; deliveryTime stays zero; free products stay out of the
    feed; no shipping_weight/dimensions"
  copy: "the /refund story is unchanged (30 days, free return) — the schema
    and feed now name the same countries the GMC account-level returns
    policy must be set to (owner checklist in the GMC doc); no promise is
    added that /refund does not make"
  routing/i18n: "no change"

tests:
  existing: "merchant-feed.test.js and ai-discovery.test.js assert the exact
    shipping cell; purchase-link-contract.test.js asserts applicableCountry
    includes VN"
  added: "assertions in merchant-feed.test.js for the five-country local-
    currency cell and in purchase-link-contract.test.js for the expanded
    applicableCountry/shippingDestination (additive, not replacements of
    intent)"
  changed: "the two exact shipping strings, updated after the production
    change alone made them fail (demonstrated run recorded in the commit
    session)"
  baseline: "npm run lint/audit/case/workflow PASS and npm test 973/973 at
    ba076153 (unchanged tree)"

risk:
  wrong_behavior: "GMC rejects the new shipping cell format or currency and
    disapproves items that were live"
  detection: "npm test merchant-feed/ai-discovery; after deploy, live
    /merchant-feed.tsv inspection + GMC Fetch now result on the owner's
    side; deployed-site seo:check in CI"
  accepted residual: "account-level GMC settings (shipping service and
    returns countries, Fetch now) are owner clicks in the GMC UI that code
    cannot perform; listed step-by-step in the GMC doc. Selling digital
    services into GB/CA/AU/US carries per-country tax-registration
    thresholds as revenue grows — owner decision recorded 2026-12-09."
