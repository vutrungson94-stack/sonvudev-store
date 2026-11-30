# Change plan — localize homepage blog cards for every shipped locale

rev: 1
task: "Make the homepage's three blog cards use the reader's locale instead of the English fallback."

scope:
  - file: src/blog.js
    region: "blogField() suffix helper and renderBlogFeed() locale extension fields"
  - file: public/app.js
    region: "homepage blog card loop: pick _title/_description/_url by currentLang()"
  - file: test/blog-and-ai-i18n.test.js
    region: "feed locale fields and homepage reader assertions"
  - file: docs/CHANGE-PLAN-2026-11-30-HOMEPAGE-BLOG-I18N.md
    region: "this plan"

why: |
  The `/fr/` homepage showed French chrome and one-column blog cards, but each
  card's title and description were English. `renderBlogFeed()` only exposed
  `_titleVi`/`_titleEn` and `_descriptionVi`/`_descriptionEn`, and the homepage
  loop selected `En` for every non-vi language. The blog post JSON already has
  `titleFr`/`descriptionFr` and the other locale fields; they never reached the
  homepage. No route, checkout, payment, origin, secret or catalogue change.

invariants_checked:
  i18n: "URL/stored language stays authoritative; the feed reuses the same blogField() chain as /fr/blog; fallback is En then Vi"
  reuse: "one blogSuffix() helper shared by blogField() and the feed, not a second hand-written table"
  mobile: "the one-column CSS rule from the previous change is untouched"
  scope: "four files; no gate weakened; no new dependency"

tests:
  existing: "baseline npm test 742/0/0, 111 files; lint/audit/case/workflow/build PASS; _Tests 742/0/0; _Build PASS"
  added:
    - "test/blog-and-ai-i18n.test.js — feed has _titleFr/_descriptionFr/_urlFr for all posts; homepage reads locale-suffixed extension fields"
  changed: "none"

repo_live_parity: "n/a (no catalog change; blog feed rendering only)"

risk:
  wrong_behavior: "a non-vi reader sees English titles on the homepage, or links to the wrong locale"
  detection: "npm test new test plus full gates; live smoke /fr/ and /zh-CN/ after deploy"

verified:
  - cmd: npm test
    result: "baseline PASS 742/0/0, 111 files; after change PASS 744/0/0, 111 files; targeted blog-and-ai-i18n 5/5"
  - cmd: npm run lint
    result: "PASS 249 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 447 references in 263 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 249 JS checked, 221 deploy files; provenance commit 3d252f5c"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 744/0/0, 111 files, exit 0; _Tests tree not modified"
