# Change plan — GMC "digital books" misclassification of the SolidWorks macro (2026-12-09)

Baseline at `7dd22918`: CI `checks` run 48295674924 success (includes the full
suite); lint/audit/case/workflow PASS re-run on the untouched tree.

```yaml
task: "Declare the Google software taxonomy (313 / CAD 5299) in the merchant feed and schema, and lead the SolidWorks copy with the macro software instead of the export formats, so GMC stops reading the item as a digital book"

scope:
  - file: src/pages.js
    region: "GOOGLE_PRODUCT_CATEGORY_BY_SLUG + googleProductCategory/merchantCategoryPath helpers by SERVED_COUNTRIES; merchantProductSchema and /feed.json category use the helper; renderMerchantFeed gains a google_product_category column after product_type and emits the software path as product_type"
  - file: data/products.json
    region: "solidworks-save-as-files only: shortDescription/shortDescriptionEn software-first, seoTitle/seoTitleEn macro-first, first sentence of description/descriptionEn names the .swp macro application on Windows"
  - file: src/ai-summaries.json
    region: "solidworks-save-as-files vi/en first phrase aligned the same way"
  - file: test/merchant-feed.test.js
    region: "new test: google_product_category present, 5299 + CAD path + macro-led description for solidworks-save-as-files, 313/path software for every other paid row"
  - file: test/ai-discovery.test.js
    region: "feed column count 13 -> 14 and shipping column index shift caused by the new column (assertion updated to the new intended shape, plus a 313 check)"

why: |
  GMC disapproved Save As Files Auto v1.0.0 with "Sách kỹ thuật số không được
  hỗ trợ" (digital books). Verified live in /merchant-feed.tsv: the row had
  product_type "Công cụ", NO google_product_category column anywhere in the
  feed, and a description opening "Batch-convert SolidWorks files to STEP,
  PDF and DWG". PDF-led copy plus a generic Vietnamese taxonomy read as an
  ebook to the classifier. The schema already said Software > Computer
  Software generically, but nothing in the feed declared the taxonomy.

invariants_checked:
  gmc: "feed price/only-currency/shipping/returns unchanged; new column inserted after product_type so existing column positions (price idx 5) hold; free products stay out of the GMC feed"
  copy: "no amounts, percentages or sale wording introduced (PROMO_IN_TEXT); product name/platform/version unchanged, so existing covers stay correct and no image regeneration is needed"
  parity: "catalogue sync applies the copy to Supabase; verify live /merchant-feed.tsv row and product-page JSON-LD category field for field"

tests:
  existing: "merchant-feed, merchant-policy, ai-discovery, price-flip, ai-summary, seo — green at baseline"
  added: "merchant-feed google_product_category test on the real catalogue"
  changed: "none"

risk:
  wrong_behavior: "GMC keeps the classification until its next fetch + review; the feed change alone cannot force re-review"
  detection: "live feed row after deploy; owner clicks Fetch now / Request review in GMC (1-3 days) — that UI step stays with the owner"
```

After deploy: owner steps in Merchant Center — open the item, confirm the
category shows Software > Computer Software > CAD & CAM Software after the
next fetch, then Request review on the "digital books" restriction.
