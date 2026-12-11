task: "Write the retrospective postmortem for the November SLO availability windows so slo-below-target has a root-cause record"

scope:
  - file: docs/incidents/2026-12-11-slo-availability.md
    region: "whole file (new)"
  - file: docs/CHANGE-PLAN-2026-12-11-SLO-POSTMORTEM.md
    region: "whole file (this plan)"

why: |
  Issue #16 task slo-below-target (P1) requires reading docs/SLO.md and the
  latest postmortem, then finding the error window in Cloudflare data and
  handling the root cause. No postmortem file existed. A 2026-12-11
  Cloudflare GraphQL breakdown shows the 5xx errors concentrated in two
  windows (2026-11-17..20 as 503, 2026-11-25..28 as 502) and zero errors
  from 2026-11-29 onward, so the record can now be written from evidence
  instead of the window aggregate alone.

invariants_checked:
  metrics: "no self-certifying number — postmortem records availability as partial-window unknown, exactly as metrics-slo.json does"
  shipped-content: "docs/ only; nothing under src/ or public/ changes"
  secrets: "no env values in the document; evidence is counts and codes only"

tests:
  existing: "baseline 2026-12-11: lint PASS (324 files), audit PASS (36 groups, 0 issues), case PASS, workflow PASS (16 workflows); slo-aggregate/slo-ingest/slo-partial-window tests unchanged by a docs-only change"
  added: "none — documentation of measured Cloudflare evidence, no behavior change"
  changed: "none"

risk:
  wrong_behavior: "a wrong root-cause claim misdirects future incident work"
  detection: "postmortem separates proven facts (daily/hourly/path breakdowns) from undetermined mechanism; re-running slo-ingest reproduces the aggregates"

verified:
  - cmd: "npm run lint / audit / case / workflow (baseline, pre-change)"
    result: "PASS ×4 (see above)"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 324 files, audit 36 groups 0 issues, case 516 refs, workflow 16 files"
  - cmd: "node --test test/slo-ingest.test.js test/slo-aggregate.test.js test/slo-partial-window.test.js"
    result: "PASS 23/23"
  - cmd: "npm run slo:ingest:cloudflare:30d (evidence run, dry-run breakdown by day/hour/path)"
    result: "130900 requests, 8400 server errors, availability 93.5829%, coverage 24.25d partial; errors concentrated 2026-11-17..20 (503) and 2026-11-25..28 (502), zero from 2026-11-29"

rev: 1 — initial plan, docs-only retrospective postmortem for slo-below-target.
