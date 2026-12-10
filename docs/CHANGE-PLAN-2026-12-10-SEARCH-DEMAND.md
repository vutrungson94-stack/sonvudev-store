# Change plan — first-party search-demand collection for SEO (2026-12-10)

Baseline at `6fde8ab6`: lint/audit/case/workflow PASS; targeted suites green.

```yaml
task: "Record on-site search terms (deduped per browser session) into Supabase site_search_queries with a JSONL fallback, mirror them to MongoDB, and add a report that merges on-site demand with an optional GSC Performance export so future SEO copy follows measured queries"

scope:
  - file: supabase/schema.sql
    region: "site_search_queries (q_norm, lang, results, created_at) + indexes + RLS on; applied via db:migrate:apply"
  - file: src/search-queries.mjs
    region: "new: normalizeSearchQuery (lowercase/trim/slice, rejects <3 chars, anything containing @ or http, digit-only), recordSearchQuery (Supabase insert when configured, JSONL outbox fallback otherwise, fail-soft), searchQueryOutboxPath"
  - file: src/rate-limit.js
    region: "searchQueryThrottled (60 hits / 15 min / IP on the shared limiter)"
  - file: src/app.js
    region: "POST /api/search-query (204 always except throttle 429; beacon-friendly), placed after /api/quality"
  - file: public/app.js
    region: "emitSearchEvent also beacons each distinct term once per session (sendBeacon, fetch+keepalive fallback)"
  - file: scripts/seo-queries-report.mjs + package.json (ops:seo-queries)
    region: "top queries by hits + zero-result ranking from Supabase/JSONL; --gsc <csv> section for the owner's Search Console Performance export"
  - file: scripts/backup-to-mongo.mjs + test/mongo-backup.test.js
    region: "mirror site_search_queries into backup_search_queries (fetch failure degrades to empty pre-migration)"
  - file: test/search-queries.test.js
    region: "normalize/reject rules, JSONL fallback recording, API 204 + throttle shape"

why: |
  Owner's keyword screenshots ("mouse scroll wheel", "save as file
  solidworks", "dọn dẹp máy tính", "con lăn chuột", "dọn ram máy tính")
  were found by hand, one at a time. The shop already emits a search event
  on every catalogue narrowing (emitSearchEvent) but drops the term on the
  floor. Recording the term + result count first-party turns future SEO
  from guesswork into a queue: the weekly report shows what visitors
  actually typed (and what returned nothing), and the GSC export merge
  shows the same for Google-side demand. No third-party script, no PII
  beyond the query text itself (emails/URLs rejected at ingest, no IP
  stored with the row).

invariants_checked:
  privacy: "queries containing @ or http are dropped; no IP/email stored in the table; rate-limit keys stay in the existing hashed limiter store"
  runtime: "search itself unchanged — recording is fire-and-forget beacon, failures never surface to the shopper; Supabase outage falls back to a log line, local dev to JSONL"
  data: "Supabase remains system of record; Mongo mirror is downstream of the same row shape"

tests:
  existing: "product-search (request-count assertion still passes: beacon is /api/search-query, not /api/products), mongo-backup, rate-limit suites"
  added: "test/search-queries.test.js (normalize, JSONL fallback, API)"
  changed: "mongo-backup builder gains searches (default empty, existing assertions intact)"

risk:
  wrong_behavior: "junk queries pollute the report (mitigated: 60/15min/IP cap, >=3 char + rejection rules, report groups by normalized term)"
  detection: "live probe POST + report run after deploy; migration applied before the route ships"
```

Rollout order: schema migration applied first (db:migrate:apply), then code
deploy; the route fail-softs if the table is missing, so order is safe either
way.

verified:
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 1000 tests, 154 files; lint/audit/case/workflow PASS"
  - cmd: "db:migrate:apply"
    result: "BLOCKED on owner credential — SUPABASE_ACCESS_TOKEN is empty in .env, so the table must be created from the SQL editor (snippet in the handoff to the owner); route + report fail soft until then"
