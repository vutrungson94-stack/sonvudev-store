# Change plan — end-of-day handoff (2026-11-30)

rev: 1
task: "Record the true state at the end of 2026-11-30, including the still-unresolved French homepage blog cards."

scope:
  - file: docs/THIRD-ORIGIN-GCP.md
    region: "auto-update section: push job + cron fallback"
  - file: docs/MAINTENANCE-MODE.md
    region: "third origin section: both auto-update layers"
  - file: docs/HANDOFF-2026-11-30.md
    region: "new end-of-day state, capacity estimate, blocked item and next move"
  - file: BAN-GIAO-19-11-2026.md (workspace root, not a git repo)
    region: "current section"

why: |
  The owner asked to stop for the day and leave the docs truthful. The GCP third
  origin is live and now has two auto-update layers, but the French homepage blog
  cards still render in English after several attempted fixes. Hiding that would
  make the next session start from a false assumption. Documentation only; no
  runtime, secret, payment, checkout or origin change in this commit.

invariants_checked:
  maintenance: "no flag enabled; 503/429 behavior unchanged"
  origin: "ORIGINS stays Fly + Render + gcp.sonvudev.com; no raw IP"
  scope: "four files, no code/gate change; no new dependency"

tests:
  existing: "npm run audit + npm run workflow (docs only; last full gates 745/0/0)"
  added: "none"
  changed: "none"

repo_live_parity: "n/a (no catalog change)"

risk:
  wrong_behavior: "next session believes the blog i18n issue is fixed and skips the real diagnosis"
  detection: "docs/HANDOFF-2026-11-30.md states the failed verification explicitly"

verified:
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: live smoke
    result: "apex /api/health ok:true commit c181402; all three origins on current commit after CI"
