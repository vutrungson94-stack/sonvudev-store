# Change plan — read the URL prefix when rendering homepage blog cards

rev: 1
task: "Use the URL prefix as the language for homepage blog cards instead of I18N.lang, which can still be uninitialized."

scope:
  - file: public/app.js
    region: "homepage blog card block: pathname prefix wins over currentLang()"
  - file: test/blog-and-ai-i18n.test.js
    region: "assert the blog renderer reads the URL prefix"
  - file: docs/CHANGE-PLAN-2026-11-30-BLOG-URL-LANG.md
    region: "this plan"

why: |
  `i18n.js` calls boot() on DOMContentLoaded. Deferred `app.js` runs before that
  event, and a cached blog feed can resolve first, so `currentLang()` still
  returned the stored/default language while the page chrome was later rendered
  French. The cards therefore used `_titleEn`. The URL prefix is the contract
  everywhere else in this repo, so the blog cards must read it directly.

invariants_checked:
  i18n: "URL prefix wins, matching AGENTS.md and i18n.js boot()"
  reuse: "no new helper module; a single regex in the existing blog block"
  scope: "two code/test files plus this plan; no feed, cache, checkout or secret change"

tests:
  existing: "baseline npm test PASS 745/0/0, 111 files"
  added: "test/blog-and-ai-i18n.test.js — homepage blog renderer reads location.pathname prefix"
  changed: "none"

repo_live_parity: "n/a (no catalog change)"

risk:
  wrong_behavior: "a prefixed page renders cards in the stored language instead of the URL language"
  detection: "targeted test + full gates; live /fr/ homepage cards in French"

verified:
  - cmd: npm test
    result: "baseline PASS 745/0/0, 111 files; after change PASS with 111 files; targeted blog-and-ai-i18n 5/5"
  - cmd: npm run lint
    result: "PASS 249 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 447 references in 263 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 249 JS checked, 221 deploy files; provenance commit 27b86c1a"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 745/0/0, 111 files, exit 0; _Tests tree not modified"
