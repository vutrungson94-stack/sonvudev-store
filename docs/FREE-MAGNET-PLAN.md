# Change plan — free magnet funnel (Spark Capacity Tester)

rev: 1 — owner approved wave 1 + wave 2 on 2026-11-30. Free tier only.

Status 2026-12-08: shipped and live. `recordFreeLead` maps to snake_case
columns (consent bug fixed in `ca9874e5`); leads carry `product_slug` and a
nurture step counter, with 3 nurture touches at +2d/+5d/+7d
(`src/nurture.mjs`, kill switch `FREE_NURTURE_DISABLED=1`) and a retention
prune (`FREE_LEAD_RETENTION_DAYS`, default 90, floored at 30). The funnel is
no longer Spark-only: `mousewheel-vba` (2026-12-06) and
`dotnet-sdk-portable-updater` (2026-12-08) joined `/free` by the same
price-flip runbook in `WORKFLOW.md` §7.5 — see `docs/HANDOFF-2026-12-08.md`.

```yaml
task: "Turn the USB capacity guide into a free, email-capturing lead magnet without touching checkout"

scope:
  - file: src/freebies.mjs
    region: "new: FREE_MAGNET definition, request validation, recordFreeLead (Supabase + outbox fallback)"
  - file: src/config.js
    region: "freeDownload settings (enabled, ipLimit, emailLimit, leadTable)"
  - file: supabase/schema.sql
    region: "free_leads table + index, service-role only"
  - file: src/rate-limit.js
    region: "freeDownloadThrottled exported from the existing limiter"
  - file: src/app.js
    region: "free.html in indexablePages + localized routes; POST /api/free-download"
  - file: src/pages.js
    region: "STATIC_PAGES + STATIC_META for free.html"
  - file: src/blog.js
    region: "free CTA appended only to the USB capacity guide"
  - file: public/free.html
    region: "new SSR landing with email + consent form"
  - file: public/free.js
    region: "new: submit form, render presigned download link"
  - file: public/i18n.js + public/locales/{vi,en,de,es,fr,ja,zh-CN}.json
    region: "free.*, blog.freeCta, privacy.freeLeads keys in all 7 locales"
  - file: public/privacy.html
    region: "one paragraph describing free-lead email storage"
  - file: src/notify.js
    region: "notifyFreeLead() reusing deliver(); no change to order templates"
  - file: scripts/build-web.mjs
    region: "required files include free.html and free.js"
  - file: scripts/e2e-check.mjs
    region: "assert /free 200 and /api/free-download validation"
  - file: test/free-funnel.test.js
    region: "new: validation, consent, rate limit, no order created, no ?buy change"

why: |
  The store already has problem-solving guides and a working checkout, but no
  acquisition asset. Review of the buyer journey and the repository showed the
  strongest candidate is the USB-capacity guide: high problem intent, an existing
  article, a 5-second PASS/FAIL demo, the cheapest product (99k), and common free
  alternatives (H2testw/f3) that make a free download credible. Giving this one
  tool away trades a small direct sale for an opted-in email and trust, with an
  upsell path to RAMCleaner (299k) and Business (499k).

invariants_checked:
  catalog: "n/a (no catalog change, no ops:catalog:apply needed)"
  checkout: "/api/checkout, ?buy deep link and PURCHASE-LINK-RULES untouched"
  content: "magnet definition and CTA copy live in src/ and public/, not data/ (AGENTS.md §4)"
  i18n: "new keys in public/i18n.js and all 7 locale assets; parity gate stays green"
  metrics: "no self-certifying value; lead source (supabase|outbox) is reported"
  legal: "privacy policy updated before any email is stored"
  ci: "no continue-on-error, no deprecated npm-run flag form"

risk:
  wrong_behavior: "an email is stored without consent, a lead becomes an order, or the wrong R2 object is served"
  detection: "validation tests, route tests, e2e assertion, byte-level audit of shipped content"

verified:
  - cmd: "baseline before edit (2026-11-30)"
    result: "lint/audit/case/workflow PASS, 778/778 tests"
  - cmd: "(to be filled after verification)"
    result: pending
```
