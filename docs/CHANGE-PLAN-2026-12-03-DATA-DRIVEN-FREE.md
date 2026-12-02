# Change plan — 2026-12-03 — Zero-maintenance free-product funnel

rev: 1 — initial plan. Owner requirement: adding a free product must not require
any code/template/config edit. Everything is derived from the catalogue.

```yaml
task: "Make /free, its download form and the free feed derive from every free product in the catalogue"

scope:
  - file: src/pages.js
    region: "renderFreeProductsList() + freeProductsHtml token; renderFreeProductsFeed() per-product free_url"
  - file: src/app.js
    region: "free.html served with catalog:true; /api/free-download resolves productSlug and checks isFreeProduct"
  - file: src/freebies.mjs
    region: "validFreeRequest accepts optional productSlug (slug marker stays 'free'); recordFreeLead records it"
  - file: public/free.html
    region: "{{freeProductsHtml}} placeholder after the benefits list"
  - file: public/free.js
    region: "read ?product=<slug> and send productSlug in the POST body"
  - file: test/data-driven-free.test.js
    region: "new test file — two free products from catalogue, correct file per selection, paid product refused, lead records slug, feed per-product href"
  - file: WORKFLOW.md
    region: "§7.5 — one bullet recording that the free funnel is catalogue-driven"
  - file: docs/CHANGE-PLAN-2026-12-03-DATA-DRIVEN-FREE.md
    region: "this plan"

why: |
  /free, FREE_MAGNET and /api/free-download are hardwired to one product
  (spark-capacity-tester-pro). A second free product would appear in the grid and
  on its own product page, but the /free form would still hand out the USB binary
  and the free feed would send every item to the same page. The owner wants an
  admin-only workflow: create a product at price 0 and everything follows from
  that one catalogue fact. No free-product list, no per-product config and no
  template edit.

invariants_checked:
  shipped_content: "the list is rendered from the live catalogue into the existing src/public artifact; no new runtime data path"
  no_third_party: "no script/pixel/host added; CSP and the no-third-party rule stay as they are"
  honesty: "only products that isFreeProduct() recognises are listed; a paid or missing slug is refused, never silently swapped"
  i18n: "list labels/titles come from locale JSON and post/product locale fields, rendered server-side; the static form keeps data-i18n"
  backward_compat: "body slug must still be 'free' and the legacy no-product request still serves the original tool"
  purchase_links: "free cards link to /product/<slug> (discovery) and /free?product=<slug> (download), never /?buy="

tests:
  existing: "baseline after the previous push: npm test 846/846, build/lint/workflow/gtest/gbuild all green"
  added:
    - "test/data-driven-free.test.js — list from catalogue, per-product download, paid/missing refused, lead records productSlug, per-product feed href"
  changed: "test/free-funnel.test.js — fixture created spark-capacity-tester-pro at price 99000 but expected a free download. It passed before only because the endpoint ignored the catalogue; with the new isFreeProduct check it returned 503 (demonstrated by running the test against the fixed code first). Changed the fixture to price 0/free true — the test now describes a real free product. No assertion was weakened."

risk:
  wrong_behavior: "the form hands out the wrong binary, a paid product gets a free download, /<lang>/free shows Vietnamese list, or a new free product needs a code edit"
  detection: "new test + free-funnel + free-price + merchant-feed + seo + purchase-link-contract gates; live smoke on /free with two free products"

verified:
  - cmd: old free-funnel test against the fixed endpoint
    result: "EXPECTED FAIL — 503 because its fixture was a paid product; proves the fixture edit is legitimate"
  - cmd: node --test test/data-driven-free.test.js test/free-funnel.test.js test/free-price.test.js test/merchant-feed.test.js test/guide-links.test.js
    result: "PASS — 27/27 after the fixture fix"
  - cmd: npm test
    result: "PASS — 851/851 (130 files), 0 fail"
  - cmd: npm run build; npm run lint; npm run workflow
    result: "PASS — 89 required files, 280 JS files, 238 deploy files packaged; lint 280 files; workflow 9"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS — 851/851, exit 0"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS — security 0 critical / 0 high / 0 vulnerabilities, SAST 0 findings, policy passed"
```
