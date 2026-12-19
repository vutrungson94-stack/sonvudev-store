task: "Stop the growth operator from re-queueing slo-below-target (P1) for an availability breach that already has a corrective action on file, while keeping the P1 for an unmanaged breach"

tier: T1 — one module (scripts/growth-operator.mjs) + its targeted test; no routing/security/payment/i18n/catalog/schema/env/deploy surface.

scope:
  - file: scripts/growth-operator.mjs
    region: "slo signal doc + evaluateGrowthPlan availability block + collectSignals slo mapping (derive availabilityManaged from metrics-slo.json)"
  - file: test/growth-operator.test.js
    region: "add managed-vs-unmanaged availability breach cases (both directions)"
  - file: docs/CHANGE-PLAN-2026-12-19-SLO-MANAGED.md
    region: "whole file (new, this plan)"

why: |
  Issue #16 (updatedAt 2026-12-19T00:07:30Z) lists P1 slo-below-target with
  availability=96.5292. That value is the 2026-12-18 bot snapshot
  (metrics-slo.json generatedAt 2026-12-18T09:01:42Z): status breach,
  overall degraded, unresolvedBreachCount 0 — i.e. the November incident
  INC-20261117-01 already has a corrective action registered 2026-12-18
  (metrics-slo-corrective.json, due 2026-12-25) after the 2026-12-18 drill
  showed zero 5xx since 2026-11-29 (docs/incidents/2026-12-11-slo-availability.md).
  A fresh read-only drill today confirms no new incident:
  the 30d Cloudflare ingest in dry-run mode on 2026-12-19 gave
  172190 requests, 4980 serverErrors, availability 97.11%, coverage 29.997d
  (observed 2026-11-19T05:40Z..2026-12-19T05:35Z) — serverErrors fell from
  6130 (2026-12-18 drill) as the 18-19/11 503 cluster slid out of the 30-day
  window; the remaining errors are the 25-28/11 cluster, which exits the
  window 25-28/12. There is no code defect to fix for availability itself.
  The recurring defect is in the plan generator: collectSignals reads only
  availability + gaps from metrics-slo.json and drops the managed state, so
  evaluateGrowthPlan re-emits the same P1 every run. Local negative control
  before this change: evaluateGrowthPlan with the current snapshot signals
  (availability 96.5292, gaps []) returns exactly one task, slo-below-target
  P1 — every wake re-handles the same closed November incident.

invariants_checked:
  metrics: "no value hidden or lowered — metrics-slo.json still reports availability breach / overall degraded from scripts/lib/slo.mjs; the growth plan only stops re-queueing work that slo:check already classifies as managed (breach with corrective on file). An unmanaged breach still emits P1."
  derivation: "availabilityManaged requires measurements.availability.status === 'breach' AND overall === 'degraded'. In summarizeSLOs any unresolved breach forces overall 'breach', so degraded + availability breach implies availability is not unresolved. Absent/false keeps the old P1 behaviour (fail-safe toward visibility)."
  owner-scope: "no price/catalog/publish/ads/third-party-binary/money change; no GitHub issue edit; origin log-retention stays the owner's deferred decision due 2026-12-25 in the postmortem"
  shipped-content: "no src/ or public/ change; repo-live parity n/a (no catalog change)"

tests:
  existing: "baseline 2026-12-19 pre-change: lint PASS (338 files), audit PASS (36 groups, 0 issues), case PASS (534 refs, 353 files), workflow PASS (16 files), targeted growth+slo tests 27/27 PASS; negative control: evaluateGrowthPlan emits slo-below-target P1 for the managed snapshot above"
  added: "test/growth-operator.test.js — managed breach (availabilityManaged true, 96.5292) emits no slo-below-target; unmanaged breach (no flag) still emits it at P1"
  changed: "none"

risk:
  wrong_behavior: "a genuinely unmanaged availability breach could be suppressed if the managed derivation were wrong"
  detection: "derivation requires status breach + overall degraded (see above); both-direction tests pin the behaviour; test/slo-aggregate.test.js unchanged and still certifies breach-with-corrective = degraded, breach-without = breach (gate exit 1 in scripts/slo-monitor.mjs)"

verified:
  - cmd: "npm run lint / audit / case / workflow (baseline, pre-change)"
    result: "PASS x4 — lint 338 files, audit 36 groups 0 issues, case 534 refs in 353 files, workflow 16 files"
  - cmd: "node --test test/growth-operator.test.js test/slo-aggregate.test.js test/slo-ingest.test.js (baseline)"
    result: "PASS 27/27 pre-change"
  - cmd: "slo:ingest:cloudflare:30d in dry-run mode (2026-12-19, read-only)"
    result: "172190 requests, 4980 serverErrors, availability 97.11%, coverage 29.997d — no new 5xx window; November clusters sliding out"
  - cmd: "node --test test/growth-operator.test.js test/slo-aggregate.test.js test/slo-ingest.test.js (post-change)"
    result: "PASS 28/28 — new managed/unmanaged pair pins both directions"
  - cmd: "node scripts/growth-operator.mjs --offline (post-change; generated state reverted after capture)"
    result: "slo-below-target no longer emitted from the committed metrics-slo.json (managed derivation works end-to-end); remaining P1 offline is oversize-file:pc-cleanup only because local env lacks the workflow's GROWTH_REVIEWED"

rev: 1 — initial plan: managed-breach suppression in growth-operator for slo-below-target (P1).
