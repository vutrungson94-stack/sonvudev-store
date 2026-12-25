task: "Fix catalog-size-review in scripts/growth-operator.mjs so shared installer files are counted once (by fileKey, or fileName+fileSize+version on the live API that strips fileKey) instead of once per SKU, while distinct files over 500 MB unique still fire the P2"

tier: T1 — one module (scripts/growth-operator.mjs) + its targeted test; no routing/security/payment/i18n/catalog-data/schema/env/deploy surface. No price, file, slug or R2 object is touched.

scope:
  - file: scripts/growth-operator.mjs
    region: "signals doc comment (products shape) + catalog total block in evaluateGrowthPlan (dedupe by file identity; evidence gains uniqueFiles=)"
  - file: test/growth-operator.test.js
    region: "add shared-fileKey no-fire, distinct-files fire, and live-shape fileName dedupe cases (both directions)"
  - file: docs/CHANGE-PLAN-2026-12-25-CATALOG-SIZE-DEDUP.md
    region: "whole file (new, this plan)"

why: |
  Issue #16 (updatedAt 2026-12-25T01:05:38Z, P0=0, P2=4) highest-priority
  non-approval item is catalog-size-review with evidence
  totalMB=1028.2 products=28. Recomputed from data/products.json on
  2026-12-25: 17 GTest SKUs (trial + personal/company/full/business-core in
  1m/3m/6m/12m) all point at ONE fileKey
  (products/gtest-trial/1.0.0/1798002247374-GTest-1.0.0-win-x64.zip,
  50253865 bytes) — license-duration SKUs over one installer. The current
  code sums fileSize per SKU (17 x 47.9 MB = 814 MB of phantom storage);
  deduped by fileKey the catalogue holds 12 unique files totalling
  261.4 MB, under the 500 MB review threshold. The live /api/products
  payload strips fileKey (publicProduct in src/app.js) but keeps
  fileName/fileSize/version identical across those 17 SKUs (verified
  against https://sonvudev.com/api/products 2026-12-25), so the dedupe key
  falls back to fileName+fileSize+version. Distinct files with the same
  size but different names (ramcleaner editions, 71075 bytes) stay counted
  separately. Threshold CATALOG_REVIEW_MB=500 unchanged; no catalogue data
  is cut, repriced or deleted — actual R2 cuts remain an owner decision.

invariants_checked:
  metrics: "a measured number must measure the thing it names — R2 storage is unique files, not SKU rows; no threshold lowered, no signal hidden: distinct files over 500 MB unique still emit catalog-size-review P2 with evidence totalMB/products/uniqueFiles"
  owner-scope: "no price/catalog/publish/ads/third-party-binary/money change; no gh issue edit (workflow upsert on next run drops the task by itself); oversize-file:pc-cleanup untouched"
  shipped-content: "no src/ or public/ change; repo-live parity n/a (no catalog change)"

tests:
  existing: "baseline 2026-12-25 pre-change: node --test test/growth-operator.test.js PASS 10/10"
  added: "test/growth-operator.test.js — shared fileKey (3x200MB, unique 200) emits no catalog-size-review; distinct fileKeys (3x200MB) emit it with uniqueFiles=3; live shape (no fileKey, same fileName+size+version) dedupes; same size different fileName counts twice"
  changed: "none"

risk:
  wrong_behavior: "two genuinely different files collide on fileName+fileSize+version and are undercounted, delaying a real catalog-size review"
  detection: "repo path dedupes on exact fileKey first; fileName fallback only when fileKey absent (live API); fileName embeds product+version on publish; both-direction tests pin fire/no-fire; 500 MB ceiling unchanged"

verified:
  - cmd: "node --test test/growth-operator.test.js (baseline)"
    result: "PASS 10/10 pre-change"
  - cmd: "repro pre-fix (3 SKU same fileKey 200 MB)"
    result: "catalog-size-review fired (bug reproduced); post-fix same fixture emits no catalog-size-review"
  - cmd: "node --test test/growth-operator.test.js (post-change)"
    result: "PASS 12/12 (2 new tests)"
  - cmd: "npm run lint (post-change)"
    result: "PASS — 346 JavaScript files checked"
  - cmd: "npm test (post-change, final tree)"
    result: "PASS 1105/1105, 169 test files"
  - cmd: "node scripts/growth-operator.mjs --offline (post-change; generated state reverted after capture)"
    result: "catalog-size-review no longer emitted (unique 261.4 MB < 500 MB); live-shape check against https://sonvudev.com/api/products products also emits no catalog-size-review"
  - cmd: "npm run build"
    result: "not run locally — watcher runs _Build (build+test) before push"

rev: 1 — initial plan: dedupe shared installer files in the catalog-size signal (issue #16, catalog-size-review).
