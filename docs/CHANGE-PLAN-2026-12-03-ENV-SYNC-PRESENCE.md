# Change Plan — env sync chỉ thêm key thiếu, kiểm tra cả Render/Fly/GCP

rev: 2 — dry-run exposed a pre-existing bug: sync-render.mjs read `env[key]` from
config.js's camelCase object, so all 65 ALLOWED keys looked empty and the script
never pushed anything. It now loads .env itself and reads `process.env[key]`;
the shell still wins over the file. rev 1 was the initial plan.

```yaml
task: "Make render:sync add only missing env keys on Render, Fly and GCP instead of overwriting values that already exist on a host"

scope:
  - file: scripts/sync-render.mjs
    region: "dotenv load + process.env read, wanted/changes construction + apply loop; keep ALLOWED, dry-run gate and build/test gate unchanged"
  - file: src/lib/host-env-sync.mjs
    region: "new module: pure write planner, Fly secret-name listing, GCP env-key read/write helpers"
  - file: test/env-sync-policy.test.js
    region: "new tests for the pure planner (missing/exists/pushDifferent/host unavailable)"

why: |
  The owner edits on two machines. .env is gitignored and differs between them,
  and render:sync:apply pushed EVERY ALLOWED key that had a local value, so a
  stale local value could overwrite a correct production value. OTEL_* is not
  even in ALLOWED, which confirmed the two machines cannot clobber each other's
  OTEL through this script. Rotating tokens are written directly to the hosts by
  rotate-admin-token.mjs (Render PUT, Fly setSecrets, GCP SSH) and FLY_API_TOKEN /
  CLOUDFLARE_API_TOKEN are rotated onto Render by their own scripts; the owner
  only copies the emailed value into local .env afterwards. Therefore no token
  may be overwritten by a local value by default. An explicit opt-in
  --push-different=KEY (or RENDER_SYNC_PUSH_DIFFERENT) is provided for the case
  where the operator deliberately updated a rotating token locally.

invariants_checked:
  - "deploy gate: build + npm test still run before any write (deploy-gate.test.js)"
  - "dry run: still read-only and prints 'Chưa ghi gì lên Render'"
  - "--deploy still deploys when the environment already matches (render-deploy.test.js)"
  - "ALLOWED contract: every config.js key still pushed, no unknown key (env-contract.test.js)"
  - "no secret value is ever printed: only key names and add/update/skip actions"
  - "hosts without credentials are skipped with an explicit reason, not aborted"
  - "rotation scripts remain the writer of rotating tokens; this script never overwrites them by default"

tests:
  existing: "npm test 874/874 baseline; deploy-gate/render-deploy/env-contract tests unchanged"
  added: "test/env-sync-policy.test.js — pure planner: add when absent, skip when present, update only with pushDifferent, skip unavailable host"
  changed: "none"

risk:
  wrong_behavior: "a stale local value overwrites a working host value, or a missing key is reported as present and never written"
  detection: "new planner tests, full npm test, lint/audit/case/workflow/build, plus a dry-run of npm run render:sync showing per-host actions with no values"

verified:
  - cmd: "npm test (baseline)"
    result: "PASS — 874/874, 134 file test"
  - cmd: "node --test test/env-sync-policy.test.js test/deploy-gate.test.js test/render-deploy.test.js test/env-contract.test.js"
    result: "PASS — 24/24"
  - cmd: "npm run render:sync (dry run, no credentials for fly/gcp)"
    result: "43/65 local values; add render SPONSOR_NAME/SPONSOR_TAGLINE/SPONSOR_URL; skip fly/gcp printed; nothing written"
  - cmd: "RENDER_SYNC_PUSH_DIFFERENT=ADMIN_API_TOKEN npm run render:sync (dry run)"
    result: "update render ADMIN_API_TOKEN only; no values printed"
```
