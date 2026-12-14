task: "Move the LamToanLop1 promo from the foot of the Vietnamese homepage to just above the products section"

scope:
  - file: public/index.html
    region: "app-promo marker — move from after the FAQ section (above footer) to between the finder section and the products section"
  - file: test/app-promo.test.js
    region: "homepage test — assert promo renders before the products section heading anchor"
  - file: docs/CHANGE-PLAN-2026-12-14-APP-PROMO-PLACEMENT.md (new, this plan)

why: |
  Owner: "trên sonvudev tôi chưa thấy chỗ nào quảng cáo làm toán lớp 1".
  Live check of https://sonvudev.com/ confirms the promo DOES render (marker
  <!--app-promo:start--> present, 3 hits) but at 98.5% of the page bytes: the
  template marker sits after the FAQ section, immediately above the footer.
  A visitor must scroll past hero, products, blog, why and FAQ to reach it,
  so in practice nobody sees the shop's own app advert. Move the marker to
  just above the products section (after the finder) so it is the first
  promotional block a catalogue visitor meets. Copy, VI-only rendering and
  the not-yet-published state ("Sắp ra mắt", no invented store link) stay
  exactly as they are.

invariants_checked:
  - "purchase links: promo stays discovery copy with no /?buy= and no external link (app not published yet)"
  - "first-party only: no script/network/CSP change (WORKFLOW 7.5); EN/other locales still render nothing"
  - "indent ladder / layout: promo reuses existing .detail-block.promo-free inside .wrap flow like other homepage sections; no CSS change"
  - "no price/catalog change -> n/a for WORKFLOW 7.6"

tests:
  baseline: "node --test test/app-promo.test.js — 2/2 PASS on 1929b9d (placement unasserted)"
  added: "placement assertion in the existing homepage test: promo text index < id=\"products\" index in rendered VI home"
  changed: "test/app-promo.test.js only adds the ordering assertion"

risk:
  wrong_behavior: "promo duplicates (both markers render) or breaks the EN empty case"
  detection: "targeted app-promo test asserts VI present before products and EN absent; replace regex in app.js is marker-based and position-independent"

verified:
  - cmd: "live check before change"
    result: "https://sonvudev.com/ contains the promo (3 hits) at 98.5% of page bytes (after FAQ, above footer); /en/ has none by design"
  - cmd: "node --test test/app-promo.test.js (baseline and post-change)"
    result: "baseline 2/2 PASS; post-change 2/2 PASS with the new ordering assertion (promo before id=\"products\")"
  - cmd: "npm run lint / audit / case / workflow / metrics (post-change)"
    result: "PASS x5 — lint 334 files, audit 36 groups, case 524 refs, workflow 16, metrics PASS (routes 59)"
  - cmd: "npm test (full suite, post-change)"
    result: "PASS 1038/1038, 161 test files"
  - cmd: "_Build/gbuild.ps1 -NonInteractive (post-commit) + live re-check after deploy"
    result: "push only when _Build exits 0 (rule 6); live promo position re-fetched after Render deploy"
