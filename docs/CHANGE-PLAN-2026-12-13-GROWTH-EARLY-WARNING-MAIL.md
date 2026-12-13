task: "Send SLO early-warning mail through the Resend channel the shop already uses, in Vietnamese, only on owner-relevant signals"

scope:
  - file: scripts/growth-mail.mjs (new)
    region: "pure helpers shouldSendMail/buildMail/criticalWarnings/readJson + Resend main guard"
  - file: test/growth-mail.test.js (new)
  - file: .github/workflows/growth-operator.yml
    region: "step 'mail progress digest to the owner' -> call scripts/growth-mail.mjs"
  - file: docs/CHANGE-PLAN-2026-12-13-GROWTH-EARLY-WARNING-MAIL.md (new, this plan)

why: |
  Postmortem docs/incidents/2026-12-11-slo-availability.md corrective action 1
  shipped the early-WARNING evaluation (commit daff211: evaluateSloEarlyWarnings
  in scripts/lib/slo.mjs, earlyWarnings in metrics-slo.json) but explicitly left
  "phan gui toi kenh thong bao cua chu shop chua lam — cho quyet dinh kenh".
  Owner decided 2026-12-13: reuse the existing Resend mail path, no new channel.
  The current workflow mails only when P0>0 or tasks dropped, so a critical
  availability/errorRate warning never reaches the owner.

invariants_checked:
  - "owner scope: no price, publish, ads, issue edit, third-party binary, money movement; mail goes to the owner's own SUPPORT_EMAIL"
  - "metrics honesty: warnings are read from committed metrics-slo.json; no value invented; partial-window flag preserved in the text"
  - "notification policy (plan 4): mail is for decisions, not noise -> only critical early warnings trigger a mail on an unchanged plan; warning-level alone does not"
  - "i18n: body written in Vietnamese with full diacritics, matching the owner's standing rule"
  - "workflow: no hardcoded domain/secret; RESEND_API_KEY still read from Render by the existing step; npm run workflow gate must stay green"
  - "reuse (AGENTS 4.2): evaluateSloEarlyWarnings already computes the levels; this change consumes its output, not a second threshold table"

tests:
  baseline: "recorded 2026-12-13 18:10 on the untouched tree — lint 324 files PASS, audit 36 groups PASS, case 517 refs PASS, workflow 16 PASS, targeted SLO 28/28"
  added: "shouldSendMail true for P0/dropped/manual/critical-warning, false for warning-level-only and clean; buildMail includes VI warning lines and no undefined; readJson returns null for a missing file"
  changed: "none — workflow only swaps an inline node -e body for the tested script"

risk:
  wrong_behavior: "a spam loop, or a missed warning"
  detection: "warning-level does not trigger; critical does; tests hold both; the mail prints a skip reason when env is unset exactly like the old step"

verified:
  - cmd: "node --test test/growth-mail.test.js"
    result: "PASS 6/6 — P0/dropped/manual/critical trigger; warning-level does not; VI body holds the warning and partial-window note; readJson missing -> null"
  - cmd: "node scripts/growth-mail.mjs (no env)"
    result: "printed 'RESEND_API_KEY/SUPPORT_EMAIL/EMAIL_FROM chưa đủ, bỏ qua', exit 0 — no mail sent in verification"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 326 files, audit 36 groups 0 issues, case 519 refs, workflow 16 files"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1021/1021, 156 test files (baseline 1015/1015, +6 tests)"
