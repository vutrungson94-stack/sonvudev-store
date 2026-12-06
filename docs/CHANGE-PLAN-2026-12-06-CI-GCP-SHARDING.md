# Change plan — 2026-12-06: GCP deploy single-flight + stale-container guard, deployed-site Fly fast-path, sharded coverage

rev: 1 — initial plan.
rev: 2 — V1 guard installed on the VM passed its fixture but the first patched
  deploy died at `exec 9>/tmp/sonvudev-deploy.lock` (Permission denied, run
  47662696083). V2 made the file 666 — still denied. A temporary diagnostic
  workflow (created, run, deleted) proved: sudo target is root, file was
  666 in sticky /tmp — fs.protected_regular denies even root opening another
  user's file there. V3 moves the lock to /tmp/sonvudev-locks/deploy.lock
  (777 non-sticky dir, file 666 via umask 000; prune steps mkdir+chmod
  first); patcher strips any older SVD block. Fixture re-proven 11/11
  including the V1->V3 upgrade path.

```yaml
task: "Stop deploy-gcp failing or false-passing, bound deployed-site by the fastest origin, and shard every CI part over 3 minutes"

scope:
  - file: .github/workflows/gcp-prune.yml
    region: "prune job flock-wrapped; maintain job installs SVD-FLOCK + SVD-STALE-GUARD into /opt/sonvudev/deploy-latest.sh (idempotent, backup, bash -n)"
  - file: .github/workflows/checks.yml
    region: "deploy-gcp step (flock prune, retry-on-75 loop, GIT_COMMIT verify); deployed-site poll (Fly direct sustained acceptance + origin diagnostics); test-coverage -> 4 V8 shards + coverage-merge (c8, same 70/60/70 floors); needs updated to coverage-merge"
  - file: scripts/run-tests.mjs
    region: "--shard assignment: alphabetical stride -> LPT by file size (shard 3 was 129s vs shard 2 16s)"
  - file: package.json + package-lock.json
    region: "c8 devDependency (V8 coverage merge; monocart-coverage is not on this registry)"
  - file: test/checks-workflow.test.js
    region: "needs assertion follows coverage-merge; new asserts lock flock/verify/shard-merge shape"
  - file: WORKFLOW.md / AGENTS.md / docs/THIRD-ORIGIN-GCP.md
    region: "lessons recorded: builder-cache race, already-current trap, Render-queue poll bound"

why: |
  Run 47654560816 attempt 1: deploy-gcp died mid-build with docker
  "unknown parent image ID" (cron fallback and CI raced the builder cache on
  the 10GB VM). Attempt 2 "succeeded" in 6 seconds via the already-current
  skip while the container served the parent commit. deployed-site then
  polled 15 minutes (job 17m30s) and failed: the apex held f5b22b3 the whole
  time (balancer prefers Render, whose deploy queue was behind) while Fly
  served 87a7249 from minute 4. Job durations that run: test-coverage 3m11s
  (only CPU job over 3m), test-plain shards 16/20/42/129s (stride imbalance),
  gates 39s, lighthouse 56s, e2e-axe 21s, deploy-fly 89s.

invariants_checked:
  routing: "deployed-site keeps apex-first acceptance (equal/descendant); Fly-direct acceptance needs 3 sustained polls and warns loudly"
  gates: "coverage floors unchanged (70/60/70) on the merged total; calibration on one full local run: c8 86.04/75.92/82.61 vs Node reporter 86.12/75.14/82.41"
  deploy: "GCP verify step fails loudly on stale container instead of passing silently; flock exit 75 is retried by CI, skipped by cron"
  tests: "checks-workflow.test.js updated for the new job graph (coverage-merge) + locks flock/verify/shard-merge presence"

risk:
  wrong_behavior: "VM patcher corrupts deploy-latest.sh (mitigated: fixture-proven 8/8, backup + bash -n + restore on the VM); shard merge misreads coverage (mitigated: calibrated numbers, merge job fails red); Fly fast-path masks a dead Render (mitigated: apex tried first every poll, warning annotation, Render lag is transient queueing — if Render is down the balancer serves Fly at the apex anyway)"
  detection: "CI run itself (sharded coverage legs + merge, deploy-gcp verify, deployed-site poll); post-install dispatch of gcp-prune maintain + a workflow_dispatch checks run to prove the patched VM path; live /api/health sampling per origin"
```

## Baseline (HEAD 87a7249, run 47654560816 attempt 1 durations)

- gates 39s, e2e-axe 21s, lighthouse 56s, test-plain shards 16/20/42/129s,
  test-coverage 3m11s, deploy-fly 89s, deploy-worker 35s, deploy-gcp 5m17s
  (failed), deployed-site 17m30s (failed, attempt 2).
- Local full suite green at HEAD (140 files); c8 calibration run numbers above.
- VM patcher proven on a git/docker-stub fixture: 8/8 scenarios (patch both
  script variants, idempotency, control trap, stale-container forced rebuild,
  current-container no-op, locked exit 75).

## Verified (after this change)

- Fixture: 8/8 PASS (see baseline). checks-workflow.test.js 7/7 (needs now
  reads coverage-merge; flock/GIT_COMMIT/NODE_V8_COVERAGE asserts added;
  Fly/Render direct origins exempted in the no-hardcoded-host guard with
  reasons recorded in the test).
- lint PASS (301 files), audit PASS (36 groups), case PASS, workflow PASS.
- c8 (new devDependency, BlueOak-1.0.0 approved in gbuild.config.json after
  reading the license + reason recorded in test/secrets.test.js; metrics
  baseline re-set for dependencies 7→8): build PASS.
- npm test PASS — 923 tests, 0 fail (140 files). Shard 3/4 local smoke green
  in 109.9s on this noisy dev machine (was the 129s stride shard on CI).
