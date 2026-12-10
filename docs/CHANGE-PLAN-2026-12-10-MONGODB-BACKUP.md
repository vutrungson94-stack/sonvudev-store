# Change plan — MongoDB Atlas as the mirror backup target (2026-12-10)

Baseline at `18dcfe21`: lint/audit/case/workflow PASS on the untouched tree;
CI run 48452616995 success (the `deployed-site` seo failure from the previous
run is fixed by the per-file bar in `8ebeb199`).

```yaml
task: "Mirror Supabase orders/leads/products into MongoDB Atlas daily (upsert snapshots, secrets stripped), with the URI held server-side only and provisioned to Render/Fly/GCP from the Render source of truth"

scope:
  - file: package.json + package-lock.json
    region: "add the mongodb driver (only new dependency; backup script + workflow)"
  - file: scripts/backup-to-mongo.mjs
    region: "new: fetch orders/free_leads via PostgREST + products via store, strip token/secret fields recursively, upsert deterministic snapshot docs into backup_orders/backup_free_leads/backup_products; --dry-run prints counts only"
  - file: src/config.js
    region: "env.mongodb { uri, dbName } + isConfigured.mongodb (server-side only, never sent to the browser)"
  - file: scripts/sync-render.mjs
    region: "ALLOWED key list gains MONGODB_URI/MONGODB_DB_NAME so the Render -> Fly/GCP env sync carries them"
  - file: deploy/sonvudev-store.env.example
    region: "same two keys in the VPS template (test/env-contract holds config.js parity; it caught their absence)"
  - file: metrics-baseline.json
    region: "metrics:update after adding the mongodb dependency (dependencies 8 -> 9, intentional; the build gate refuses unrecorded growth)"
  - file: .github/workflows/mongo-backup.yml
    region: "new daily workflow: reads MONGODB_URI + Supabase creds from Render at run time (gha-read-render-secret pattern), npm ci, run the script"
  - file: render.yaml
    region: "declare MONGODB_URI (sync:false) and MONGODB_DB_NAME=sonvudev_backup for fresh blueprints"
  - file: .env.example
    region: "document the two optional keys"
  - file: test/mongo-backup.test.js
    region: "pure builder tests: sensitive-field stripping, deterministic snapshot ids"
  - file: docs/INFRA-RELIABILITY-2026-12-10.md
    region: "Mongo row updated from 'rejected' to the shipped mirror role + limits"

why: |
  Owner connected a MongoDB Atlas cluster on 2026-12-10 and asked for it to
  be configured. Supabase stays the system of record (orders/products/leads
  are Postgres; no dual-write, no migration of runtime reads). Atlas M0
  becomes the off-Supabase mirror: a daily upsert snapshot that survives a
  Supabase pause/outage and complements archive-orders (which exports old
  orders to GitHub Releases and then deletes them from Supabase — the mirror
  keeps them queryable). Access list already allows 0.0.0.0/0, which the
  dynamic-egress origins (Render/Fly/GCP) require; the compensating controls
  are the dedicated DB user, TLS (srv), server-side-only env, and no client
  exposure.

invariants_checked:
  runtime: "no request-path change; the storefront never reads MongoDB, so a Mongo outage cannot affect sales"
  secrets: "URI lives only in server env (Render source of truth -> env-sync to Fly/GCP, local .env); snapshot builder strips token/secret/password keys recursively before any write"
  parity: "catalogue sync untouched; Supabase remains source of truth per WORKFLOW §7.6"

tests:
  existing: "lint/audit/case/workflow gates; CI checks job"
  added: "test/mongo-backup.test.js (pure builders, no DB)"
  changed: "none (new script/workflow only)"

risk:
  wrong_behavior: "backup silently not running (bad URI/IP allowlist) while looking configured"
  detection: "live connection test + first `--dry-run` locally, then a manual workflow_dispatch run; daily workflow failure is visible in Actions"
```

Provisioning order: parse the owner's Atlas connection file locally (values
never printed) → set local `.env` → set the same vars on Render via API →
run env sync so Fly/GCP receive them → first apply run locally → dispatch
the workflow once to prove the CI path.

verified:
  - cmd: "connection probe from this machine (URI built from the owner's file, values never printed)"
    result: "PASS — MongoDB server 8.0.40, database sonvudev_backup reachable"
  - cmd: "npm run backup:mongo:dry && npm run backup:mongo"
    result: "PASS — dry-run counts orders=2 leads=5 products=10; apply upserted 2/5/10"
  - cmd: "Render env PUT + npm run env:sync:auto (TTL=0)"
    result: "PASS — MONGODB_URI/MONGODB_DB_NAME on Render (HTTP 200), written to Fly with machine restart; GCP sync rides the scheduled env-sync workflow (local SSH creds absent, by design the workflow holds them)"
  - cmd: "npm test + npm run build (changed tree)"
    result: "PASS — 989 tests, 151 files; build PASS after metrics:update for the new dependency"
