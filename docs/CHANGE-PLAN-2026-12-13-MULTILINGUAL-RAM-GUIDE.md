task: "Repair machine-translation garble in the RAM guide's German, Spanish, French, Japanese and Chinese copy"

scope:
  - file: src/blog-posts/tang-toc-han-ram.json
    region: "contentDe, contentEs, contentFr, contentJa, contentZhCN — broken headings, stray tokens (d ng. / re. / n.), and one broken <p>..</h2> structure in French"
  - file: docs/CHANGE-PLAN-2026-12-13-MULTILINGUAL-RAM-GUIDE.md (new, this plan)

why: |
  Owner chose the free "multilingual content" track after pausing paid Ads. GMC now
  approves products in 69 countries, so international visitors can land on this
  guide. Its non-English copy carries visible translation defects, e.g. German
  "Was macht g schwer?", "Gibt belegten RAM frei re.", "…RAM zu reduzieren. d ng.";
  Spanish "¿Qué hace que g ejecute mucho?", "…RAM total d ng."; French
  "ça ne marche pas ? Qu'est-ce qui est lourd ?</h2>" (a <p> opened and an </h2>
  closed), "…RAM totale d ng."; Japanese "…RAM を解放します。 re."; Chinese
  "…总 RAM d ng.". These look like broken output to a buyer and hurt the
  international conversion path the GMC expansion just opened. Vietnamese and
  English copy are already correct and are not touched.

invariants_checked:
  - "shipped content: src/blog-posts/ is copied into the artifact; no data/ path"
  - "i18n: each locale field stays in its own language; no Vietnamese words leak into DE/ES/FR/JA/ZH"
  - "font coverage (WORKFLOW 7.5): replacement Latin text uses only the shipped latin/vietnamese subsets; no new characters"
  - "HTML shape: fix the French <p>..</h2> mismatch into a proper </p><h2>..</h2><p>; blog test still passes"
  - "no price/catalog change -> n/a for WORKFLOW 7.6; no route/CSP/script change"

tests:
  baseline: "node --test test/blog.test.js test/font-coverage.test.js test/content-ships.test.js — 30/30 PASS on the untouched tree"
  added: "none — copy accuracy fix, no behavior change"
  changed: "none"
  full: "npm test once after the edit; expect 1021/1021"

risk:
  wrong_behavior: "a replacement changes the meaning or breaks a rendered locale page"
  detection: "targeted blog/font/content-ships tests, full suite, and a targeted read-back of the edited fields"

verified:
  - cmd: "node --test test/blog.test.js test/font-coverage.test.js test/content-ships.test.js (baseline, untouched)"
    result: "PASS 30/30"
  - cmd: "JSON parse + token re-scan on src/blog-posts/tang-toc-han-ram.json"
    result: "JSON_OK; no garbled tokens remain (DE/ES/FR/JA/ZH fragments replaced); leftover 'ng.' matches are legitimate words (nặng., dùng., Không., stuttering.)"
  - cmd: "node --test test/blog.test.js test/font-coverage.test.js test/content-ships.test.js (post-change)"
    result: "PASS 30/30"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 — lint 326 files, audit 36 groups, case 519 refs, workflow 16 files"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1021/1021, 156 test files"
