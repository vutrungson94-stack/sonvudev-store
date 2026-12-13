task: "Mark the early-warning corrective action done in the November SLO postmortem and append the 2026-12-13 Cloudflare dry-run evidence for slo-below-target"

scope:
  - file: docs/incidents/2026-12-11-slo-availability.md
    region: "corrective-action table row 1 (status) + appendix follow-up bullet"
  - file: docs/CHANGE-PLAN-2026-12-13-SLO-POSTMORTEM-UPDATE.md
    region: "whole file (new, this plan)"

why: |
  Issue #16 task slo-below-target (P1, availability 94.9273% < 99.5%) sends the
  next session to read docs/SLO.md and the latest postmortem. That postmortem
  still lists corrective action 1 (early-warning thresholds from SLO.md) as
  "Chua lam", but commit daff211 (2026-12-12) already shipped the evaluation
  in scripts/lib/slo.mjs + metrics-slo.json earlyWarnings. A fresh dry-run
  ingest on 2026-12-13 gives 94.94% over a still-partial 25.865d window
  (134290 requests, 6800 server errors — same error count as the 12/12
  snapshot, so no evidence of a new 5xx wave; adaptive sampling noise
  applies). The remaining resolution is time-based: the window completes
  ~2026-12-17 and the November error windows age out ~17-28/12. No measured
  number is changed; only the record's accuracy is.

invariants_checked:
  metrics: "no self-certifying number — status stays partial-window unknown; no new availability claim is published"
  shipped-content: "docs/ only; nothing under src/ or public/ changes"
  owner-scope: "notification-channel wiring and origin log retention stay owner decisions; this change does not touch them"

tests:
  existing: "baseline 2026-12-13: lint PASS (324 files), audit PASS (36 groups, 0 issues), case PASS (516 refs), workflow PASS (16); targeted slo tests 28/28 PASS before the change"
  added: "none — documentation accuracy only, no behavior change"
  changed: "none"

risk:
  wrong_behavior: "a wrong status claim misdirects the next incident responder"
  detection: "status cites commit daff211 and the 12-13 dry-run output verbatim; aggregates reproduce with npm run slo:ingest:cloudflare:30d --dry-run equivalent (node scripts/slo-ingest.mjs --cloudflare --days=30 --dry-run)"

verified:
  - cmd: "npm run lint / audit / case / workflow (baseline, pre-change)"
    result: "PASS x4 — lint 324 files, audit 36 groups 0 issues, case 516 refs, workflow 16 files"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 324 files, audit 36 groups 0 issues, case 516 refs, workflow 16 files"
  - cmd: "node --test test/slo-ingest.test.js test/slo-aggregate.test.js test/slo-partial-window.test.js"
    result: "PASS 28/28 post-change (baseline 28/28 pre-change)"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1014/1014, 155 test files"
  - cmd: "node scripts/slo-ingest.mjs --cloudflare --days=30 --dry-run (evidence run, writes nothing)"
    result: "134290 requests, 6800 server errors, availability 94.94%, coverage 25.865d partial, observed 2026-11-17T10:25Z..2026-12-13T07:10Z"

rev: 1 — initial plan, docs-only accuracy update for slo-below-target (P1).
