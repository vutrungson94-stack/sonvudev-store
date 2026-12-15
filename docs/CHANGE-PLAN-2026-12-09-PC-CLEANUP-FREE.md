# Change plan — PC Cleanup splits into Free and Pro editions (2026-12-09)

> Cập nhật 2026-12-15: số liệu trong phần `verified` bên dưới là **ảnh chụp thời
> điểm 09/12**, giữ nguyên làm lịch sử. Bản hiện hành sau khi sửa lỗi `Run selected`
> được phát hành lại với `fileKey` `products/pc-cleanup/1.1.0/1797332700812-…`
> (131.034.598 byte) và `products/pc-cleanup-free/1.1.0/1797332714251-…`
> (44.106.932 byte) — xem `CHANGE-PLAN-2026-12-15-PC-CLEANUP-RELEASE.md`.

Baseline (untouched tree at `adaaf06e`): lint/audit/case/workflow PASS,
`npm test` PASS (984 tests, 151 files). Builds done outside this repo in
`PC-Cleanup/` with SDK 10.0.405 (`-p:Edition=Free` defines `FREE_EDITION`:
npm/NuGet/OS-update/component-store rows locked with measured sizes, all
other tasks open; Pro build unchanged in behavior).

```yaml
task: "Split PC Cleanup into a free Windows edition and the paid Pro edition, publish both zips, and list the free one in the catalogue-driven /free funnel"

scope:
  - file: data/products.json
    region: "new pc-cleanup-free row (price 0, free true, win-x64 self-contained); pc-cleanup row renamed Pro in copy only (slug/id/price unchanged), component-store feature added, SHA-256 of the 1.1.0 zips recorded"
  - file: src/blog-posts/lam-sach-pc.json
    region: "add relatedProductSlugs [pc-cleanup-free]; relatedProductSlug stays pc-cleanup"
  - file: src/ai-summaries.json
    region: "pc-cleanup-free vi/en (+other locales) summary entry; test/ai-summary requires one per product"
  - file: src/pages.js
    region: "guidePostFor also matches relatedProductSlugs, so the free edition and /free?product=pc-cleanup-free link the pillar guide instead of the Spark fallback"
  - file: src/nurture.mjs
    region: "RELATED_PAID_SLUG pc-cleanup-free -> pc-cleanup; guide lookup sibling-aware"
  - file: test/guide-links.test.js
    region: "free-edition product page + freeGuideHref resolve lam-sach-pc"
  - file: public/og/pc-cleanup-free.png
    region: "generated cover (scripts/make-product-images.mjs)"

why: |
  Owner decision 2026-12-09: stop adding 100%-free products; run PC Cleanup
  freemium instead. The app now ships two compilations (Free locks the four
  deep-clean rows and shows their occupied size; Pro keeps every task).
  Free needs its own catalogue row: /api/free-download only serves
  isFreeProduct rows and /free is catalogue-driven, so no code list changes.

invariants_checked:
  routing: "Pro slug/id/price unchanged, /?buy=<id> flow untouched; free CTA goes through freeProductHref only"
  gmc: "free row stays out of /merchant-feed.tsv (price > 0 gate); Pro feed price is still the 99000 VND shelf price; no amounts/discount wording in new copy (PROMO_IN_TEXT)"
  guide: "earliest-published rule unchanged for pc-cleanup (pillar 2026-11-03 beats the 2026-12-09 satellite); pc-cleanup-free resolves the same pillar via relatedProductSlugs"
  parity: "repo -> ops:catalog:apply -> publish-product (R2 + repo fileKey/fileSize/version in one run) -> catalog:parity + live render checks"

tests:
  existing: "data-driven-free, price-flip, free-context, guide-links, merchant-policy, font-coverage (all green at baseline)"
  added: "guide-links cases for pc-cleanup-free page + freeGuideHref sibling resolution"
  changed: "none"

risk:
  wrong_behavior: "free zip contains Pro tasks, or /free?product=pc-cleanup-free falls back to the Spark guide/hero"
  detection: "bundle string check (Free contains PRO-lock strings, Pro does not), guide-links tests, live /free variant + product page checks after deploy"
```

Publish order: sync catalogue (creates the free row) → publish Pro zip
`--slug pc-cleanup --version 1.1.0 --prune` → publish Free zip
`--slug pc-cleanup-free --version 1.1.0` → generate og cover → gates →
push → live verify `/api/products`, `/free?product=pc-cleanup-free`,
`/product/pc-cleanup`, `/merchant-feed.tsv` (Pro still present, Free absent).

verified:
  - cmd: "npm test (baseline adaaf06e)"
    result: "PASS — 984 tests, 151 files"
  - cmd: "dotnet publish Free/Pro win-x64 + Pro linux-x64/osx-x64 (SDK 10.0.405)"
    result: "PASS — bundle string check: Free contains the PRO-lock strings, Pro does not; zips 45,307,971 B (Free) and 134,698,270 B (Pro)"
  - cmd: "npm test + npm run build (changed tree)"
    result: "PASS — 985 tests, 151 files; build PASS"
  - cmd: "ops:catalog:apply (token refreshed from Render into local .env, value never printed)"
    result: "PASS — pc-cleanup-free created live (de28bc14-50b4-4213-b128-1684787fd706), Pro copy patched"
  - cmd: "publish-product Pro --prune / Free"
    result: "PASS — R2 products/pc-cleanup/1.1.0/1796816866665-PC-Cleanup-Pro-1.1.0-all-platforms.zip (old 1.0.0 object pruned); products/pc-cleanup-free/1.1.0/1796816880960-PC-Cleanup-Free-1.1.0-win-x64.zip; repo fileKey/fileSize/version patched by the script"
