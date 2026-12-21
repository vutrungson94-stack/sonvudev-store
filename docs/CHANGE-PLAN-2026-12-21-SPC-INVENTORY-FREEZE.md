# Change plan — 2026-12-21 — SPC inventory freeze (issue #16, `spc-measuring`)

rev: 1 — initial plan.

```yaml
task: "Unfreeze SPC sample accumulation so the daily metrics-trends snapshot is never discarded by its own gate"
tier: "T2 (workflow + measurement gate; full gate set on the final tree)"
scope:
  - file: scripts/lib/spc.mjs
    region: "add exported NON_SPC_METRICS (inventory counters, metrics.mjs first block)"
  - file: scripts/spc-control-chart.mjs
    region: "import NON_SPC_METRICS from lib/spc.mjs; drop the local ['routes'] set"
  - file: test/spc-control-chart.test.js
    region: "negative controls: inventory excluded, process metrics not, run rule unchanged"
  - file: .github/workflows/metrics-trends.yml
    region: "'commit the snapshot' step gains if: always()"
  - file: docs/CHANGE-PLAN-2026-12-21-SPC-INVENTORY-FREEZE.md
    region: "this plan"
why: |
  Issue #16 `spc-measuring` (highest-priority non-approval item; the three
  toolchain items need owner approval). Its next step is "let metrics-trends
  run daily". It cannot: CI runs 50467233994 (2026-12-19) and 50604422687
  (2026-12-20) fail at `npm run spc:check` with "[spc] OUT OF CONTROL: 6
  metric(s) ... tests, testFiles, dependencies, i18nKeys, indexablePages,
  localizedPages" and the job dies before the commit step, so the 25th
  snapshot is lost every run and the series freezes at n=24 (last snapshot
  2026-12-18). Reproduced locally before any edit: `npm run metrics:trends`
  (25 snapshots, exit 0) then `npm run spc:check` exit 1, same six metrics.
  Root cause: spc-control-chart.mjs lines 32-35 already state inventory
  counters are not SPC material and are gated directionally in metrics.mjs,
  but only `routes` was excluded. Monotonic counters (tests 461 -> 1039)
  trip the 8-points-one-side rule permanently once n reaches 25.
invariants_checked:
  metrics: "MIN_SAMPLE=25, 3-sigma limits and the run/trend rules in lib/spc.mjs are unchanged; only the applicability scope is corrected to the script's own stated principle. Inventory metrics keep their directional baseline gate in metrics.mjs (up must not fall, down must not rise)."
  self_certifying: "no gate is silenced: process metrics (deploymentFrequency, leadTimeDays, changeFailureRate, escapeRate, sloBreachCount) stay in SPC and still fail it when sufficient and out of control; the workflow change preserves the red verdict, it only stops discarding the measurement."
  scope: "no price/catalog/publishing/ads/routing/i18n/payment files touched; generated metrics-*.json from local verification are reverted, not committed (the daily bot regenerates them)"
tests:
  existing: "test/spc-control-chart.test.js 9/9 baseline; baseline gates: lint 338 PASS, audit 36 groups/0, case 534 PASS, workflow 16 PASS, full npm test 1064/1064 (164 files)"
  added: "negative controls in test/spc-control-chart.test.js (inventory keys excluded, the five process keys not excluded, run rule still fires on a growing series)"
  changed: "none (no existing assertion altered)"
risk:
  wrong_behavior: "a real process metric wrongly excluded from SPC would never fail the gate"
  detection: "negative-control test asserts the five process metrics are NOT in NON_SPC_METRICS, importing the same set the chart script runs"
  residual: "DORA process metrics are weekly values repeated daily; their run rule may still fire when they reach n=25 (~6 snapshots). That is now a visible red job with the snapshot preserved (if: always()), not a silent freeze; whether run rules should exit-1 on step series is an owner decision left for the resulting P1, not guessed here."
verified:
  - cmd: "npm run metrics:trends && npm run spc:check (after fix, local 25-snapshot series)"
    result: "PENDING"
  - cmd: "node --test test/spc-control-chart.test.js test/growth-operator.test.js"
    result: "PENDING"
  - cmd: "npm run lint; npm run audit; npm run case; npm run workflow; npm test; npm run build"
    result: "PENDING"
```
