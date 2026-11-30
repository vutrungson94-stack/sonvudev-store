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
