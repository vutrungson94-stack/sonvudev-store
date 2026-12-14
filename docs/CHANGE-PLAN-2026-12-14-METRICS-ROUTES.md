task: "Count array-form Express routes in metrics.mjs so the a07a630 ads.txt handler stops failing gates and Render build"

scope:
  - file: scripts/metrics.mjs
    region: "routes Set construction (line ~77) — accept both app.get(\"/x\") and app.get([\"/x\", \"/y\"]) forms, counting every quoted path"
  - file: test/metrics-routes.test.js (new)
  - file: docs/CHANGE-PLAN-2026-12-14-METRICS-ROUTES.md (new, this plan)

why: |
  Render deploys of a07a630 failed twice (34s) and CI checks #658 failed at
  the gates job while every test/coverage job passed. Local repro on a07a630:
  `npm run metrics` exits 1 with "routes: 51 -> 50 (route Express dang ky
  giam)" against the 2026-12-10 baseline. Root cause is the counter, not a
  lost route: a07a630 changed app.get("/ads.txt") to
  app.get(["/ads.txt", "/app-ads.txt"]), and the counter regex
  /app\.(get|...)\(\s*"([^"]+)"/ only matches the string form, so both paths
  dropped out of the count (51 -> 50) while a route was actually added.
  npm run build runs the same metrics gate, which is why Render aborted.
  The escapeRate line (? -> 0.3333, 1 escaped of 3 tracked) is measured data,
  not the failing regression: the local FAIL list names only routes.

invariants_checked:
  - "metrics honesty: count what is registered; do NOT bump the baseline with metrics:update to bless a miscount (that would record 50 and hide the parsing bug)"
  - "no app behavior change: src/app.js untouched; only the counter learns the array form it failed to parse"
  - "escapeRate stays visible: 33% (1/3, threshold 5%, CAR-20261211-01 on file) is tracked data for the SLO board, not something this fix alters or hides"

tests:
  baseline: "npm run metrics on a07a630 exits 1 (routes 51 -> 50); test/dora-metrics + test/metrics-root-relative 7/7 PASS (neither covers route counting)"
  added: "test/metrics-routes.test.js runs scripts/metrics.mjs as a subprocess and asserts exit 0 with no REGRESSION row (fails on the pre-fix counter)"
  changed: "none"

risk:
  wrong_behavior: "over-counting routes (e.g. quoted strings that are not paths) inflates the metric and masks a real route loss"
  detection: "capture is anchored to app.<method>( so only first-argument strings count; after fix: 59 routes (51 − 1 ads.txt miscounted as 0 + 2 ads paths + 7 paths from three pre-existing array registrations /admin*, / + /index.html, /lookup* the old regex also missed)"

verified:
  - cmd: "npm run metrics (before fix, on a07a630)"
    result: "FAIL exit 1 — routes 51 -> 50 REGRESSION (same failure as CI checks #658 gates job and Render build abort)"
  - cmd: "npm run metrics (after fix)"
    result: "PASS exit 0 — routes 51 -> 59 (+8: ads.txt pair + /admin*, / + /index.html, /lookup* array registrations the old regex missed); escapeRate ? -> 0.3333 remains visible measured data, not the failing regression"
  - cmd: "node --test test/metrics-routes.test.js test/dora-metrics.test.js test/metrics-root-relative.test.js"
    result: "PASS 8/8 (baseline 7/7 without the new file)"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 334 files, audit 36 groups, case 524 refs, workflow 16 files"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1038/1038, 161 test files"
  - cmd: "_Build/gbuild.ps1 -NonInteractive (post-commit)"
    result: "push only when this exits 0 (rule 6); Render redeploy verified via API after push"
