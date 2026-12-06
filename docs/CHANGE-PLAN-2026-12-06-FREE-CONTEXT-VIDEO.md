# Change plan — 2026-12-06: free-page product context, button underlines, blog video player

rev: 1 — initial plan.
rev: 2 — scripts/audit-web.mjs added to scope: the new public/blog-video.js needs
  its embed host in the audit's existing thirdParty allowlist (the same
  mechanism GA4/Cloudflare hosts use; the sonvudev.com literal rule is
  untouched). Test assertions in test/free-price.test.js also updated to the
  slug-carrying hrefs (same class as blog/sponsor-scope/free-funnel).
rev: 3 — follow-up owner report: on /free?product=mousewheel-vba the closing
  "Xem hướng dẫn kèm theo" link still pointed to the Spark guide because
  freeGuideHref() ignored the selected product. It now resolves the guide by
  relatedProductSlug for the selected slug (legacy Spark guide otherwise);
  test/free-context.test.js asserts both directions. Verified: targeted
  28/28, lint/audit/build PASS, npm test 139 files all green.
rev: 4 — owner asked how future paid ⇄ free flips stay correct everywhere.
  All funnel links now build through one helper, freeProductHref(slug, lang)
  in src/pages.js (grid, product CTA, promo, /free list, feeds, blog buyHref
  and guide promo); scripts/audit-web.mjs gained the "link /free trần" check
  (36 groups) failing bare /free href literals in the renderers;
  test/price-flip.test.js renders one fixture product in BOTH states across
  grid/page/list/hero/guide/feeds/blog; WORKFLOW.md §7.5 gained the
  catalogue-only flip runbook (copy pass, sync-catalog apply, live feed
  verification, 24h HTML-cache honesty). Verified: targeted 62/62,
  lint/audit(36)/case/workflow/build PASS, npm test 140 files all green.

```yaml
task: "Make every free-download CTA land on /free in the context of the product clicked, remove underlines from button-style links everywhere, and turn the MouseWheel blog video into a click-to-play YouTube-style player (watch in blog or on YouTube)"

scope:
  - file: public/styles.css
    region: "blog-video block (generalized from .blog-content) + one universal a.button/a.text-link no-underline rule placed after the .blog-content/.legal/.order-help underline rules; player iframe + YouTube label chip styles"
  - file: src/pages.js
    region: "renderFreePromo slug param; renderFreeProductsList selected-first + data-free-product; new renderFreeHero (selected product copy, legacy Spark copy otherwise); PAGE_TOKENS + pageTokenValues freeHeroHtml/freeProductSlug; renderIndexGrid + product-page CTA carry ?product=<slug>"
  - file: src/app.js
    region: "renderPage(file, lang, freeProductSlug) with the slug in the page-cache key; sendPage reads ?product= for free.html; CSP frame-src youtube-nocookie/youtube for the click-to-play facade only"
  - file: src/blog.js
    region: "buyHref free branch -> locale /free?product=<slug>; freeToolPromo href carries the guide's product slug; blog post template loads defer /blog-video.js"
  - file: public/free.html
    region: "hard-coded Spark h1/lead/benefits replaced by the server-filled {{freeHeroHtml}} token"
  - file: public/checkout.js
    region: "openPurchaseForm free redirect -> localized /free?product=<slug>"
  - file: public/blog-video.js
    region: "new: click on .blog-video-facade swaps in the youtube-nocookie embed iframe (no-JS keeps the plain YouTube link)"
  - file: scripts/minify-js.mjs
    region: "TARGETS += blog-video.js"
  - file: src/blog-posts/con-lan-chuot-vba.json
    region: "all 7 locales: figure gets data-video-id/start, facade class + aria-label, YouTube label chip, caption gains a Watch-on-YouTube link"
  - file: test/free-context.test.js
    region: "new: hero selection/fallback, selected-first list, product-page CTA slug, underline rule presence"
  - file: test/blog.test.js, test/sponsor-scope.test.js
    region: "href assertions updated to the slug-carrying URLs (behavior intentionally more specific); video test extended for facade/data attrs/script, initial HTML still iframe-free"
  - file: WORKFLOW.md
    region: "§7.5 bullets: free promo slug, /free hero + cache key, CSP frame-src facade note, button-underline placement rule"

why: |
  1. Clicking MouseWheel for VBA landed on the generic /free page whose hero is
     hard-coded Spark/USB copy and whose form defaults to Spark, because every
     free CTA linked to plain /free with no product context (owner report,
     2026-12-06: "nhấn vào sản phẩm mouse wheel mà nó ra trang dùng chung
     /free và hiện lên của sản phẩm spark").
  2. Button-style links (arrows) inside .blog-content were underlined by the
     prose-link rule `.blog-content a` (owner report: bỏ gạch chân ở mũi tên,
     tất cả mọi nơi).
  3. The MouseWheel guide video was a plain thumbnail link; the owner wants a
     YouTube-style frame on the blog page only — playable in the blog or open
     on YouTube ("làm khung hiện video như youtube luôn").

invariants_checked:
  routing: "/free stays 200 for vi + every locale prefix; ?product= unknown slug falls back to the legacy magnet hero; page-cache key gains the slug so query variants cannot poison each other or the generic page"
  i18n: "hero copy is server-rendered in the page locale via localize()/locale JSON (no data-i18n on the hero, so i18n.js cannot overwrite the selected product with Spark dict copy); URL prefix ownership untouched"
  purchase-links: "free CTAs still never open checkout; paid /?buy= flow untouched (docs/PURCHASE-LINK-RULES.md)"
  security/csp: "no third-party script; initial HTML still contains no iframe (existing blog.test assertion) — the youtube-nocookie iframe exists only after an explicit click; frame-src opened for youtube-nocookie/youtube only; facade id validated by regex in blog-video.js"
  styles: "source is public/styles.css only, minified by the build; universal no-underline rule placed after all context underline rules so it wins the specificity tie"
  catalog: "n/a (no catalog change — no price/copy/data edits)"

tests:
  existing: "baseline on the untouched tree (only the earlier styles.css edits present): lint PASS 298 files, audit PASS 35 groups, case PASS, workflow PASS, npm test 911/911"
  added:
    - "test/free-context.test.js — selected hero, legacy fallback, selected-first list, CTA slug, underline rule"
    - "test/blog.test.js video assertions extended — data-video-id, facade class, caption YouTube link, blog-video.js script tag, still no <iframe in served HTML"
  changed: "test/blog.test.js:313,317 and test/sponsor-scope.test.js:57 assert href=\"/free\" — updated to the slug-carrying hrefs after demonstrating they fail against the production change (the intent of those assertions — free page, not checkout — is preserved and strengthened)"

risk:
  wrong_behavior: "unknown/garbage ?product= breaks /free, generic /free starts serving a product hero, the click-to-play iframe is blocked by CSP, or button links lose prose underlines"
  detection: "npm test (free-context + blog + sponsor + i18n suites), npm run audit (orphan i18n keys free.h1/free.lead/free.benefit1/2 — still referenced by renderFreeHero legacy branch and blog.js freeToolPromo), live smoke: product page CTA, /free?product=mousewheel-vba, /free, blog video click in headless Chrome"
```

## Baseline (before this change, tree = HEAD 0b3abc7 + pending styles.css edits)

- `npm run lint` PASS (298 files), `npm run audit` PASS (35 groups),
  `npm run case` PASS, `npm run workflow` PASS, `npm test` 911/911 PASS.

## Verified (after this change)

- Targeted suites first demonstrated the 3 old-href assertions failing against
  the production change (blog:313, free-funnel:82, sponsor-scope:57), then were
  updated to the slug-carrying hrefs; free-product-promo (2) and free-price (4)
  assertions likewise. Targeted batch: 120/120 PASS.
- `npm run lint` PASS (300 JS files), `npm run audit` PASS (35 groups, 0 issues
  — after adding the youtube-nocookie embed host to the thirdParty allowlist),
  `npm run case` PASS, `npm run workflow` PASS.
- `npm run build` PASS — 250 deploy files; blog-video.js minified into the
  artifact; `public/blog.min.css` regenerated and confirmed to carry
  `a.button,a.text-link`, `.blog-video-label`, `.blog-video iframe`.
- `npm test` PASS — 139 test files, 916 tests, all green.
- Catalog parity: n/a (no catalog change).
