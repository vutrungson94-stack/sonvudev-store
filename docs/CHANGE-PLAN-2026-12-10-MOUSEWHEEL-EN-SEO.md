# Change plan — MouseWheel English SEO for "mouse scroll wheel" (2026-12-10)

Baseline at `784cd14f`: lint/audit/case PASS; merchant-policy/seo/finder/
guide-links/ai-summary 57/57 PASS. Diagnosis: the page is indexable (200,
63 sitemap refs, OG cover, AI summary all present) but the exact query
phrase users type — "mouse scroll wheel" — appeared nowhere verbatim: the
EN title said "Enable Mouse Scroll", body copy used hyphenated
"mouse-wheel scrolling", and the guide sapo said "the mouse wheel does not
scroll". For a young domain against Microsoft/Stack Overflow incumbents,
that phrasing gap is the fixable part; raw rank position is not claimed.

```yaml
task: "Put the exact query phrase 'mouse scroll wheel' into the MouseWheel EN title, meta, short/page descriptions, AI summary, guide title/sapo/FAQ and the homepage finder anchor — truthfully, with no other claims changed"

scope:
  - file: data/products.json
    region: "mousewheel-vba EN only: seoTitleEn, seoDescriptionEn, shortDescriptionEn, first sentence of descriptionEn, featuresEn[0]"
  - file: src/blog-posts/con-lan-chuot-vba.json
    region: "titleEn, descriptionEn, first-sentence sapo wording, new FAQ entry (vi+en) 'why the mouse scroll wheel does not work in VBA forms', modified bump"
  - file: src/ai-summaries.json
    region: "mousewheel-vba en summary opening phrase"
  - file: src/pages.js + public/i18n.js + public/locales/en.json
    region: "finder vba job title (en) -> 'Mouse scroll wheel not scrolling in VBA' (homepage anchor text)"
  - file: test/finder.test.js
    region: "en finder assertion for the new job title"

why: |
  Owner searched Google for "mouse scroll wheel" and the product did not
  surface. The Vietnamese copy already matches the Vietnamese query
  ("con lăn chuột không cuộn được trong VBA" is the finder card and FAQ);
  the English copy never used the word order users actually type. Making
  the phrase present in title/meta/first-paragraph/FAQ heading is the
  standard, honest fix — no keyword stuffing, no invented claims, every
  sentence still describes the verified module behavior.

invariants_checked:
  copy: "no prices/discounts/scarcity added (PROMO_IN_TEXT clean); vi copy untouched except the added FAQ, which states only documented behavior"
  parity: "catalogue sync applies the EN fields to Supabase; IndexNow ping after deploy; verify live /en/ title + meta"

tests:
  existing: "merchant-policy, seo, finder, guide-links, ai-summary green at baseline"
  added: "finder en job-title assertion"
  changed: "none (copy + one assertion)"

risk:
  wrong_behavior: "none functional — copy-only change"
  detection: "targeted suites + live title/meta check after deploy; ranking itself is Google's to decide over the following days"
```

Post-deploy: ping IndexNow (all product URLs), and the owner can request
indexing for `/en/product/mousewheel-vba` in Search Console URL Inspection
(the one lever code cannot pull).
