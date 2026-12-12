task: "Add early-warning evaluation to the SLO aggregate so degrading windows surface in the daily snapshot before a certified breach"

scope:
  - file: scripts/lib/slo.mjs
    region: "new evaluateSloEarlyWarnings export after summarizeSLOs"
  - file: scripts/slo-monitor.mjs
    region: "import, result.earlyWarnings field, console line (exit code unchanged)"
  - file: test/slo-aggregate.test.js
    region: "new cases for the helper, following the existing measurement fixture"

why: |
  Postmortem docs/incidents/2026-12-11-slo-availability.md corrective
  action 1: the November windows were only visible in the 30-day snapshot
  as degraded, with no early-warning surface. docs/SLO.md defines
  early-warning thresholds (availability <99.7% / critical <99%, errorRate
  >2% / >5%, API p95 >700ms) that no code evaluated. The snapshot the bot
  commits daily is the right surface: warnings appear there the same day,
  while the notification channel itself stays an owner decision.

invariants_checked:
  metrics: "no self-certifying number — warnings report measured values and thresholds; gate exit semantics unchanged"
  reporters: "summarizeSLOs untouched; sla-monitor and burn-rate keep their behavior (additive field only in slo-monitor output)"
  partial-window: "warnings may fire on partial windows but carry partialWindow: true and never certify a breach"

tests:
  existing: "baseline 2026-12-12: lint/audit/case/workflow PASS; slo-aggregate, slo-ingest, slo-partial-window suites green"
  added: "evaluateSloEarlyWarnings cases in test/slo-aggregate.test.js (healthy, warning/critical boundaries, garbage evidence, partial-window passthrough)"
  changed: "none"

risk:
  wrong_behavior: "a warning thresholds typo turns the daily snapshot noisy or silent"
  detection: "targeted slo tests first, then full suite once; slo:check locally must print EARLY WARNING for the current 94.86% availability"

verified:
  - cmd: "npm run lint / audit / case / workflow (baseline, pre-change)"
    result: "PASS x4"
  - cmd: "node --test test/slo-aggregate.test.js test/slo-ingest.test.js test/slo-partial-window.test.js"
    result: "PASS 28/28 (includes 5 new early-warning cases)"
  - cmd: "npm run slo:check (smoke on real local evidence)"
    result: "prints '[slo] EARLY WARNING: availability 93.5829% crossed the critical threshold 99% (docs/SLO.md); errorRate 6.4171% crossed the critical threshold 5% (docs/SLO.md)', exit 0; metrics-slo.json restored afterwards (bot-owned file)"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4"
  - cmd: "npm test (full suite)"
    result: "PASS 1014/1014 across 155 test files (first attempts were cut by server restarts; the completed run is the verdict)"
  - cmd: "npm run build"
    result: "PASS — 89 required files, metrics/provenance PASS, 277 deploy files packaged into publish-output/node"
  - cmd: "node scripts/slo-ingest.mjs --cloudflare --days=30 --dry-run (2026-12-12, evidence for slo-below-target)"
    result: "133400 requests, 6800 serverErrors, availability 94.90%, errorRate 5.10%, coverage 25.174d (partial window, observed 2026-11-17T10:25Z..2026-12-12T14:35Z). No SLO claim — window still short of 30 days; consistent with issue #16's 94.8578%."

rev: 2 — verification completed 2026-12-12 (targeted 28/28, full suite 1014/1014, build PASS). Corrective action 1 of the 2026-12-11 postmortem, detection only (notification channel is an owner decision).
