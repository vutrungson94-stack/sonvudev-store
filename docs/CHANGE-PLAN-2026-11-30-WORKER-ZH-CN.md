# Change plan — restore `zh-CN` maintenance-page locale after sync

rev: 1
task: "Keep the edge maintenance and rate-limit pages localized for `zh-CN` after `04ac7a8` renamed the Chinese locale."

scope:
  - file: cloudflare/origin-balancer/worker.js
    region: "LOCALES + MAINTENANCE_TEXT keys; localeOf matching; reuse existing seven-locale maintenance strings"
  - file: test/origin-balancer.test.js
    region: "add `zh-CN` URL-prefix, Accept-Language, `zh` alias, maintenance-page and rate-limit-page assertions"
  - file: docs/MAINTENANCE-MODE.md
    region: "correct the seven-locale list from `zh` to `zh-CN`"

why: |
  After `_Sync` pulled `04ac7a8`, `LOCALES` contains `zh-CN` and `public/locales/zh-CN.json`
  ships, but `MAINTENANCE_TEXT` still keys Chinese as `zh`; `MAINTENANCE_TEXT[locale]`
  misses and falls back to Vietnamese. The same commit did not update
  `localeOf`'s `slice(0, 2)`, so `Accept-Language: zh-CN` becomes `zh` and misses
  `zh-CN`, and `/zh-CN/...` would show Vietnamese copy on the maintenance page.
  This breaks the existing seven-locale edge-notice invariant for the renamed locale.
  No origin/failover logic, paid product, secret, payment, `_Tests`, or `_Build`
  behavior is changed.

invariants_checked:
  routing: "URL prefix still wins; `/zh-CN` maps to `zh-CN`; no new redirect"
  i18n: "locale codes match `src/i18n-registry.mjs` (`zh-CN`); `zh` aliases to `zh-CN`, mirroring `recognizedLocale`; unknown tags still fall back to `vi`; no shipped-catalog change"
  maintenance: "503/429 stay no-store, localized, `noindex,follow`, honest ETA, `Retry-After`; nothing is enabled on production"
  scope: "no `_Tests`, `_Build`, secret, payment, deploy, or origin `ORIGINS` change; no new dependency"

tests:
  existing: "npm test (baseline 735/0/0 across 109 files), npm run lint, npm run audit, npm run case, npm run workflow, npm run build"
  added:
    - "test/origin-balancer.test.js — `/zh-CN` prefix, `Accept-Language: zh-CN`, `zh` alias, `zh-CN` maintenance page, `zh-CN` rate-limit page"
  changed: "none"

repo_live_parity: "n/a (no catalog change; infra/docs only; not deploying in this step)"

risk:
  wrong_behavior: "Chinese visitors see Vietnamese fallback on degraded pages, or non-Chinese visitors get `zh-CN` incorrectly"
  detection: "npm test origin-balancer + full gates; existing `URL prefix picks the locale` and `maintenance page is localized` tests; no live flag is enabled"

verified:
  - cmd: npm test
    result: "baseline PASS 735/0/0, 109 files; after change PASS 736/0/0, 109 files; targeted node --test test/origin-balancer.test.js PASS 16/16"
  - cmd: npm run lint
    result: "PASS 247 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 441 references in 261 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 247 JS checked, 221 deploy files; provenance commit 04ac7a80"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 736/0/0, 109 files, exit 0; _Tests tree not modified"
