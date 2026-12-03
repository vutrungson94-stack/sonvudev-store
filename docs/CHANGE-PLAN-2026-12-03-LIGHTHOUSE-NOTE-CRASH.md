# Change plan — 2026-12-03 — Lighthouse gate: fix crash on third-party note

rev: 1 — initial plan. Baseline: all gates green on the tree with batches 1–2
applied. The Lighthouse startup reliability for GitHub runners (Chrome flags
`--headless=new --no-sandbox --disable-gpu --disable-extensions
--disable-background-networking --disable-dev-shm-usage --no-first-run
--no-default-browser-check`, retry-once on missing report only, pinned
`lighthouse@13.6.0`, no dependency added, cross-platform npm invocation,
`CHROME_PATH`, "no categories → fail", no retrying a bad score into green) was
already in `scripts/lighthouse-check.mjs` in `b411af5b`. This batch fixes one
real remaining crash in that gate; it does not re-tune scores.

```yaml
task: "Stop a note-only third-party finding from crashing the Lighthouse gate"

scope:
  - file: scripts/lighthouse-check.mjs
    region: "third-party unused-JS / legacy-JS note construction; import the new pure helper"
  - file: scripts/lib/lighthouse-notes.mjs
    region: "new dependency-free foreignNote(label, foreign)"
  - file: test/lighthouse-notes.test.js
    region: "regression test"

why: |
  The inline note did `foreign.map(i => i.url).split("/").slice(0,3).join("/").join(", ")`.
  `.split` is a String method, but `.map()` returns an Array, and `.join("/")`
  returns a String that has no `.join`. The expression threw
  `TypeError: foreign.map(...).split is not a function`. The line only fires
  when a run has third-party unused-JS or legacy-JS items, and it is inside a
  NOTE (third-party findings are reported, never failed on) — so a transient
  formatting bug crashed the whole gate instead of printing a note. Verified
  the throw with a standalone reproduction before fixing.

invariants_checked:
  no_fabricated_pass: "no change to thresholds, scoring, retry policy or pass/fail; this only renders a note string"
  startup_reliability: "no change to Chrome flags, retry-once-on-missing-report, pinned version, CHROME_PATH, npm invocation"
  note_not_failure: "third-party items still produce a note, never an error; output now lists the actual third-party URLs"
  testable: "logic extracted to a pure module so it is tested without launching Chrome"

tests:
  added:
    - "lighthouse-notes.test.js: lists third-party URLs; never throws on empty/null/item-missing-url"
  changed: "none"

risk:
  wrong_behavior: "note text changes shape"
  detection: "exact-string assertion in the regression test"
  rollback: "git revert the batch commit"

verified:
  - cmd: node --check; node --test test/lighthouse-notes.test.js
    result: "PASS"
  - cmd: npm run lint; npm run audit; npm run case; npm run workflow
    result: "PASS — lint 286 files, audit 35 groups / 0 issues, case 463 refs, workflow 9 files"
  - cmd: npm test
    result: "PASS — 873/873 (133 files)"
  - cmd: npm run build
    result: "PASS — 89 required files, 286 JS files, 241 deploy files packaged into publish-output/node"
  - cmd: "reproduction of the original bug (standalone)"
    result: "PASS — before fix throws 'TypeError: foreign.map(...).split is not a function'; after fix renders a note"
  - cmd: "npm run axe:check (repo roadmap 2.3, verified, unchanged by this batch)"
    result: "PASS — 0 violations on /, /en/, /blog"

non_code_gaps_recorded:
  - "The full Lighthouse run itself needs Chrome + a reachable URL and is not executed in this offline workspace; reliability evidence is the CI history (latest 98/100/100/100) plus this crash fix. Re-run npm run lighthouse:check -- <url> on the owner's machine / GitHub runner."
```
