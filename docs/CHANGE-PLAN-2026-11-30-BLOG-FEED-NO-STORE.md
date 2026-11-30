# Change plan — stop stale `/blog.json` breaking localized homepage cards

rev: 1
task: "Never cache /blog.json so homepage blog cards always read the current locale fields."

scope:
  - file: cloudflare/origin-balancer/worker.js
    region: "isCacheable() — exclude /blog.json from the Worker Cache API"
  - file: src/app.js
    region: "GET /blog.json response Cache-Control: no-store instead of max-age=3600"
  - file: test/origin-balancer.test.js
    region: "assert /blog.json is not cacheable"
  - file: test/blog.test.js
    region: "assert /blog.json answers Cache-Control: no-store"
  - file: docs/CHANGE-PLAN-2026-11-30-BLOG-FEED-NO-STORE.md
    region: "this plan"

why: |
  After the feed was extended with `_titleFr`/`_titleZhCN`, the French homepage
  still showed English cards. The feed had been cached by the Worker Cache API
  (and the origin sent `public, max-age=3600`), so browsers kept receiving the
  old vi/en-only extension fields. Purging fixed it once, but the next content
  change would break it again. The feed is small and read once per page load, so
  freshness is worth one origin fetch.

invariants_checked:
  i18n: "URL prefix/stored language still decides the locale; feed carries all locale fields"
  routing: "no route or redirect changes; /blog.json still returns the same JSON shape"
  cost: "one small JSON fetch per page load; Cloudflare cache stays for heavy static assets and pages"
  scope: "five files; no gate weakened; no new dependency; no payment/secret change"

tests:
  existing: "baseline npm test PASS 744/0/0, 111 files"
  added:
    - "test/origin-balancer.test.js — /blog.json is never cached by the Worker"
    - "test/blog.test.js — /blog.json sets Cache-Control: no-store"
  changed: "none"

repo_live_parity: "n/a (no catalog change; feed cache behavior only)"

risk:
  wrong_behavior: "stale locale fields return and the homepage falls back to English again"
  detection: "targeted tests + full gates; live GET /blog.json header and French homepage smoke"

verified:
  - cmd: npm test
    result: "baseline PASS 744/0/0, 111 files; after change PASS with 111 files; targeted 42/42"
  - cmd: npm run lint
    result: "PASS 249 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 447 references in 263 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 249 JS checked, 221 deploy files; provenance commit cda6d099"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 744/0/0, 111 files, exit 0; _Tests tree not modified"
