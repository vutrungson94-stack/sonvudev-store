# Change plan — Express 5 bump: canary test reads the renamed router (2026-12-10)

Baseline on `main` (`05afcc56`, Express 4): lint/audit/case/workflow PASS,
`test/canary.test.js` 5/5 PASS. On PR #7 (`e35976bf`, Express 5.3.0) CI run
48455872148 failed exactly one test in shards plain/coverage 4/8:
`middleware canary được đăng ký một lần…` — `app._router` is undefined.

```yaml
task: "Fix the canary registration test for Express 5, whose router moved from app._router to the app.router getter, so PR #7 (express 4.22.3 -> 5.3.0) goes green without touching production code"

scope:
  - file: test/canary.test.js
    region: "layers() reads (app._router ?? app.router)?.stack?.length — Express 4 private name first, Express 5 public lazy getter second; assertion intent unchanged (router exists, layer count does not grow per request)"
  - file: docs/CHANGE-PLAN-2026-12-10-EXPRESS5-CANARY.md
    region: "this plan"

why: |
  Express 5.3.0 lib/application.js defines `router` as a lazy getter and no
  longer sets `_router` (verified in the published package). The test was
  introspecting a private Express 4 internal; production code never reads
  _router (grep: only this test). Every other CI shard on the PR is green
  (gates, e2e-axe, 14 of 16 test shards, CodeQL), which is the evidence the
  bump itself is compatible — the failure is the test's private-API peephole,
  not app behavior. Per AGENTS.md the test change is justified by that proof:
  red on the PR tree before the fix, green after, same assertion strength
  (both majors' router stacks are counted identically).

invariants_checked:
  production: "src/ untouched — the bump ships exactly as Dependabot built it"
  tests: "no assertion weakened; the layer-growth check now reads both majors' internal names"

tests:
  existing: "CI run 48455872148 shards (all green except canary), local baseline above"
  added: "none — existing canary test covers both majors after the accessor fix"
  changed: "test/canary.test.js layers() only"

risk:
  wrong_behavior: "Express 5 breaks a runtime path no test reaches"
  detection: "full suite + build on this branch, then post-merge main CI (deploy jobs) and a live smoke of /, /api/products, /api/health, /merchant-feed.tsv"
```

verified:
  - cmd: "baseline main: lint/audit/case/workflow + canary"
    result: "PASS (canary 5/5 on Express 4)"
  - cmd: "PR branch before fix: node --test test/canary.test.js (Express 5)"
    result: "FAIL — 1/5, 'ứng dụng phải có router sau khi khởi tạo' (reproduces CI)"
  - cmd: "PR branch after fix: canary + full suite + build"
    result: "PASS — canary 5/5 on Express 5.3.0; full suite 989/989; build PASS; lint/audit/case/workflow PASS"
