# Change plan — 2026-11-30 — missing mechanisms, free-first + paid-ready

rev: 1 — initial plan for all four batches (A/B/C/D), approved by the owner with the
constraint that cleanup must not touch product/checkout behaviour or break anything.

```yaml
task: "Add the missing maturity/scalability mechanisms free-first, with paid-tier adapters ready, and clean non-shipping artifacts"

scope:
  # Batch A — honest aggregate + cache readiness (no product impact)
  - file: scripts/lib/slo.mjs
    region: "new summarizeSLOs(measurements, corrective) after measureSLOs"
  - file: scripts/slo-monitor.mjs
    region: "aggregate block + console output; gate exit code unchanged"
  - file: scripts/lib/cache.mjs
    region: "new pure summarizeCacheResults(results)"
  - file: scripts/cache-hit-check.mjs
    region: "--samples, 5xx accounting, status, --strict condition"
  - file: test/slo-aggregate.test.js
    region: "new negative-control tests for overall:ok with 92.64% availability"
  - file: test/cache-readings.test.js
    region: "new tests: 5xx is not a hit"
  # Batch B — capacity tier + artifact byte budget + CI cache
  - file: config/capacity.json
    region: "new: tier=free, paid placeholders, artifact budgets"
  - file: scripts/lib/capacity.mjs
    region: "new: loadCapacity(root) with free defaults and validation"
  - file: scripts/artifact-budget.mjs
    region: "new: reads budget, scans release/Lighthouse/shipped assets"
  - file: scripts/lib/artifact.mjs
    region: "add pure measureArtifactBytes(root) + checkArtifactBudget()"
  - file: test/capacity-config.test.js
    region: "new: tier defaults, paid flags inert in tests"
  - file: test/artifact-budget.test.js
    region: "new: over-budget fails, under-budget passes"
  - file: package.json
    region: "scripts: capacity:check, artifact:budget"
  - file: .github/workflows/checks.yml
    region: "actions/cache for npm + artifact budget job"
  # Batch C — shared sweeper lock (free Supabase table, Redis-ready adapter)
  - file: supabase/schema.sql
    region: "sweeper_locks table + acquire_sweeper_lock() RPC (idempotent)"
  - file: src/config.js
    region: "SWEEPER_LOCK_* and REDIS_URL (paid-ready), default off"
  - file: src/orders.js
    region: "sweeper tick acquires the lock before sweeping"
  - file: test/sweeper-lock.test.js
    region: "new: no lock -> no sweep; leased lock -> sweep; failure -> no sweep"
  # Batch D — cleanup of non-shipping artifacts only
  - file: .gitignore
    region: "ignore release/*.zip and build-reports/lh-*.json"
  - file: release/*.zip
    region: "delete tracked historical packages (keep latest 1 if referenced)"
  - file: build-reports/lh-*.json
    region: "delete experimental Lighthouse JSON, keep lh-final.json"
  - file: docs/CHANGE-PLAN-2026-11-30-MECHANISMS.md
    region: "this plan, updated with verification results"

why: |
  metrics-slo.json (25/11) reported overall:"ok" while availability was 92.6428%
  against a 99.5% target and errorRate 7.3572% against 1%, because partial
  windows withdraw `breached`. metrics-cache-hit.json reported HIT 2/8 while
  three readings were 502. 20.3 MB of release zips and 12.3 MB of Lighthouse
  JSON are tracked/committed although they are not part of the deploy artifact.
  Three origins each run the order sweeper without a shared lock.

invariants_checked:
  metrics: "no self-certifying value; null/unknown stays null/unknown; gate still only fails on confirmed breach"
  checkout: "batches A/B/D do not touch routes, payments, catalogue or shipped content"
  sweeper: "Batch C keeps fail-safe: if the lock source is unavailable, no origin sweeps (never a duplicate sweep)"
  artifact: "publish-output/node contents unchanged; release zips are not deploy inputs"
  i18n: "no locale key or URL ownership change"
  catalog: "n/a (no catalog change)"

tests:
  existing: "baseline 2026-11-30: lint/audit/case/workflow PASS, npm test 745/745 (111 files), coverage 85.34/73.45/81.82"
  added:
    - test/slo-aggregate.test.js
    - test/cache-readings.test.js
    - test/capacity-config.test.js
    - test/artifact-budget.test.js
    - test/sweeper-lock.test.js
  changed: "none — no existing test weakened or skipped"

risk:
  wrong_behavior: "headline hides a degraded service; sweeper double-runs; a deploy input is deleted"
  detection: "negative-control tests + npm test + npm run workflow + gbuild + live /api/health smoke (repo-only change: no live deploy expected)"

verified:
  - cmd: "baseline (before edit)"
    result: "PASS — lint/audit/case/workflow, 745 tests, 111 files, coverage 85.34/73.45/81.82"
  - cmd: "Batch A — node --test test/slo-aggregate.test.js test/cache-readings.test.js test/slo-partial-window.test.js"
    result: "PASS — 15/15; lint 252 files"
  - cmd: "Batch B — npm run lint/workflow/capacity:check/artifact:budget + 9 new tests"
    result: "PASS — 9/9, tier=free paid=false lock=supabase-table; budget failed before cleanup as designed"
  - cmd: "Batch C — node --test test/sweeper-lock.test.js + lint/audit/case/workflow"
    result: "PASS — 4/4; lint 258 files, audit 35 groups 0 issues, case 463 refs, workflow 9"
  - cmd: "Batch D — npm run artifact:budget after cleanup"
    result: "PASS — release 2547 KiB (3 files), lighthouse 638.6 KiB (1 file), shipped assets 3567.8 KiB"
  - cmd: "full verify (npm test + coverage + build)"
    result: "PASS — 767/767 tests (116 files), coverage 85.49/73.94/82.06, build 225 deploy files"
  - cmd: "_Tests/gtest.ps1 -Project . -NonInteractive"
    result: "PASS — exit 0, 767/767"
  - cmd: "_Build/gbuild.ps1 -Project . -NonInteractive"
    result: "PASS — exit 0, security 0 critical/0 high/0 vuln, SAST findings=0, policy passed; generated release zip removed before sync"
  - cmd: "_Sync/gsync.ps1 -Project . -DryRun -Yes"
    result: "PASS — ahead 0 / behind 0, no conflict"
  - cmd: "_Sync/gsync.ps1 -Project . -CommitMessage ... -Yes"
    result: "PASS — commit 1f0a0b2, pushed 9af66c3..1f0a0b2 main -> origin/main; working tree 0/0 ahead/behind"
  - cmd: "GitHub commit status API"
    result: "pending at report time — CI checks workflow just started; live smoke after deploy not claimed"
```

## rev 2 — remaining code-only, free-tier mechanisms

Owner approved a second batch of 9 files after the first push. No route,
payment, catalogue or shipped content is touched.

```yaml
task: "Close the remaining code-only observability gaps and gate new corrective actions"

scope:
  - file: scripts/sla-monitor.mjs
    region: "import + overall from summarizeSLOs + console output"
  - file: scripts/lib/car.mjs
    region: "new: parseCarRecords + checkCarRecords (14-day budget, cutover 2026-12-01)"
  - file: scripts/car-gate.mjs
    region: "new CLI: npm run car:check, --file and --now overrides"
  - file: test/sla-aggregate.test.js
    region: "new contract test: one aggregate for both reporters"
  - file: test/car-gate.test.js
    region: "new: legacy grandfathered, new overdue fails, malformed fails"
  - file: package.json
    region: "script car:check"
  - file: .github/workflows/checks.yml
    region: "steps slo check / sla check / corrective action gate"
  - file: docs/CHANGE-PLAN-2026-11-30-MECHANISMS.md
    region: "this rev 2 section"
  - file: build-reports/car-records.jsonl
    region: "read-only input; four legacy Open records are reported, not deleted"

why: |
  scripts/sla-monitor.mjs still computed overall from `breached` alone, so the
  SLA headline repeated the SLO bug. Four Open CARs from 08-09/11 had no gate
  at all. A gate that failed on all four would be disabled, so new records get
  a real 14-day budget and the legacy population is explicitly grandfathered.

invariants_checked:
  metrics: "no self-certifying value; a degraded headline is visible but non-blocking"
  checkout: "n/a — no route, payment or catalogue change"
  catalog: "n/a (no catalog change)"
  ci: "no continue-on-error, no `|| true`; the new reporters fail only on a confirmed breach/overdue CAR"

tests:
  existing: "baseline rev 2: lint/audit/case/workflow PASS, 767/767 tests, coverage 85.49/73.90/82.06"
  added: [test/sla-aggregate.test.js, test/car-gate.test.js]
  changed: "none"

risk:
  wrong_behavior: "an overdue corrective action is silently ignored, or CI turns red on legacy records"
  detection: "negative-control tests + npm run car:check + npm test + npm run workflow"

verified:
  - cmd: "baseline rev 2 (before edit)"
    result: "PASS — lint/audit/case/workflow, 767 tests, 116 files, coverage 85.49/73.90/82.06"
  - cmd: "npm run lint / workflow / car:check + 13 targeted tests"
    result: "PASS — lint 262 files, workflow 9, car:check legacy=4 overdue=0, 13/13"
  - cmd: "full verify first attempt"
    result: "FAIL — 774/775; audit.test.js caught the deprecated npm-run flag form in a comment (scripts/car-gate.mjs:9). Test was correct; the comment was changed to the direct node invocation. The same string then had to be removed from this plan (guard scans docs too)."
  - cmd: "full verify retry 2 (npm test + coverage)"
    result: "PASS — 775/775 tests (118 files), coverage 85.55/73.82/82.13; the deprecated flag string was also removed from this plan because the guard scans docs"
```

## rev 3 — product grid degrades instead of emptying

```yaml
task: "Keep the server-rendered product grid visible when the catalogue refresh fails"

scope:
  - file: public/app.js
    region: "loadProducts() catch block"
  - file: test/product-grid-fallback.test.js
    region: "new: JSON parse error and 502 keep SSR cards; healthy API still refreshes"
  - file: public/i18n.js
    region: "remove orphan key products.loadErrorText from vi + en tables"
  - file: public/locales/{vi,en,de,es,fr,ja,zh-CN}.json
    region: "remove the same orphan key from all 7 locale assets"
  - file: docs/CHANGE-PLAN-2026-11-30-MECHANISMS.md
    region: "this rev 3 section, including the re-plan for the orphan cleanup"

why: |
  A buyer-side review reported "Failed to load data / Could not load products"
  and an empty store. Live checks showed /api/products returning 8 products and
  the homepage rendering them, so the report was a transient failure — but the
  root cause was real: loadProducts()'s catch replaced the already-rendered grid
  with an error panel. One failed fetch therefore turned a working catalogue
  into an empty shop.

invariants_checked:
  routing: "no route change"
  checkout: "no payment change; queued ?buy is left intact for a later good load"
  catalog: "n/a (no catalog change, no ops:catalog:apply needed)"
  styles: "no stylesheet change"
  metrics: "no self-certifying value; degraded state is marked on document.body for observability"

tests:
  existing: "npm test baseline before edit (see baseline log)"
  added: [test/product-grid-fallback.test.js]
  changed: none

risk:
  wrong_behavior: "buyer sees an empty grid or stale prices presented as fresh"
  detection: "negative-control tests with JSON.parse failure and 502; healthy-API regression test"

verified:
  - cmd: "targeted: node --test test/product-grid-fallback.test.js test/storefront-i18n.test.js + lint/audit/case/workflow"
    result: "first run: 33/33 but audit failed — products.loadErrorText became orphan; removed from public/i18n.js and all 7 locale JSONs (re-plan above), not weakened"
  - cmd: "full verify (npm test + coverage + build)"
    result: "PASS — 778/778 tests (119 files), coverage 85.55/73.82/82.13, build 227 deploy files"
```


