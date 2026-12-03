# Change plan — 2026-12-03 — SEO truncation, blog meta, homepage guide link

rev: 1 — initial plan. Baseline on the untouched tree (`b411af5b`): `npm test`
851/851 (130 files), `npm run lint` 280 files, `npm run audit` 35 groups / 0
issues, `npm run case` 454 refs, `npm run workflow` 9 workflows.

```yaml
task: "Stop cutting SEO titles and descriptions mid-word, keep metadata inside the documented limits, and give the homepage a server-rendered link to the USB guide"

scope:
  - file: src/format.js
    region: "new truncateAtWord(text, max) shared by pages.js, blog.js and the admin API"
  - file: src/pages.js
    region: "remove the local truncateAtWord; productSummary reuses the shared one; cap the rendered product title at 70; keep meta descriptions at 155"
  - file: src/blog.js
    region: "cap the blog <title> at 70 and the meta description at 155; extract the card renderer and add renderHomeBlogCards()"
  - file: src/app.js
    region: "admin create/patch SEO fields use word-safe truncation; homepage fills #blog-cards from shipped posts"
  - file: data/products.json
    region: "Spark Capacity Tester seoTitle 83 -> 67 chars, seoDescription 166 -> 147, seoDescriptionEn 160 -> 152"
  - file: public/index.html
    region: "no markup change; #blog-cards already exists and is now server-filled"
  - file: test/seo.test.js
    region: "title/description limits, no mid-word cut, homepage guide link"
  - file: test/admin-seo.test.js
    region: "word-safe save for a spaced overlong title/description"
  - file: test/blog.test.js
    region: "blog meta limits and homepage card fallback"
  - file: docs/CHANGE-PLAN-2026-12-03-SEO-TRUNCATION.md
    region: "this plan"

why: |
  `truncateAtWord()` found the last space in the whole string instead of the
  first `max` characters, so it could return more than `max`: the live Spark
  description is 162 characters with a 155 limit. The product <title> used the
  owner's SEO title raw; when that title had been saved through the admin cap
  (`text(value, 70)`), the cap sliced mid-word, and the live title ends
  `...ổ đ`. Blog descriptions are rendered raw at 222-251 characters.

  The homepage blog grid is client-rendered, so a crawler and a reader without
  JavaScript see no guide links on `/`. The USB guide is the page that targets
  the generic query; linking it from the homepage is the internal link the
  guide is missing.

invariants_checked:
  metadata_limits: "title <= 70 and description <= 155 including the ellipsis; a single unbroken word is still cut hard"
  gmc: "no price, discount or urgency enters the title; cleanSeoText still rejects promotional copy"
  purchase_links: "the homepage guide link is discovery only (product page/blog), never /?buy="
  i18n: "cards use the post's own locale fields through the existing blogField(); no new dictionary key"
  no_third_party: "no script, pixel, iframe or external asset is added"
  content_location: "blog posts still load from src/blog-posts/, never data/"
  repo_live_parity: "data/products.json changes are not live until the owner runs npm run ops:catalog:apply with production credentials; noted in the handoff"

tests:
  existing: "test/seo.test.js, test/admin-seo.test.js, test/blog.test.js, test/guide-links.test.js, test/free-funnel.test.js, test/blog-and-ai-i18n.test.js"
  added:
    - "seo.test.js: product title/description limits and word boundary"
    - "seo.test.js: homepage and /en/ homepage contain a crawlable USB guide link"
    - "admin-seo.test.js: spaced overlong SEO title/description do not split a word"
    - "blog.test.js: blog title <= 70, description <= 155"
  changed: "none"

risk:
  wrong_behavior: "a legitimate long title loses its final word, or the server-rendered cards duplicate the client cards"
  detection: "length assertions, word-boundary assertion, and the existing homepage blog test; the client replaces #blog-cards.innerHTML, so a duplicate cannot survive hydration"
  rollback: "git revert the batch commit; the data change is one JSON object"

verified:
  - cmd: npm run lint; npm run audit; npm run case; npm run workflow
    result: "PASS — lint 280 files, audit 35 groups / 0 issues, case 454 refs, workflow 9 files"
  - cmd: npm test
    result: "PASS — 856/856 (130 files), up from the 851 baseline; the 5 new assertions cover product/blog limits, word-safe admin saves and the homepage guide link"
  - cmd: npm run build
    result: "PASS — 89 required files, 280 JS files, 238 deploy files packaged into publish-output/node"
  - note: |
      Two source-shape tests were widened, not weakened: shared-libs.test.js now
      requires the same four formatters but allows the fifth shared helper
      (truncateAtWord) in the same import; landmarks.test.js now renders the
      blog index and asserts its cards are h2, instead of matching the literal
      markup that moved into the shared card helper. Both old assertions fail on
      the correct implementation and pass after the change.
  - note: |
      Live parity is not automatic. data/products.json is the source of truth,
      but production reads Supabase. The owner must run
      `npm run ops:catalog` then `npm run ops:catalog:apply` with production
      credentials, then verify the Spark title/description on
      https://sonvudev.com/product/spark-capacity-tester-pro and in
      /api/products. Without that sync the live page keeps the older
      70-character mid-word title, because the lost word cannot be recovered by
      the renderer.
```
