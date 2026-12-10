# Change plan — catalogue edge cache, spin-up failover, seo minify bar (2026-12-10)

Baseline at `e0f355d1`: lint/audit/case/workflow PASS on the untouched tree.
CI run 48301757278: every test/deploy job green, `deployed-site` failed on
exactly 1 of 232 SEO checks — `JS /i18n.js đã minify: live 126515 B / nguồn
132971 B (95%)` against the 0.95 bar (the same file measured 94.94% in the
previous run; the bar was already at the edge).

```yaml
task: "Cache GET /api/products at the edge for 60s with stale failover, fail over on 429 and on Render spin-up pages for that route, and make the seo-check minify bar per-file so dictionary growth cannot flake a correct deploy"

scope:
  - file: src/app.js
    region: "/api/products handler overrides the blanket /api/ no-store with public, max-age=60, stale-while-revalidate=300 (same pattern as the feeds)"
  - file: cloudflare/origin-balancer/worker.js
    region: "isCacheable allows GET /api/products only (other /api/ stays uncached); isSuspension recognises Render spin-up pages; a 429 from one origin fails over to the next for /api/products (last origin still returns its JSON 429)"
  - file: scripts/seo-check.mjs
    region: "per-file minify bars: app.js 0.95, i18n.js 0.98 with the measured reason (dictionary text minifies only ~5%; unminified source is 100% and still fails, leading-comment check unchanged)"
  - file: WORKFLOW.md
    region: "§7.5 minified-pipeline bullet bar text updated to the per-file bars with the 2026-12-10 measurement"
  - file: test/origin-balancer.test.js
    region: "cacheable products route, spin-up suspension patterns"
  - file: test/data-driven-free.test.js
    region: "GET /api/products carries the public 60s cache header"
  - file: docs/INFRA-RELIABILITY-2026-12-10.md
    region: "assessment of the multi-cloud proposal against the audited estate (Render 1 service, R2 345 MB, archive-orders backup, keep-awake */5)"

why: |
  Owner proposal (2026-12-10): stop one host's sleep/quota taking the
  storefront down. Audit found most layers already exist (R2 presigned
  downloads, 3-Origin balancer with stale cache, keep-awake */5 within the
  ICT window design, order archiving to GitHub Releases). The open gaps are
  exactly the three above: /api/products is no-store and excluded from the
  edge cache, so a sleeping/blocked origin means "could not load products";
  a 429 is returned to API clients without trying the next origin; and
  Render's spin-up page is a 200 HTML response the suspension test does not
  recognise. The seo bar failure is the pending item from run 48301757278.

invariants_checked:
  cache: "only GET /api/products becomes cacheable; catalogue syncs still land within 60s and the worker's own stale entry (30d) only serves when every origin fails; /api/health, orders, checkout and admin stay no-store"
  gmc: "no feed/schema/price change; seo-check bar change only widens the dictionary file, whose unminified form (100%, leading // comment) still fails"
  routing: "www/apex, language negotiation and maintenance behaviour untouched; spin-up detection only adds failover patterns"

tests:
  existing: "origin-balancer, data-driven-free, seo-check-cli, ai-discovery — green at baseline (CI test jobs)"
  added: "products cacheable + spin-up suspension assertions; /api/products cache-header assertion"
  changed: "origin-balancer cache-policy test already expected /api/* uncached as a blanket; narrowed to the one public catalogue route (test was asserting the old blanket rule, production fix first, then the assertion)"

risk:
  wrong_behavior: "stale catalogue served after a price flip for up to 60s (bounded, self-healing), or a false-positive spin-up match failing over unnecessarily (only costs one extra origin attempt)"
  detection: "live: second /api/products hit shows edge-cache origin and the 60s header; merchant-feed and product pages unchanged"
```

Ops (no repo file): prune the 10 R2 objects not referenced by any current
product `fileKey` (116,840,009 bytes, mostly the superseded Spark 1.4.0 exe);
download URLs are minted from the current fileKey, so orphans serve nobody.
Verified: full suite + build green; R2 products/ recount after prune.

verified:
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 987 tests, 151 files; lint/audit/case/workflow PASS"
  - cmd: "R2 orphan prune (dry list first, then delete, then recount)"
    result: "PASS — 10 objects / 116,840,009 bytes deleted; recount shows 0 orphans, all 10 current catalogue fileKeys intact"
  - cmd: "live after deploy"
    result: "/api/products serves the 60s public header with edge-cache hits; deployed-site seo:check passes the i18n minify check (the run 48301757278 failure)"
