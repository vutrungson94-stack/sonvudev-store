task: "Give the free download a next step: link the dead upsell sentence on /free and make the welcome mail name the tool just downloaded"

scope:
  - file: public/free.html
    region: "free.upsell paragraph (line 40) — wrap the sentence in the same text-link pattern as the guide link below it, pointing at the catalogue (/#products)"
  - file: src/app.js
    region: "/api/free-download welcome call — pass the resolved productSlug instead of the generic request slug ('free')"
  - file: src/notify.js
    region: "notifyFreeLead — look the product up by slug, name it and link its product page in the lead's language; drop the Spark-specific 'empty drive' instruction for every tool; fall back to the old generic copy when the slug does not resolve"
  - file: test/free-welcome-mail.test.js (new — the pre-existing test/free-funnel.test.js keeps its six validation/lead tests untouched)
  - file: docs/CHANGE-PLAN-2026-12-13-FREE-FUNNEL.md (new, this plan)

why: |
  Owner removed paid Google Ads on 2026-12-13 and chose organic traffic; the
  free-to-Pro funnel is the free main road. Negative control on eb29495
  (repro-funnel.mjs, deleted after):
  - /free upsell sentence is plain text with no link ("upsell is link: false") —
    at the moment of highest intent the page dead-ends.
  - The browser sends slug 'free' and /api/free-download forwards that generic
    slug to the welcome mail ("passes resolved productSlug: false"), so the
    mail cannot name the tool: it mentions "empty drive" (Spark USB copy sent
    for MouseWheel/.NET leads too) and links only the homepage.
  The paid nudge otherwise arrives only at nurture step 2 (day 7).

invariants_checked:
  - "purchase links: the new /free link is discovery to the catalogue (/#products), never /?buy= (PURCHASE-LINK-RULES); the welcome mail links the product PAGE, not checkout"
  - "i18n: the upsell span keeps data-i18n and the guide-link shape (a > span), which localizeStaticHtml rebuilds without flattening the link; welcome mail stays vi/en with locale-prefixed product URL"
  - "no scarcity/discount claims invented (merchant-policy): copy only names the tool and its page; no price is quoted in mail (price lives on the page)"
  - "mail failure fire-and-forget stays: notifyFreeLead still returns sent:false instead of throwing; /api/free-download response unchanged"
  - "reuse: getProductBySlug from src/store.js (already imported by notify via projectRoot/updateOrder); no new helper or dependency"
  - "no catalog/price change -> n/a for WORKFLOW 7.6"

tests:
  baseline: "node --test nurture/free-context/free-price/data-driven-free/blog = 53/53 PASS, lint 326 PASS, audit 36 groups PASS on eb29495"
  added: "test/free-welcome-mail.test.js — upsell sentence is a catalogue link (and not ?buy=); welcome mail for mousewheel-vba names MouseWheel, links /product/mousewheel-vba, and carries no 'empty drive'/'ổ trống'; EN mail keeps the /en/ prefix; generic slug keeps the fallback without inventing a product"
  changed: "none"

risk:
  wrong_behavior: "a wrong product name/URL in the welcome mail, or a broken localized /free page"
  detection: "negative control before, targeted tests after, full suite once; live check of /free markup after deploy"

verified:
  - cmd: "repro-funnel.mjs negative control (deleted after)"
    result: "before — upsell is link: false; caller passes generic slug; welcome mentions empty drive, names no product. after — all four flip to true/false correctly"
  - cmd: "node --test test/free-funnel.test.js test/free-welcome-mail.test.js test/nurture.test.js + free-context/free-price/data-driven-free/blog"
    result: "existing free-funnel 6/6 preserved (first draft overwrote it, restored from HEAD and moved new tests to free-welcome-mail.test.js); new file 4/4; nurture 6/6; targeted set 53/53 baseline kept"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 326 files, audit 36 groups, case 518 refs, workflow 16 files"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1025/1025, 157 test files"
