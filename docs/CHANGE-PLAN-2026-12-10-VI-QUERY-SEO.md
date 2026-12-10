# Change plan — Vietnamese query phrases for PC Cleanup / MouseWheel / RAMCleaner (2026-12-10)

Ships in the same deploy as `docs/CHANGE-PLAN-2026-12-10-MOUSEWHEEL-EN-SEO.md`,
`docs/CHANGE-PLAN-2026-12-10-SOLIDWORKS-EN-SEO.md` and
`docs/CHANGE-PLAN-2026-12-10-BLOG-HREFLANG.md`. Baseline: targeted suites
green on the tree carrying those changes (997 tests).

```yaml
task: "Put the exact Vietnamese query phrases users type — 'dọn dẹp máy tính', 'con lăn chuột', 'dọn ram máy tính' — into the seoTitle/meta openings and finder job titles of the matching products and pillar guides"

scope:
  - file: data/products.json
    region: "pc-cleanup (seoTitle/Description vi), pc-cleanup-free (seoTitle/Description vi), mousewheel-vba (seoTitle/Description vi), ramcleaner-personal (seoTitle/Description vi) — exact-phrase openings, no other fields"
  - file: src/blog-posts/lam-sach-pc.json
    region: "titleVi/descriptionVi/sapo opening: 'dọn rác máy tính' -> 'dọn dẹp máy tính'; modified bump"
  - file: src/blog-posts/tang-toc-han-ram.json
    region: "titleVi/descriptionVi/sapo opening lead with 'dọn RAM máy tính'; modified bump"
  - file: src/pages.js + public/i18n.js + public/locales/vi.json
    region: "finder vi job titles: cleanup -> 'Dọn dẹp máy tính chậm, đầy rác', ram -> 'Dọn RAM máy tính khi RAM đầy'"
  - file: test/finder.test.js
    region: "vi assertion for the cleanup job title phrase"

why: |
  Owner searched Google for "dọn dẹp máy tính", "con lăn chuột" and
  "dọn ram máy tính" and the matching products did not surface. Audit:
  PC Cleanup copy said "dọn rác máy tính" everywhere (never the exact
  phrase), MouseWheel's VI title said "Cuộn chuột" without "con lăn
  chuột", and the RAM pillar/product said "giải phóng RAM"/"dọn RAM"
  without the contiguous "dọn RAM máy tính". These are head terms with
  heavy incumbents, so this is necessary-but-not-sufficient matching —
  the honest claim is that the pages now answer the query in its own
  words, with ranking left to Google and the IndexNow/GSC nudges.

invariants_checked:
  copy: "no new claims; 'dọn dẹp máy tính'/'dọn RAM máy tính' describe the same verified tasks; no promo-pattern wording"
  parity: "catalogue sync applies the vi fields; live titles verified after deploy"

tests:
  existing: "merchant-policy, seo, finder, guide-links, ai-summary, blog, font-coverage"
  added: "finder vi job-title assertion"
  changed: "none"

risk:
  wrong_behavior: "none functional — copy only"
  detection: "live title/meta inspection per URL after deploy"
```
