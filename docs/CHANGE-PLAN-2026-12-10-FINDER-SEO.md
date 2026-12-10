# Change plan — product finder on the homepage + guide suggestions in search (2026-12-10)

Baseline at `8cf03b04`: lint/audit/case/workflow PASS; product-search +
storefront-i18n 45/45 PASS. SEO audit of all 10 catalogue rows: seoTitle/
Description vi+en present everywhere, OG cover everywhere, square cover for
paid items, AI summary vi/en everywhere — no per-product field gaps to fix;
the remaining SEO lever is internal linking with task-language anchors.

```yaml
task: "Add a catalogue-driven 'find by job' finder section to the homepage and guide suggestions to the catalogue search dropdown, both deterministic and zero-cost (no LLM, no new endpoint, no third-party script)"

scope:
  - file: src/pages.js
    region: "FINDER_VI/FINDER_EN copy + FINDER_JOBS (7 jobs -> existing slugs, pc-cleanup-free for the cleanup job) + renderFinderSection (paid -> product page discovery link, free -> /free?product=, guide via guidePostFor) + renderGuideIndexJson (compact slug/localized titles/vi+en descriptions) + guideTitleFor extracted from renderProductGuideLink"
  - file: src/app.js
    region: "homepage render fills <!--finder--> markers and the #guide-index JSON script (index page only)"
  - file: public/index.html
    region: "finder section shell between stats and products + empty #guide-index script tag"
  - file: public/search.js
    region: "guideSuggestionsFor (diacritic-folded match over the embedded index, localized title) appended as a second suggestion group linking /<lang>/blog/<slug>; still zero requests — the index rides in the HTML"
  - file: public/styles.css
    region: ".finder-section/.finder-grid/.finder-card rules only"
  - file: public/i18n.js + public/locales/{vi,en,de,es,fr,ja,zh-CN}.json
    region: "finder.* keys (eyebrow/title/subtitle + 7 job title/desc pairs) and products.guideSuggestions in all 8 locales"
  - file: test/finder.test.js
    region: "new: finder links (free funnel vs paid discovery, guide resolution, locale prefixes), empty-catalogue empty output, guide-index shape"
  - file: test/product-search.test.js
    region: "guide-index fixture in boot(); new assertion that a folded error phrase surfaces the guide link"
  - file: test/ai-discovery.test.js
    region: "inline-script scan also exempts application/json data blocks (the embedded guide index is never executed and CSP script-src does not govern data blocks; executable inline scripts still fail). The index itself is locale-scoped so /en/ never ships Vietnamese guide titles"
  - file: test/admin-seo-button.test.js
    region: "one fixture string gains diacritics: the audit learns accented phrases from the vi dictionary, and the new finder copy taught it 'thêm thư mục', which flagged the old unaccented sample (intent unchanged — assertions never read that string)"

why: |
  Owner approved the zero-cost alternative to an AI chat widget: visitors
  who think in tasks ("Excel chặn macro", "USB giả dung lượng") should land
  on the right tool + its guide from the homepage, and the existing search
  box should surface guides for raw error phrases, not only product names.
  Both are server-rendered from data the shop already has, so they are
  crawlable internal links (the SEO lever) at zero marginal cost and with
  no hallucination surface — every price/claim still comes from the
  catalogue row itself. An LLM chat stays rejected for now (see
  docs/REVIEW-REFUND-OPS-2026-12-09.md): the site copy promises a human
  answers, and a widget would break the no-third-party-script rule.

invariants_checked:
  purchase-links: "paid finder links are discovery (/product/<slug>), never /?buy=; free finder links go through freeProductHref with the slug — the audit's bare-/free rule holds"
  i18n: "finder copy resolves vi -> locale json -> en fallback like other server-rendered blocks; guide titles use each post's own localized fields"
  no-new-requests: "search still filters in memory; guide index is embedded JSON, fetched never (product-search.test.js request-count assertion still passes)"
  seo: "no title/description/price text changes to existing products; finder anchors are task phrases linking existing indexed pages"

tests:
  existing: "product-search, storefront-i18n, guide-links, free-context — green at baseline"
  added: "test/finder.test.js; guide-suggestion case in product-search.test.js"
  changed: "product-search boot() gains a guide-index fixture node (additive)"

risk:
  wrong_behavior: "finder section renders empty or with bare /free links on localized routes"
  detection: "finder tests for vi/en hrefs + empty catalogue; live homepage check after deploy (links resolve, /en/ prefixes correct)"
```

verified:
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 996 tests, 153 files; lint/audit/case/workflow PASS; build PASS"
  - cmd: "SEO audit of all 10 catalogue rows (fields, covers, AI summaries)"
    result: "PASS with no gaps — seoTitle/Description vi+en present everywhere, OG cover everywhere, square covers for paid items (free items skip by design), AI summaries vi/en everywhere; the finder adds the missing internal links instead"
