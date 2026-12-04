# Change Plan — env sync tự động, cache và phát hiện Fly đúng

rev: 2

```yaml
task: "Make render:sync converge missing/changed env keys across Render, Fly and GCP automatically, with a preflight diff + cache, a scheduled workflow, and a git hook"

scope:
  - file: src/lib/cloudflare-rotation.mjs
    region: "setFlySecret -> setFlySecrets batch mutation; keep rotation call sites unchanged"
  - file: src/lib/host-env-sync.mjs
    region: "planner update policy, Fly Machines API secrets, GCP value read/update, cache + fingerprint helpers"
  - file: scripts/sync-render.mjs
    region: "--check / --auto / --from-render, cache short-circuit, planned writes, batch host writes"
  - file: test/env-sync-policy.test.js
    region: "new planner cases (update when different, empty value is present, Fly cache/digest), Fly Machines API fixture"
  - file: .github/workflows/env-sync.yml
    region: "new scheduled workflow: Render is source of truth, preflight, apply only on diff"
  - file: .githooks/pre-push
    region: "new hook: run env:sync:auto before push, opt-out with SVD_SKIP_ENV_SYNC=1"
  - file: package.json
    region: "env:check, env:sync:auto, hooks:install scripts"
  - file: WORKFLOW.md
    region: "env sync section: commands, cache, hook, GCP credentials"

why: |
  The shop runs three origins. `render:sync` only pushed local .env to Render and
  skipped every key that already existed on a host, so a sponsor link added on
  Render never reached Fly or GCP; the public Worker then served the origin with
  no banner. The Fly presence check also called GraphQL `app.secrets`, which
  returned 1 secret while the Machines API returned 59 - a mutating run would have
  treated Fly as empty and rewritten every secret. There was no schedule, hook or
  cache, so nothing re-checked the other two origins.

invariants_checked:
  - "deploy gate: build + npm test still run before every write (deploy-gate.test.js)"
  - "dry run: no write, prints 'Chưa ghi gì lên Render' (deploy-gate.test.js)"
  - "--deploy still deploys when the environment already matches (render-deploy.test.js)"
  - "ALLOWED contract: every config.js key still travels (env-contract.test.js)"
  - "no secret value printed or stored in the cache: key names and hashes only"
  - "rotation-owned tokens are overwritten when Render is the source; a manual .env run stays add-only"
  - "host without credentials is skipped explicitly, never treated as empty"

tests:
  existing: "env-sync-policy, deploy-gate, render-deploy, env-contract, cloudflare-rotation"
  added: "planner: update managed key when value differs; same value -> skip; empty host value is present; Fly cache + digest drift; Machines API response; rotated token from Render overwrites Fly/GCP; no Fly baseline writes once"
  changed: "Fly fixture now asserts the Machines API endpoint instead of the broken GraphQL endpoint"

risk:
  wrong_behavior: "a stale local value overwrites production, or a missing key is reported present and never written"
  detection: "planner tests, full npm test, lint/audit/case/workflow/build, dry-run env:check against the live hosts"

verified:
  - cmd: "npm run lint; npm run audit; npm run case; npm run workflow"
    result: "PASS - 291 files, 35 groups / 0 issues, 469 refs, 12 workflows"
  - cmd: "npm test"
    result: "PASS - 898/898, 136 files"
  - cmd: "_Tests/gtest.ps1 -Project . -NonInteractive"
    result: "PASS - 8/8 checks, 291 JS files, 898 tests; the secret scan needs the gitignored local .env moved aside (CI has no .env), it was restored byte-for-byte"
  - cmd: "npm run env:check (live, read-only)"
    result: "PASS - read 58 Render values + 59 Fly secrets; planned 8 missing Fly keys (4 sponsor, 4 free-download); Render had no diff; GCP skipped (no local credentials)"
  - cmd: "npm run env:sync:auto (live)"
    result: "PASS - wrote 8 secrets to Fly; Render unchanged; GCP skipped"
  - cmd: "Fly secret application"
    result: "setSecrets alone left the running machine on its old secret snapshot (env had no SPONSOR keys; HTML had no banner). Posting the machine config back injected the keys: env showed SPONSOR_NAME/TAGLINE/URL/SPONSORS_JSON and https://sonvudev-store.fly.dev served sponsor-ad=True with the Shopee link"
  - cmd: "npm run env:check (cached)"
    result: "PASS - cache hit within 900s, diff=false, hosts=fly,render"
  - cmd: "npm run cache:purge"
    result: "PASS - edge cache purged for sonvudev.com"
  - cmd: "public HTML after purge (Fly + main domain)"
    result: "PASS - both /product/spark-capacity-tester-pro?cb=... returned 200 with sponsor-ad=True and the Shopee URL; gcp.sonvudev.com is HTTP-only and its firewall allows Cloudflare ranges, so the GCP probe is done through CI/Worker instead of this laptop"
  - cmd: "gh workflow run env-sync.yml (run 47257001564)"
    result: "PASS in 9m31s - check found 46 GCP updates/adds (including all four SPONSOR keys); the gated sync wrote them, then GCP's deploy script restarted the container"
  - cmd: "Worker-routed GCP pages after the workflow"
    result: "PASS - /en, /de, /es and /ja product pages were served by gcp.sonvudev.com with sponsor-ad=True and the Shopee URL; Render and Fly origins also returned sponsor-ad=True at commit 740403c2"
  - cmd: "gh workflow run env-sync.yml (second run 47258462490)"
    result: "PASS in 11s - cache hit, diff=false, hosts=fly,gcp,render; the write step was skipped"
  - cmd: "sh .githooks/pre-push (manual hook run)"
    result: "PASS - diff=false, same=96, exit 0; GCP is skipped locally because .env has no GCP credentials, which is why the workflow is the GCP enforcement path"
  - cmd: "Render SPONSORS_JSON repair"
    result: "PUT 200 - malformed duplicate/truncated JSON replaced with one valid Shopee slot before any host copy"

follow_up_2026_12_04:
  reason: |
    The first policy kept rotation-owned keys add-only. That was wrong: when a
    token rotated on Render, a host that the rotation script missed kept the old
    value, and fixing it required editing code. A rotation must be a data change,
    not a code change.
  change: |
    `--from-render` now puts every key in updateKeys, so ADMIN_API_TOKEN, PayPal,
    R2, Supabase service role, Resend and IndexNow values overwrite Fly/GCP when
    Render changes. A manual .env run stays add-only. Fly's cache is now an
    optimization only: an updatable key with no fingerprint is written once
    instead of being assumed equal, so a cache eviction cannot hide a rotation.
    Cache version is 2 and the workflow cache key is `env-sync-v2-*`.
  verified:
    - cmd: "node --test test/env-sync-policy.test.js"
      result: "PASS - 17/17, including 'token xoay vòng được ghi đè khi Render là nguồn' and 'Fly chưa có fingerprint thì ghi một lần từ nguồn tin cậy'"
    - cmd: "npm run env:check (live, cache v2)"
      result: "PASS - read 58 Render values; planned 58 Fly updates including ADMIN_API_TOKEN, PAYPAL_*, R2_*, SUPABASE_SERVICE_ROLE_KEY and RESEND_API_KEY; GCP skipped locally (no credentials)"
    - cmd: "npm run env:sync:auto (live)"
      result: "PASS - deploy gate (build + 898 tests) passed; wrote 58 secrets to Fly in one batch and reloaded 1 running machine"
    - cmd: "Fly machine env check"
      result: "PASS - 87 env vars in the machine; ADMIN_API_TOKEN and SPONSOR_URL hashes match the Render values (printenv adds the newline that was included in the hash)"
    - cmd: "npm run env:check (cached)"
      result: "PASS - cache hit, diff=false, hosts=fly,render"
```
