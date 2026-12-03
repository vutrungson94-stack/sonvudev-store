# Change Plan — rotate first-party sponsor slots by UTC day

rev: 1 — initial plan.

```yaml
task: "Allow several first-party sponsor slots in SPONSORS_JSON and rotate them by UTC day, keeping SPONSOR_* as slot 1"

scope:
  - file: src/lib/sponsors.mjs
    region: "new shared helper: isHttpUrl, normalizeSponsor(s), sponsorForDay"
  - file: src/config.js
    region: "read SPONSORS_JSON via value(), normalize into env.sponsors"
  - file: src/pages.js
    region: "renderProductPage() picks sponsorForDay(env.sponsors) with legacy SPONSOR_* fallback"
  - file: scripts/sync-render.mjs
    region: "ALLOWED gains SPONSORS_JSON"
  - file: .env.example, deploy/sonvudev-store.env.example
    region: "document SPONSORS_JSON"
  - file: test/deploy-env.test.js
    region: "OPTIONAL gains SPONSORS_JSON with a written reason"
  - file: WORKFLOW.md
    region: "§7.5 sponsor-slot invariant notes day-based rotation"
  - file: test/sponsor-rotation.test.js
    region: "new tests for parsing, validation and deterministic rotation"

why: |
  The owner deployed a real Shopee affiliate slot and it is live on all three
  origins (verified: /product/spark-capacity-tester-pro renders one sponsor-ad
  with the tracking link). Editing three env vars per advertiser is the minimum
  manual work for a single slot; the owner wants several sponsors without an ad
  network. Per-visitor rotation is impossible here: the edge caches product HTML
  for one day (PUBLIC_PAGE_CACHE), and WORKFLOW.md §7.5 forbids client-side ad JS.
  A deterministic UTC-day index keeps one first-party text link per page, is
  stable across all three origins, causes no layout shift and needs no script.

invariants_checked:
  - "first-party only: no script, pixel, iframe, external asset or ad-network host added"
  - "WORKFLOW §7.5 no-third-party rule unchanged; only the slot section is extended"
  - "CSP, Permissions-Policy and mobile script order untouched"
  - "rendered sponsor is still server-side text with rel=sponsored nofollow noopener and localized 'Quảng cáo' label"
  - "empty/invalid config renders no banner; never fabricate an advertiser"
  - "existing SPONSOR_NAME/TAGLINE/URL keep working as the single-slot fallback"

tests:
  existing: "test/sponsor-ad.test.js, test/free-product-promo.test.js, test/env-contract.test.js, test/deploy-env.test.js, test/deploy-gate.test.js — unchanged expectations"
  added: "test/sponsor-rotation.test.js — invalid JSON ignored, javascript:/relative URLs rejected, same day -> same slot, next day -> next slot, wrap-around, JSON wins over legacy slot"
  changed: "test/deploy-env.test.js — OPTIONAL map gains SPONSORS_JSON with a reason (a genuinely optional business setting, not a weakened assertion)"

risk:
  wrong_behavior: "a slot with an unsafe URL is rendered, a visitor sees two banners, or rotation changes mid-day and breaks the cached HTML/CLS contract"
  detection: "new tests, full npm test, lint/audit/case/workflow/build, plus a live check that one sponsor-ad appears on the free product page and none on paid pages"

verified:
  - cmd: "npm test (baseline)"
    result: "PASS — 881/881, 135 file test"
```
