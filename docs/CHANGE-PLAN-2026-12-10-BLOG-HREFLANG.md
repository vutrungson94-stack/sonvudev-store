# Change plan — blog hreflang/sitemap completeness (GSC alternate-canonical) (2026-12-10)

Baseline at `784cd14f`: lint/audit/case PASS; targeted suites green. Live
diagnosis of the GSC notices (`/de/blog/tang-toc-han-ram` impressions −100%;
“alternate page with proper canonical” ×5; “page with redirect” ×14):
the German page itself is healthy (200, German title/H1, self-canonical),
but blog hreflang declared only vi/en/x-default and the sitemap listed only
vi/en blog URLs — the de/es/fr/ja/zh copies (all five, exactly the GSC
count) were isolated from their own cluster, so Google consolidated them.
The redirect category is the site's intentional www/trailing-slash
redirects being crawled as URLs; no code change follows from it.

```yaml
task: "Declare the full hreflang cluster and sitemap entries for every blog locale that has a real translation, fix the machine-translated section labels, and bring the German RAM guide to parity with the Dec 9 vi/en rewrite"

scope:
  - file: src/blog.js
    region: "blogLocaleCodesForPost (locales with a real title); post page hreflang = that cluster + x-default; blog index hreflang = full BLOG_LOCALES cluster"
  - file: src/app.js
    region: "sitemap blog loop emits one <url> per translated locale with the full cluster as alternates (vi priority .6, others .5)"
  - file: src/blog-posts/*.json (guide-section posts)
    region: "sectionDe/Es/Fr/Ja/ZhCN verb-form mistranslations (Anweisen/Instruir/Instruire/指示する/指示) -> Anleitungen/Guías/Guides/ガイド/指南"
  - file: src/blog-posts/tang-toc-han-ram.json
    region: "contentDe gains the Dec 9 comparison table, edition-pricing table and FAQ in German (structure parity, same verified claims); modified bump"
  - file: test/blog.test.js
    region: "sitemap lists the de blog URL with de alternate; /de/ post page declares the full cluster and the corrected section label"

why: |
  GSC reported the /de/ RAM guide at −100% impressions and five pages as
  alternate-with-proper-canonical. Root cause is structural, not content:
  a locale URL that no sibling page links to via hreflang and that the
  sitemap never submits is exactly what Google consolidates into the vi
  canonical. Products already do this correctly (per-locale sitemap URLs
  gated on real locale copy, full hreflang) — blog now follows the same
  rule, gated on a real title per locale so fallback-content locales are
  never offered as translations.

invariants_checked:
  hreflang: "cluster is reciprocal by construction (same helper on every page); x-default stays vi; locales without a real title stay out of the cluster and the sitemap, so no fallback page is misdeclared a translation"
  canonical: "self-canonical per locale unchanged"
  redirects: "www->apex and trailing-slash 308s are intentional; the GSC redirect category is expected residue, not a defect to chase"

tests:
  existing: "blog, ai-discovery, static-localized, seo sitemap suites green at baseline"
  added: "blog.test assertions for de sitemap entry + full cluster on the de page"
  changed: "none to existing assertions"

risk:
  wrong_behavior: "Google keeps the vi canonical for a locale despite the completed cluster (re-consolidation lag)"
  detection: "live hreflang/sitemap inspection after deploy; GSC URL Inspection on the de URL is the owner's confirmation step"
```

Ships together with the MouseWheel EN copy change
(docs/CHANGE-PLAN-2026-12-10-MOUSEWHEEL-EN-SEO.md) as one indexed deploy,
then an IndexNow ping for both refreshed URLs.
