# Change plan — cache-bust the homepage blog feed request

rev: 1
task: "Fetch /blog.json with a fresh query key so a stale Worker Cache entry can never keep English card titles."

scope:
  - file: public/app.js
    region: "homepage blog card fetch: '/blog.json?v=' + Date.now()"
  - file: test/blog-and-ai-i18n.test.js
    region: "assert the homepage uses a cache-busted feed URL"
  - file: docs/CHANGE-PLAN-2026-11-30-BLOG-FEED-CACHE-KEY.md
    region: "this plan"

why: |
  Even after /blog.json was marked no-store and the Worker excluded it from
  caching, a Worker Cache entry created before the locale fields were added kept
  serving the old vi/en-only feed for the exact URL. Purging did not clear that
  entry; a random query did. A timestamp query key makes the homepage always
  read the current feed. The feed is small (~20 KB) and one extra origin fetch
  per page load is acceptable compared with wrong-language cards.

invariants_checked:
  i18n: "locale fields still chosen by currentLang(); this only changes the cache key"
  cost: "one small JSON fetch per page load; heavy static assets and pages stay cached"
  scope: "three files; no gate weakened; no new dependency"

tests:
  existing: "baseline npm test PASS 744/0/0, 111 files"
  added: "test/blog-and-ai-i18n.test.js — homepage feed URL carries ?v="
  changed: "none"

repo_live_parity: "n/a (no catalog change)"

risk:
  wrong_behavior: "stale English card titles return after a translation change"
  detection: "targeted test + full gates; live GET /blog.json?v=<n> shows no-store and _titleFr; French homepage smoke"

verified:
  - cmd: npm test
    result: "baseline PASS 744/0/0, 111 files; after change PASS with 111 files; targeted blog-and-ai-i18n 5/5"
  - cmd: npm run lint
    result: "PASS 249 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 447 references in 263 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 249 JS checked, 221 deploy files; provenance commit 2e028699"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 744/0/0, 111 files, exit 0; _Tests tree not modified"
