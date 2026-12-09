# Change plan — opaque logo, free-price schema, device-language product pages

rev: 1

task: "Make the brand logo non-transparent on search surfaces, stop a free
product publishing its old shelf price in structured data, and answer an
unprefixed product URL in the visitor device's default language (English when
that language is not shipped), for every product."

scope:
  - file: scripts/make-logo-assets.mjs (+ regenerated public/logo-*.png,
    public/icon-*.png, public/favicon.ico, public/favicon.svg)
    region: "transparent set -> opaque white tile set for the externally
    consumed slots (favicon, PWA icons, Organization logo); header ink mark,
    mint-on-dark mark and Safari mask icon stay transparent"
  - file: src/pages.js
    region: "productOffer() — price derived from isFreeProduct(), so a product
    flipped via the free flag publishes price 0 in JSON-LD even if its price
    column still holds the old shelf price"
  - file: src/app.js
    region: "redirectRootLangToEnglish / preferredLanguage — extended from /
    to /product/:slug, device first Accept-Language tag wins, unsupported tag
    falls back to English, missing/* serves Vietnamese, bot user-agents are
    never redirected; 302 + Vary: Accept-Language + no-store"
  - file: cloudflare/origin-balancer/worker.js
    region: "same negotiation for browser navigations, before the edge cache
    lookup, so a Vietnamese page cached at /product/<slug> is never served to
    an English device"
  - file: data/products.json
    region: "Vietnamese shortDescription/description/features for the three
    products whose Vietnamese column held English copy (dotnet-sdk-portable-
    updater, ramcleaner-business, excel-trusted-locations-setup); priceUsd 0
    for the two free products that still carried 4"
  - file: WORKFLOW.md
    region: "the 'No redirect based on browser language' bullet, rewritten to
    the scoped negotiation above"
  - file: test/logo.test.js, test/price-flip.test.js,
    test/origin-balancer.test.js, test/language-negotiation.test.js (new)
    region: "opaque-corner assertions; free-flag schema price; Worker and
    origin negotiation matrices; Vietnamese-page coherence for the three
    translated products"

why: |
  Owner report 2026-12-09 with two screenshots: (1) the Google result for
  /product/dotnet-sdk-portable-updater shows the transparent favicon on a dark
  fill and the stale price "149.000 ₫" under a product now set free; (2) the
  product page opened from that result mixes Vietnamese chrome with an English
  description body. Verified live 2026-12-09: /api/products and the JSON-LD on
  all three free product pages already publish price 0 (updated 2026-12-08),
  so the snippet is Google's stale index — but productOffer() read the raw
  price column, so any future flip that sets only the free flag would publish
  the old shelf price again. All three products above store English text in
  their Vietnamese description column, which is the mixed page in (2).

invariants_checked:
  routing: "/ and /product/:slug only; a locale-prefixed URL always wins and
    is never rewritten; every redirect target is a registered 200 route
    (/en/product/:slug and the other locales exist since the per-locale
    product routes landed); trailing-slash 308s untouched"
  i18n: "URL prefix ownership preserved in public/i18n.js (unchanged); blog
    keeps its stored-choice behaviour in public/lang-detect.js (unchanged);
    crawlers and missing/* headers keep receiving the Vietnamese page, so the
    audit failure behind the old 'no browser-language redirect' rule cannot
    recur — bots are excluded by user-agent and the rule's incident cause (a
    404 /en/ target) no longer exists"
  merchant: "Offer keeps hasMerchantReturnPolicy/returnMethod and
    shippingDetails; free products stay out of /merchant-feed.tsv and publish
    0 in the page schema and /free-products-feed.tsv; paid prices untouched"
  catalogue: "data/products.json edited at the source of truth; live parity
    after push is sync-catalog's job (npm run ops:catalog dry-run locally),
    stated in the handover rather than claimed done"
  assets: "one source mark, one generator; MASK/header-ink/mint variants keep
    alpha because their slot paints its own background"

tests:
  existing: "npm test baseline on the untouched tree: 965 pass / 0 fail;
    lint, audit (36 groups), case, workflow all PASS"
  added:
    - "test/logo.test.js — corner pixels of icon-*.png/logo-1024.png are
      opaque; favicon.svg carries a background rect"
    - "test/price-flip.test.js — free:true with a non-zero price column
      publishes Offer price 0 and no old price anywhere on the page"
    - "test/origin-balancer.test.js — Worker negotiation: en/de/zh device ->
      prefixed product URL, unsupported (pt-BR) -> /en/, vi/missing/bot ->
      no redirect, prefixed URL untouched, query preserved"
    - "test/language-negotiation.test.js — origin helper matrix mirrors the
      Worker; vi pages of the three translated products render Vietnamese
      copy, en pages keep the English copy"
  changed: "none — no existing assertion is weakened"

risk:
  wrong_behavior: "a wrong-language redirect loop, a crawler sent to a
    localized page it cannot audit, or the edge serving a cached Vietnamese
    product page to an English device"
  detection: "npm test (origin-balancer + language-negotiation);
    live smoke after deploy: curl -H 'Accept-Language: en-US' -I the apex
    /product/<slug> and a Googlebot UA, expecting 302 vs 200; seo:check gate"

verified:
  - cmd: "baseline npm run lint/audit/case/workflow + npm test"
    result: "PASS — 965 tests, 148 files (pre-change tree)"
  - cmd: "npm run lint; npm run audit; npm run case; npm run workflow (changed tree)"
    result: "PASS — lint 315 files, audit 36 groups 0 issues, case 502 refs, workflow 13"
  - cmd: "npm test (changed tree)"
    result: "PASS — 973 tests, 149 files (+8 new: logo opaque, free-flag schema price, Worker negotiation x3, origin negotiation/coherence x3)"
  - cmd: "npm run build"
    result: "PASS — 89 required files packaged into publish-output/node"
  - cmd: "local server smoke (NODE_ENV=development src/server.js, manual redirects)"
    result: "EN device /product/dotnet-sdk-portable-updater?srsltid=abc -> 302 /en/product/...?srsltid=abc; PT device -> /en/...; DE paid product -> /de/product/pc-cleanup; Googlebot UA + en -> 200 Vietnamese page; no header -> 200 vi; /en/product page schema price 0, no 149.000 anywhere; favicon.svg serves the white rect. The Vietnamese body on this local server still reads English because the local .env points at live Supabase, which holds the pre-sync copy — rendering from the updated data/products.json is proven by test/language-negotiation.test.js."
  - cmd: "npm run ops:catalog (dry-run)"
    result: "BLOCKED locally — HTTP 401 from the GCP origin (local ADMIN_API_TOKEN does not match GCP's; WORKFLOW §7.7 rotation class, pre-existing). Live parity is therefore NOT claimed: sync-catalog on main (reads the token from Render) applies data/products.json after push, and the Worker negotiation needs its own wrangler deploy. Neither was run from here."
