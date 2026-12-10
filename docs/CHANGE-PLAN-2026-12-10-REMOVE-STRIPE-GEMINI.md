# Change plan — remove Stripe, wire optional Gemini summarizer (2026-12-10)

Baseline at `c18ff2ca`: lint/audit/case/workflow PASS; targeted suites green.

Owner decisions this session: (1) Stripe does not fit the free/self-hosted
direction of the shop — remove it entirely rather than leave it dormant;
(2) the SEO-demand assistant should have an optional AI summarization step
via a free-tier key (Google Gemini AI Studio chosen by the owner).

```yaml
task: "Remove every Stripe surface (checkout option, webhook, return page, env declarations, tests, i18n keys) keeping PayPal + bank transfer, and add an env-gated Gemini summarizer to the monthly SEO report that fails soft without a key"

scope:
  - file: src/stripe.js, public/stripe-return.html, public/stripe-return.js, test/stripe.test.js, test/stripe-checkout.test.js, docs/STRIPE-SETUP.md
    region: "deleted"
  - file: src/app.js
    region: "stripe import, /api/stripe/webhook route, checkout session creation (new + resume), method parse branch, options passing, AUTH_EXEMPT path, supportPages entry"
  - file: src/payments.js
    region: "paymentOptions loses the stripe parameter/branch; international preference falls back to PayPal (unchanged when Stripe was off)"
  - file: src/config.js
    region: "env.stripe + isConfigured.stripe removed; env.gemini { apiKey, model } + isConfigured.gemini added"
  - file: public/i18n.js + public/locales/*.json
    region: "pay.option.stripe* and api.err.stripeUnconfigured keys removed in all 8 locales"
  - file: scripts/audit-web.mjs
    region: "stripe-return alternatives removed from route/entry-page patterns"
  - file: scripts/sync-render.mjs, .env.example, deploy/sonvudev-store.env.example, test/deploy-env.test.js
    region: "STRIPE_* keys replaced by GEMINI_API_KEY/GEMINI_MODEL (OPTIONAL-map placement, same as Stripe had)"
  - file: WORKFLOW.md
    region: "§7.5 Stripe sentence replaced with the removal decision"
  - file: test/payment-options.test.js
    region: "new small suite: no stripe option exists, preferences bank (domestic) / PayPal (intl) hold"
  - file: metrics-baseline.json
    region: "metrics:update — localizedPages 13 -> 12 is the deleted stripe-return page, an intentional reduction the gate asked to record"
  - file: scripts/seo-queries-report.mjs + .github/workflows/seo-demand.yml + test/seo-ai-report.test.js
    region: "--ai flag: buildSeoAiPrompt / fetchGeminiSuggestions / parseGeminiText (pure builders tested; network path fail-soft); workflow reads GEMINI_* from Render if present"
  - file: src/blog-posts/tang-toc-han-ram.json
    region: "titleDe/descriptionDe lead with the exact GSC query 'Arbeitsspeicher leeren' (9-12 impressions in the owner's screenshot)"

why: |
  Stripe requires a supported-country entity (Vietnam is not one) and the
  owner chose not to pursue Atlas/MoR now; a dormant env-gated rail whose
  country premise is false is dead code with a live-looking switch. PayPal
  and bank transfer already cover every buyer the shop can actually serve.
  The Gemini step is report-only: aggregated, anonymized query terms go to
  the provider, output is suggestions for a human to approve, and without
  a key the deterministic report is byte-identical to today.

invariants_checked:
  payments: "existing Stripe orders in the DB (none expected; keys were never set) would resume as bank_transfer instructions via the generic path; PayPal/bank flows untouched"
  env-parity: "env-contract + deploy-env suites hold the key registries (config/render.yaml/sync-render/templates) — removals and additions land in every registry together"
  runtime: "no client script loads anything new; /api/search-query and checkout responses lose only the stripe option/session fields"

tests:
  existing: "checkout/return/order suites green at baseline"
  added: "payment-options (no-stripe preferences), seo-ai-report pure builders"
  changed: "deploy-env OPTIONAL map swaps STRIPE entries for GEMINI entries"

risk:
  wrong_behavior: "a missed Stripe reference breaks boot or checkout (mitigated: full suite + live options probe)"
  detection: "grep stripe over src/public/scripts must return only historical docs; /api/checkout/options live check lists no stripe"
```

Owner step afterwards: create the Gemini key in AI Studio, store it in
`SonVuDev-secrets\llm-api.txt` (or set `GEMINI_API_KEY` on Render directly),
then dispatch `seo-demand.yml` once to prove the AI section path.

verified:
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 999 tests, 154 files; lint/audit/case/workflow PASS; build PASS after the intentional metrics-baseline update (localizedPages 13 -> 12)"
  - cmd: "grep stripe over src/public/scripts; live /api/checkout/options"
    result: "PASS — no code references remain (historical docs only); live options are exactly bank_transfer,paypal"
  - cmd: "Gemini live probes with the owner's Render key (models list + generateContent)"
    result: "key valid; gemini-2.5-flash 404s for new users, gemini-flash-latest intermittently 503s under demand, gemini-3.5-flash answered in 3.6s — hence alias + fallback (commits 32a3b2e1, f36e10f4)"
  - cmd: "gh workflow run seo-demand.yml (run 48505120718)"
    result: "PASS — artifact contains a real AI suggestions section"

verified:
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 999 tests, 154 files; lint/audit/case/workflow PASS; build PASS after the intentional metrics-baseline update (localizedPages 13 -> 12)"
  - cmd: "grep stripe over src/public/scripts (case-insensitive)"
    result: "PASS — no matches outside historical docs and this plan"
  - cmd: "node scripts/seo-queries-report.mjs --ai (no key configured)"
    result: "PASS — deterministic report prints, AI section reports the missing key and is skipped"
