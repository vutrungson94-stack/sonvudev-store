# Infrastructure reliability — audit of the 2026-12-10 multi-cloud proposal

Measured against the live estate, not the proposal's assumptions. Verdicts:

| Proposal item | State found | Decision |
|---|---|---|
| Downloads on Cloudflare R2, zero egress fee, short-lived presigned links | **Already the design.** All product files live in R2 (`products/…`), links are minted per request (`createDownloadUrl`), Supabase holds no binaries (tables: products, orders, free_leads, sweeper_locks, rate_limit_hits). | Keep. Pruned 10 unreferenced objects (116,840,009 B) on 2026-12-10; bucket ≈229 MB after. |
| Free tools to GitHub Releases to save R2 space | R2 egress is free and the three free files total ~45.6 MB of 10 GB. A public release link would also bypass the email-consent lead form that is the point of `/free`. | **Rejected** — saves nothing, loses the lead capture. |
| Render Free sleeps / 750 h cap | `render.yaml` is plan `free`, and the Render API lists **exactly one** service in the workspace — the cap is per workspace, so the current shape already fits. `sonvudev-keep-awake` pings `/api/health` every 5 min (288/day, negligible against the 100k/day Workers quota) inside a shop-hours window design; its dashboard `AWAKEN_FROM/TO` values are secrets the API masks, so verify in the dashboard that they read **5 / 24** (589 of 750 h) rather than 0 / 24 (744 h, 6 h slack). | Keep; owner dashboard check. Code defaults intentionally not changed blind. |
| GCP e2-micro as second node + balancer failover | Already live: origin-balancer hashes visitors across Render/Fly/GCP, cools down failing origins per isolate, and serves a 30-day stale entry when all fail. Priority stays hash-based — reordering to GCP-first would trade deploy freshness (GCP builds lag, see the stale-container guard) for egress pennies. | Keep; gaps fixed in code (429 failover and spin-up page detection for `/api/products`, edge cache below). |
| Cache `/api/products` so the shop never shows "could not load products" | Was `no-store` at origin and excluded in the worker. | **Implemented 2026-12-10**: origin `public, max-age=60, stale-while-revalidate=300`, worker caches exactly this GET route plus the stale fallback. |
| Static frontend on Cloudflare Pages / Vercel | The storefront is server-rendered Node (per-locale pages, checkout, orders) — not a static export. Vercel Hobby/Netlify also prohibit the payment processing this shop does (already recorded in `render.yaml`). The worker's HTML edge cache plus stale fallback already serve pages with every origin down. | **Rejected** for this architecture. |
| Oracle Cloud Always Free as the 24/7 backend | The repo already anticipated this: `deploy/` (systemd + Caddy) runs unchanged on a VPS, and `render.yaml` documents the trade (card required, free shapes often out of capacity). Provisioning needs the owner's Oracle account/card — not something code here can do. | Deferred owner action; nothing in `src/` blocks it. |
| MongoDB Atlas backup of Supabase | Owner connected an Atlas cluster on 2026-12-10 (connection verified from this machine; IP list allows 0.0.0.0/0, which the dynamic-egress origins require). Orders already archive daily to GitHub Releases (.github/workflows/archive-orders.yml, runs green) — fetch → release → delete, never delete before the backup succeeds. | **Adopted as mirror, not primary**: daily upsert snapshots via `scripts/backup-to-mongo.mjs` + `mongo-backup.yml`, credentials server-side only (Render → env-sync to Fly/GCP). Supabase stays the system of record; no dual-write, no runtime reads from Mongo. See `docs/CHANGE-PLAN-2026-12-10-MONGODB-BACKUP.md`. |
| `svd-echo-probe` daily `SELECT 1` anti-pause | The probe worker exists (deployed, fetch-only, no schedule/binds in repo). Supabase pausing is already prevented by real traffic: keep-awake hits `/api/health` (which checks the database) every 10 minutes, plus orders/leads. A daily SELECT 1 would add nothing. | No change. |
| Backblaze B2 second file store | R2 egress is already unmetered; a second store doubles publish paths for zero quota benefit. | **Rejected**. |

Residual owner checks (not code): GMC Fetch now + Request review for the
SolidWorks item; GSC dismiss the stale optional `aggregateRating` notices
(ADR-0003).

## Role matrix as built (2026-12-10, second audit)

Proposal role vs what actually runs today, per cloud:

| Cloud | Proposal role | As built | Verdict |
|---|---|---|---|
| Cloudflare R2 | Download store, zero egress | Sole file store; presigned short-lived links; ~228 MB after orphan prune | Matches |
| Backblaze B2 | Second file store | Not used — R2 egress is already unmetered | Deliberately skipped |
| Oracle Cloud | 24/7 backend (4 vCPU / 24 GB / 10 TB) | Not provisioned (needs owner card + capacity); `deploy/` VPS stack is ready unchanged | Deferred to owner |
| Render Free | Fallback node, sleeps, 750 h cap | Exactly 1 service (API-verified); keep-awake `*/10` in the 05:00–24:00 ICT window (589 h) with secrets set to 5/24 | Matches, tightened 2026-12-10 |
| Fly.io | Expansion node | Live third origin behind the balancer; `deploy-fly` on every main CI | Matches (takes Koyeb's slot) |
| Koyeb | Expansion alternative | Not used | Skipped — Fly covers it |
| GCP e2-micro | Primary, egress-light | One of three hash-spread origins, deliberately **not** primary (its deploys lag; Render/Fly serve newest fastest) | Differs on purpose |
| Vercel Serverless | Emergency API node | Not used — Hobby terms ban the payment processing this shop does (`render.yaml`) | Rejected, documented |
| Cloudflare Pages | Static frontend, unlimited bandwidth | Not used — SSR Node behind the worker's HTML edge cache + stale fallback achieves the same "alive when origins die" property | Different form, same goal |
| origin-balancer Worker | Failover on 5xx/429/timeout | Hash spread + per-isolate cooldown + suspension/spin-up detection + 429 failover for `/api/products` + **5s GET/HEAD timeout (2026-12-10)**; mutations never retried blind | Matches, completed 2026-12-10 |
| keep-awake Worker | Ping 10–14 min, one service, shop hours | Cron `*/10`, window 05:00–24:00 ICT (code default and dashboard secrets aligned) | Matches |
| svd-echo-probe | Daily health + anti-pause SELECT 1 | Deployed fetch-only worker, no schedule; anti-pause already provided by keep-awake DB-checked health pings + real traffic | Sufficient as-is |
| Supabase | Primary DB (500 MB / 5 GB egress) | System of record: products/orders/leads/rate-limits, no binaries | Matches |
| MongoDB Atlas M0 | Backup / logs | Daily upsert mirror of orders/leads/products (secrets stripped); never read at runtime | Matches (backup role) |
| GitHub Releases | Host the free tools | Used only for the >30-day order archive (private repo); free files stay in R2 behind the email form | Differs on purpose (lead gate) |

## Evening update — 2026-12-10

- **Stripe removed entirely** (owner decision): checkout session creation, the
  signed webhook, the return page, i18n keys, env declarations and tests are
  deleted; live `/api/checkout/options` returns only `bank_transfer` and
  `paypal`. Vietnam is not a supported Stripe country, and the shop runs on
  the free/self-hosted stack. Revisit only via Atlas (US entity) or a
  Merchant-of-Record integration — both are new projects, not a config flip.
- **Gemini wired into the monthly SEO report**: owner set `GEMINI_API_KEY` on
  Render; measured live against the API the same day —
  `gemini-flash-latest` answered (11s, then 503 under demand),
  `gemini-3.5-flash` answered in 3.6s, and `gemini-2.5-flash` returned 404
  ("no longer available to new users"). Model is therefore the
  `gemini-flash-latest` alias (always the newest stable Flash, free tier)
  with automatic fallback to `gemini-3.5-flash` on 503/429/timeout, 30s
  per-attempt timeouts, and fail-soft to the deterministic report.
  `GEMINI_MODEL` is now set on Render to the alias. Only aggregated,
  anonymized query terms are sent (free-tier data-use terms apply).
- **Search-demand storage is selective**: ingest keeps only queries that hit
  the catalogue/guide vocabulary (stopword-filtered), so free-tier stores
  hold demand that can actually change copy. The `seo-demand` workflow
  (monthly, day 1) publishes the report + optional AI suggestions as job
  summary and artifact for human review; nothing auto-publishes.
- **Keep-awake**: dashboard secrets `AWAKEN_FROM=5` / `AWAKEN_TO=24` set via
  wrangler and the worker redeployed at cron `*/10` (verified via the
  schedules endpoint) — Render stays near 589 of its 750 monthly hours.
