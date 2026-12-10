# Change plan — SolidWorks EN SEO for "save as file solidworks" (2026-12-10)

Same pattern as the MouseWheel fix in
`docs/CHANGE-PLAN-2026-12-10-MOUSEWHEEL-EN-SEO.md`, ships in the same deploy.
Baseline: targeted suites green on the tree that already carries the
MouseWheel + hreflang changes (997 tests).

```yaml
task: "Put the exact query phrase 'save as file' + SolidWorks into the Save As Files Auto EN title/meta/openings and its guide, without moving the format list ahead of the macro-software framing that fixed the GMC digital-books flag"

scope:
  - file: data/products.json
    region: "solidworks-save-as-files EN only: seoTitleEn (formats in trailing parentheses), seoDescriptionEn (query-led), shortDescriptionEn (macro-led, phrase in first clause), first sentence of descriptionEn"
  - file: src/blog-posts/chuyen-hang-loat-step-pdf-solidworks.json
    region: "titleEn, descriptionEn, sapo opening, modified bump"
  - file: src/ai-summaries.json
    region: "solidworks-save-as-files en opening phrase"
  - file: src/pages.js + public/i18n.js + public/locales/en.json
    region: "finder cad job title (en) -> 'Save as file in bulk in SolidWorks'"
  - file: test/finder.test.js
    region: "en assertion for the cad job title"

why: |
  Owner searched Google for "save as file solidworks" and the product did
  not surface. The EN title/metas used "Batch-export macro" and
  "batch-converts" — accurate, but not the word order users type. The GMC
  digital-books fix (5299 category + macro-led feed description) stays
  intact: the feed still opens with the macro, and the format list sits
  after the software framing everywhere it appears.

invariants_checked:
  gmc: "feed title (name+version) and macro-led feed description unchanged in structure; google_product_category 5299 untouched"
  copy: "no new claims, prices or promo patterns; every rewritten sentence describes the same verified macro behavior"

tests:
  existing: "merchant-policy, seo, finder, guide-links, ai-summary, blog"
  added: "finder en cad-title assertion"
  changed: "none"

risk:
  wrong_behavior: "none functional — copy only"
  detection: "live EN title/meta check after deploy; GMC item status is Google's to re-evaluate on its next fetch"
```
