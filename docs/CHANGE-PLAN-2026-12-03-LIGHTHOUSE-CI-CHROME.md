# Change plan — 2026-12-03 — Lighthouse CI Chrome startup

rev: 1 — initial plan. The CI failure happened before any report was produced:
`chrome-launcher` waited for a dynamic debugging port in `chrome-err.log`.
No score, metric or threshold was involved.

```yaml
task: "Make the Lighthouse CI gate start Chrome reliably and fail with a clear reason when it cannot"

scope:
  - file: scripts/lighthouse-check.mjs
    region: "chromeFlags (add dev-shm/first-run flags); retry once only when no report was produced; print CHROME_PATH diagnostics"
  - file: .github/workflows/checks.yml
    region: "lighthouse job — preflight step that verifies /usr/bin/google-chrome-stable is executable and prints its version"
  - file: docs/CHANGE-PLAN-2026-12-03-LIGHTHOUSE-CI-CHROME.md
    region: "this plan"

why: |
  The lighthouse job failed with 'waiting for dynamic debugging port in
  chrome-err.log' from chrome-launcher. That is Chrome failing to start on the
  runner, not a site regression: no LHR was written, so no threshold was read.
  GitHub ubuntu runners have a small /dev/shm; Chrome without
  --disable-dev-shm-usage can hang before printing the DevTools line.

invariants_checked:
  no_gate_weakening: "thresholds, assertions and report validation are untouched; a retry happens only when no report exists, never on a bad score"
  honesty: "a missing/unexecutable Chrome fails the CI preflight with the path and version, not a generic 40-second timeout"
  portability: "extra flags are harmless on macOS/Windows local runs; npm-cli invocation is unchanged"

tests:
  existing: "baseline: npm test 851/851, audit/lint/case/workflow/build/gtest/gbuild all green"
  added: "none — this is a CI harness fix, not a storefront behavior change"
  changed: "none"

risk:
  wrong_behavior: "a real Lighthouse failure gets retried and reported green, or stale Chrome state is hidden"
  detection: "retry only when reportPath cannot be parsed; the second attempt uses identical flags and its stderr is printed; workflow parse gate checks the YAML"

verified:
  - cmd: npm run workflow; npm run lint; node --check scripts/lighthouse-check.mjs
    result: "PASS — 9 workflows parsed, lint 280 files, script syntax OK"
  - cmd: npm test; npm run build
    result: "PASS — 851/851 (130 files), build 89 required files / 280 JS files / 238 deploy files"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS — 851/851, exit 0"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS — security 0 critical / 0 high / 0 vulnerabilities, SAST 0 findings, policy passed"
  - note: "The actual CI Lighthouse job must be re-run on GitHub Actions; Chrome startup cannot be reproduced on this Windows workspace."
```
