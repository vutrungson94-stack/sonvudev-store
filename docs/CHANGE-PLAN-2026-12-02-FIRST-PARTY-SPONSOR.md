# Change plan — 2026-12-02 — First-party sponsor banner (no ad network)

rev: 1 — initial plan. Owner chose a directly-sold sponsor slot over AdSense/
Ezoic: zero ad spend, no third-party script, no CSP/privacy-policy reversal.

```yaml
task: "Show a directly-sold sponsor slot on free/0đ product pages without any ad-network script"

scope:
  - file: src/config.js
    region: "new env.sponsor { name, tagline, url } beside freeDownload — empty by default"
  - file: src/pages.js
    region: "renderSponsorAd(lang, copy, slot) near renderFreePromo(); add sponsored label to COPY_VI/EN/DE/ES/FR/JA/ZH; call it only when isFreeProduct(product)"
  - file: .env.example
    region: "document SPONSOR_NAME / SPONSOR_TAGLINE / SPONSOR_URL as empty optional values"
  - file: deploy/sonvudev-store.env.example
    region: "same three variables, empty"
  - file: scripts/sync-render.mjs
    region: "add the same three keys to the keys pushed to Render"
  - file: test/sponsor-ad.test.js
    region: "new test file — free-only, rel=sponsored, localized label, no script, invalid URL rejected, empty config renders nothing"
  - file: WORKFLOW.md
    region: "§7.5 — one bullet recording that sponsor slots stay first-party text links"
  - file: docs/CHANGE-PLAN-2026-12-02-FIRST-PARTY-SPONSOR.md
    region: "this plan"

why: |
  The owner wants advertising revenue with zero ad spend and without affecting
  visitors. Ad networks would require reversing the WORKFLOW §7.5 no-third-party
  rule, widening CSP to unsafe-inline/Google hosts, rewriting the privacy claim
  ("data not shared for advertising"), and still give no guaranteed income
  (account approval, ad blockers, payment threshold). A directly-sold slot is a
  first-party text link: the owner pastes a real advertiser's details into env,
  the slot renders only on free/0đ product pages, and Google sees rel=sponsored.
  No script, no pixel, no iframe, no external asset, no price change.

invariants_checked:
  no_third_party: "no script/iframe/pixel/host added; CSP, Permissions-Policy and the no-third-party rule stay exactly as they are"
  no_invented_content: "empty SPONSOR_* means no banner at all; no placeholder advertiser is ever fabricated"
  i18n: "label comes from the existing per-language scalar copy tables; product pages still ship no data-i18n (test/seo.test.js)"
  purchase_links: "the sponsor link is an external paid placement with rel=sponsored nofollow noopener, never /?buy= and never a product-page purchase action"
  scope: "rendered only for isFreeProduct(product); paid product pages untouched"
  honesty: "privacy/legal copy about third-party advertising is untouched because no third party receives data"

tests:
  existing: "rev-3 gates all green before this change: npm test 836/836, audit/lint/case/workflow PASS, build/gtest/gbuild PASS"
  added:
    - "test/sponsor-ad.test.js — renders only on free pages, rel=sponsored, localized label, no script/third-party tag, javascript: URL rejected, empty slot renders nothing"
  changed: "test/deploy-env.test.js — the OPTIONAL map gained the three SPONSOR_* keys with written reasons after the full suite failed with 'SPONSOR_* unaccounted in render.yaml/OPTIONAL'. This is a contract update for a genuinely optional config, not a weakened assertion: the same test still requires every other read variable to be declared or justified."

risk:
  wrong_behavior: "a banner appears on a paid product page, invents an advertiser when unset, accepts a non-http URL, or breaks the no-third-party invariant"
  detection: "new test + env-contract + seo.test.js + purchase-link-contract + analytics-defer gates; live smoke on /product/spark-capacity-tester-pro"

verified:
  - cmd: node --test test/sponsor-ad.test.js test/env-contract.test.js test/deploy-env.test.js
    result: "PASS — 24/24 after adding SPONSOR_* to the deploy-env OPTIONAL map with reasons"
  - cmd: npm test
    result: "PASS — 841/841 (128 files), 0 fail"
  - cmd: npm run build; npm run lint; npm run workflow
    result: "PASS — 89 required files, 278 JS files, 238 deploy files packaged; lint 278 files; workflow 9"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS — 841/841, exit 0"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS — security 0 critical / 0 high / 0 vulnerabilities, SAST 0 findings, policy passed"
```
