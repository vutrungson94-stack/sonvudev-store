task: "Mark the early-warning mail wiring done in the November SLO postmortem and record the deferred origin-log decision"

scope:
  - file: docs/incidents/2026-12-11-slo-availability.md
    region: "corrective-action table rows 1-2 (status columns)"
  - file: docs/CHANGE-PLAN-2026-12-13-SLO-POSTMORTEM-MAIL.md (new, this plan)

why: |
  The postmortem still said the notification-channel wiring was "chua lam —
  cho quyet dinh kenh". The owner chose the existing Resend mail channel on
  2026-12-13 and commit bd987b6 shipped it (scripts/growth-mail.mjs, called by
  the growth-operator workflow; critical warnings mail, warning-level stays
  in metrics-slo.json). The next incident responder must not re-plan finished
  work. Row 2 records the same day's decision to defer origin access-log
  retention and use Cloudflare GraphQL (30-day, day/hour/path breakdown)
  instead. No measured number changes.

invariants_checked:
  metrics: "no number altered; statuses cite commits daff211/bd987b6"
  shipped-content: "docs/ only; nothing under src/ or public/ changes"
  owner-scope: "no channel, price, ads or account change made here"

tests:
  existing: "targeted SLO suites unchanged (slo-ingest/slo-aggregate/slo-partial-window/slo-monitor)"
  added: "none — documentation accuracy only"
  changed: "none"

risk:
  wrong_behavior: "a wrong status claim misdirects the next responder"
  detection: "status cites bd987b6 and scripts/growth-mail.mjs; _Build gate before push"

verified:
  - cmd: "node --test test/slo-ingest.test.js test/slo-aggregate.test.js test/slo-partial-window.test.js test/slo-monitor.test.js test/growth-mail.test.js"
    result: "PASS 34/34"
  - cmd: "npm run lint / audit (post-change, docs only)"
    result: "PASS — lint 327 files, audit 36 groups 0 issues"
  - cmd: "_Build/gbuild.ps1 -NonInteractive (post-commit)"
    result: "push only when this exits 0 (rule 6); recorded in the commit/push report"
