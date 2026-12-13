task: "Expand GMC feed/returns to every Google-supported target country from one country list and show a live market FX rate on non-VI product pages"

scope:
  - file: src/pages.js
    region: "new exported GMC_TARGET_COUNTRIES; schema applicableCountry/shippingDestination; renderMerchantFeed shipping; display rate in renderProductPage"
  - file: test/merchant-feed.test.js
    region: "expected shipping string derived from the exported country list"
  - file: test/ai-discovery.test.js
    region: "expected 5-country shipping string derived from the exported country list"
  - file: test/purchase-link-contract.test.js
    region: "return-policy country assertion derived from the exported country list"

why: |
  Owner decided to advertise globally, not only VN/AU/CA/GB/US. The five-country
  list was hardcoded in one constant and duplicated in three tests. Google
  Merchant Center supports 71 target countries; Russia is excluded because
  Google pauses ads to users in Russia and the account already has a local-
  requirements flag. Embargoed territories (Crimea, Cuba, DNR, LNR, Iran, North
  Korea) are not in the GMC supported list. Display price used a fixed 26,000
  VND/USD even though src/rates.js already has a cached live rate; owner asked
  to use the live market rate while keeping the VND shelf price unchanged.

invariants_checked:
  prices: "Feed price and JSON-LD Offer price stay the product's own VND shelf price; only the displayed non-VI amount uses the live rate"
  schema: "applicableCountry, shippingDestination and feed shipping all derive from one exported list; returnMethod stays ReturnByMail and deliveryTime 0"
  i18n: "locale routes unchanged; only the displayed number changes"
  checkout: "checkout still uses src/rates.js via src/paypal.js; no change to payment flow"
  scope: "4 code/test files plus this plan = 5 files"

tests:
  existing: "baseline lint/audit/case/workflow PASS; npm test 1014/1014 PASS"
  added: "none — existing assertions updated to derive from the single country list"
  changed: "merchant-feed, ai-discovery and purchase-link-contract assertions no longer hardcode the 5-country string"

risk:
  wrong_behavior: "A target country missing from the feed loses visibility; a display rate outage shows a stale number"
  detection: "merchant-feed tests assert every country in the exported list appears with 0 VND; rates.js fallback covers offline"

verified:
  - cmd: "npm run lint / audit / case / workflow + npm test (post-change)"
    result: "lint PASS 324 files; audit PASS 36 groups; case PASS 517 refs; workflow PASS 16; npm test PASS 1014/1014, 155 files"
  - cmd: "node --test on merchant-feed/ai-discovery/purchase-link-contract"
    result: "PASS 8/8 + 23/23 + 4/4 after restoring test-polluted data/products.json"
