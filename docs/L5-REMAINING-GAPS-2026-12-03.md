# L5 remaining gaps — 2026-12-03

What this session changed in code, what was already true, and — separately —
what code cannot fix, with the direction. Kept honest per the repository's own
rule: no self-certifying metric, no fabricated number, "unknown" when nothing
was measured. See the per-change plans `docs/CHANGE-PLAN-2026-12-03-*.md`.

## Update 2026-12-04 (follow-up session)

Not a new self-rating. Three code changes landed after the 2026-12-03 snapshot,
with plans `docs/CHANGE-PLAN-2026-12-03-OTEL-MIDDLEWARE-ORDER.md`,
`docs/CHANGE-PLAN-2026-12-03-ENV-SYNC-PRESENCE.md` and
`docs/CHANGE-PLAN-2026-12-04-SPONSOR-ROTATION.md`:

- **OTEL**: the log/OTEL middleware was registered after the page routes, so
  `GET /` answered 200 with no access log, no `X-Trace-Id` and no OTLP span.
  Moved above the page routes; the Unix-epoch-ns fix was already correct.
  Regression test `test/otel-unix-nanos.test.js` now passes. Production Grafana
  verification still needs the owner's access; no claim is made here.
- **Env sync**: `render:sync` read camelCase `env[key]`, so all 65 `ALLOWED`
  keys looked empty and nothing was ever pushed. It now reads `process.env[key]`
  and checks presence on Render/Fly/GCP before writing: only absent keys are
  added; existing values are never overwritten unless the operator opts in with
  `RENDER_SYNC_PUSH_DIFFERENT=KEY`. `OTEL_*` is not in `ALLOWED` at all, so the
  two machines' `.env` files cannot clobber each other's OTEL through this path.
- **Sponsor**: a real Shopee affiliate slot is live on all three origins.
  `SPONSORS_JSON` now holds several first-party text links rotated by UTC day;
  `SPONSOR_*` remains the single-slot fallback. No script, pixel, iframe or ad
  network was added; CSP, Permissions-Policy and the no-third-party rule stand.

Gates after the follow-up: `npm test` 888/888 on 136 files; lint 291 files,
audit 35 groups / 0 issues, case 469 refs / 306 files, workflow 11 jobs,
`npm run build` PASS. Live `/api/health` reported `a6de0b2` at handoff time;
`7116ee6` plus this documentation update were awaiting CI deploy.

Baseline at session start: `b411af5b`, all gates green, 851/851 tests. End of
session: all gates green (`lint`, `audit`, `case`, `workflow`, `npm test`
873/873 on 133 files, `npm run build`, `npm run axe:check` 0 violations).

Note on numbering. The objective refers to an "L5 scorecard 2.3" and a
"code-fixable / non-code-fixable split 2.4". The only literal `2.3`/`2.4` in
`docs/CMMI-L5-ROADMAP.md` are *Giai đoạn 2* rows: **2.3 Accessibility gate
(axe) trên 3 trang mẫu** and **2.4 Secret scanning + CodeQL + Dependabot**.
Those two are listed under "Verified / not changed" and "Non-code-fixable"
below; no exact 2.3/2.4 scorecard table exists in this repository, so none is
claimed. Nothing here pretends to have improved an item not actually read.

## 1. Code-fixable items implemented this session

### Batch 1 — SEO truncation, word-safe saves, Spark visibility, homepage guide
Plan: `docs/CHANGE-PLAN-2026-12-03-SEO-TRUNCATION.md`.
- `src/format.js`: one dependency-free `truncateAtWord(text, max)`, ellipsis
  counts toward the budget, hard cut only for a single unbroken word.
- `src/pages.js`: shared helper reused in `productSummary`; local broken copy
  removed; product `<title>` capped at 70 word-safely; meta description ≤155;
  schema `alternateName` uses the same safe title; `/llms.txt`/`feed.json`
  unaffected.
- `src/blog.js`: blog `<title>` ≤70 (suffix kept inside budget), meta
  description ≤155; shared `blogCard`; `renderHomeBlogCards` server-renders the
  USB guide + 2 newest into `#blog-cards`.
- `src/app.js`: admin create/patch word-safe-truncate `seoTitle`,
  `seoDescription`, `seoTitleEn`, `seoDescriptionEn`; homepage fills `#blog-cards`.
- `data/products.json`: Spark Capacity Tester metadata shortened to 67/147/152;
  still price `0`, `free: true`, `version 1.5.0`, **not** in `/merchant-feed.tsv`.
- `public/app.js`: client homepage renders the same featured-guide + 2 newest.
- `FREE_GUIDE_SLUG` constant shared; `blog.json` gains `slug`.

### Batch 2 — Live p95 instrumentation + capacity testing
Plan: `docs/CHANGE-PLAN-2026-12-03-LIVE-P95-CAPACITY.md`.
- `src/lib/latency.mjs`: bounded (4096) in-process recorder of **real** finished
  request durations; percentiles p50/p95/p99; excludes `/api/health`,
  `/api/status`; never invents a number; `null` when no samples; no secrets.
- `src/app.js`: records `ms` already computed in the access-log middleware;
  exposes `liveLatency` on `/api/status`, **separate** from the certified
  30-day `slo.latencyP95`. Window honestly labelled "since process start".
- `scripts/lib/benchmark.mjs`: pure `percentile`, `round`, `analyzeCapacity`.
- `scripts/benchmark.mjs`: reuses shared helpers; `--capacity` concurrency ramp
  (default 1,2,4,8,16, `--levels`, `--target-ms`); conservative verdict
  (`saturated` / `plateau` / `headroom` / `unknown`); plateau requires a flat
  throughput **and** material, still-climbing latency; writes
  `build-reports/capacity-baseline.json`; default `benchmark` behaviour unchanged.
- `package.json`: `benchmark:capacity`.
- Live smoke verified: real p95 from served requests; capacity ramp runs.
- A clear **30-day** p95 still needs production logs (see §2).

### Batch 3 — Lighthouse reliability
Plan: `docs/CHANGE-PLAN-2026-12-03-LIGHTHOUSE-NOTE-CRASH.md`.
- Startup reliability on GitHub runners was **already** correct in `b411af5b`
  (`--headless=new`, `--no-sandbox`, `--disable-gpu`, `--disable-extensions`,
  `--disable-background-networking`, `--disable-dev-shm-usage`, `--no-first-run`,
  `--no-default-browser-check`; retry **once** on missing report only; never
  retry a bad score into green; pinned `lighthouse@13.6.0`, not a dependency;
  cross-platform npm invocation; `CHROME_PATH`; "no categories → fail").
  Latest CI evidence: run 46933494480, **98/100/100/100**, LCP 1161 ms, CLS
  0.003, TBT 0.
- Fixed a real remaining crash: `foreign.map(...).split` on an Array threw
  `TypeError`, turning a **note** into a hard failure whenever a run had
  third-party unused-JS / legacy-JS. Extracted pure `foreignNote`.
- No threshold, scoring, retry or pass/fail change.
- Reproduced the throw standalone before fixing; added a regression test.

## 2. Verified already present / satisfied (not changed)

- **Spark Capacity Tester**: id `369294db-…`, slug `spark-capacity-tester-pro`,
  price `0`, `free:true`, v1.5.0; free products feed `/free-products-feed.tsv`;
  Spark **excluded** from `/merchant-feed.tsv`.
- **GMC free product**: Google Shopping requires price > 0 for products; a free
  `price 0` entry would violate policy and be disapproved. Keep Spark out of the
  paid feed; advertise the free landing via **Search ads** (no GMC product).
  Answer to the question: free-on-site + price>0-in-GMC is expected; it can
  still be advertised, just not as a GMC Shopping product.
- **Legal ad monetization**: first-party directly-sold sponsor slot only, on
  free/0đ pages; labelled "Quảng cáo"/"Advertisement" (+ localized); `rel=
  sponsored nofollow noopener`; no ad network, script, pixel, iframe, external
  asset; no CSP change; empty config renders nothing; no fake advertiser;
  rejects non-http(s); **never affects PASS/FAIL results**; contract/tax/
  disclosure responsibilities sit with the owner/seller, not the code. No
  AdSense/Ezoic at current traffic. `docs/CHANGE-PLAN-2026-12-02-FIRST-PARTY-SPONSOR.md`.
- **Scalability on free tier**: `config/capacity.json` + `scripts/lib/
  capacity.mjs`, tier `free`, `free.origins: 3`, paid adapter declared but
  inactive (`paid.enabled:false`, Redis/queue/autoscale env, `premiumOrigins`),
  `lockProvider`, safe free fallback, `isPaid`, tested; no paid call while free;
  `docs/CHANGE-PLAN-2026-12-01-L4-L5-SCALING.md`. Paid-tier migration stays a
  documented flag flip. Batch 2 adds the **evidence** to decide whether it's needed.
- **Lighthouse reliability**: §Batch 3; `npm run lighthouse:check`, CI wired.
- **L5 roadmap 2.3**: `npm run axe:check` PASS, 0 violations, `/`, `/en/`, `/blog`.
- **No third-party analytics**: ADR `docs/ADR/0002`; first-party `/api/quality`.
- **Repo ↔ live parity mechanism**: `npm run ops:catalog` → `ops:catalog:apply`
  → verify; AGENTS.md §4. (Not *executed* here — no credentials.)

## 3. Non-code-fixable items — what code cannot do, and the direction

### Measurement / operations
- **Certified 30-day SLO evidence.** p95 null in `metrics-slo.json`,
  availability 92.6428% (target 99.5%), error rate 7.3572% (target 1%),
  `unknown`, `partialWindow`, coverageDays 8.06/30, measuredAt 2026-11-25. Code
  made p95 *measurable* (Batch 2 live p95 + capacity + existing `slo-ingest`).
  **Direction:** operator runs `npm run slo:ingest --render-logs` (needs
  `RENDER_API_KEY` + `RENDER_SERVICE_ID` + ownerId) or `--cloudflare` (needs
  `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ZONE_ID`, note `--allow-empty`; adaptive
  groups have no p95 latency — it stays unknown rather than guessed), or
  `--file=<access-log export>` (records with `latencyMs`, `status`, `timestamp`,
  cutoff `--days`). The **30-day window still requires 30 days of production
  traffic and time**; a local `npm run benchmark --capacity` run is real but a
  **short, labelled** window (`partialWindow`), never a certified month. A clean
  shop with near-zero traffic cannot manufacture availability either.
- **Availability 92.64% / error rate 7.36%.** `slo-ingest` honestly computes
  `(all - 5xx)/all` from edge logs; `unknownStatus` records are NOT counted as
  failures, they make it `unknown`. Not a code bug. **Direction:** capacity
  evidence from Batch 2 + this honest measurement is what justifies
  **scalability/paid tier**. `fly.toml min_machines_running = 0`,
  `auto_stop_machines = suspend`, `cpu_kind = shared`, `cpus = 1`,
  `memory_mb = 256`, shared Supabase free tier, local email outbox
  (`RESEND_API_KEY` unset → `data/outbox`, no customer email), no autoscale.
  Free-tier **spread** already exists (3 origins + Cloudflare + `capacity.json`).
  **Direction (ops, not code here):** reduce cold starts (e.g. keep one machine
  warm; owner decision on Fly free quota), `npm run benchmark:capacity` to find
  saturation, `npm run ops:catalog:apply`, **`npm run ops:catalog:apply` sync
  repo↔live** (no `.env` here → live catalogue parity cannot be applied),
  `RESEND_API_KEY`, `BRAND_LEGAL_ENTITY`, `SPONSOR_*`, `CHROME_PATH`, restore
  Cloudflare Bot Fight/WAF (`StorageType.persistent is deprecated` from
  `cdn-cgi/challenge-platform`, not repo code, see RCA 2026-11-20). When paid:
  `capacity.json` `tier:"paid"` + `enabled:true` + Redis/queue credentials;
  `lockProvider → redis`; autoscale `minMachines/maxMachines`. **Code is ready;
  activation is an operator action.**
- **Self-certifying metric stays banned.** `defect-escape` `status:unknown`;
  **CFR** is explicitly a commit-prefix proxy, not a production-incident count
  (RCA 2026-11-16); SPC needs ~25 samples. **Direction:** redefine CFR from a
  production-incident source (GitHub `change-failure`/`rollback` labels +
  `docs/rca` + `metrics-postmortem`), keep escape from real `escaped` issues.
- **SPC** control limits invalid until ~25 consecutive daily snapshots
  (`MIN_SAMPLE = 25`); needs `metrics-trends` time, not code.
- **Backup/restore** `npm run backup:drill` + monthly schedule + real off-site
  storage; `docs/RUNBOOK.md`. (Already built; execution is operator duty.)

### L5 roadmap 2.4 specifically (repo's own wording)
**Added on 2026-12-03** (`docs/CHANGE-PLAN-2026-12-03-L5-CI-SECURITY.md`):
`.github/workflows/codeql.yml` (CodeQL `javascript-typescript`, least
privilege), `.github/workflows/secret-scanning.yml` (`gitleaks`, full history),
`.github/dependabot.yml` (npm + github-actions, weekly). No runtime dependency;
`npm run workflow` PASS (11 workflows); all gates green. **Prior gap closed.**
Previously `audit`/`test` only checked no-secrets in `render.yaml`.
**Still not satisfied / operator:** branch protection + **required checks** on
`main` (roadmap 2.6) and GitHub-native **Secret Scanning + Push Protection**
are GitHub org/repo settings, not repo content; the workflows cannot be
executed in this offline workspace (verified via `npm run workflow` + matching
conventions; they run on next push). **This is distinct from the objective's
"code-fixable / non-code-fixable split (2.4)", which has no literal repo table
(see note above).**

### Product / customer acquisition
- **SEO code fixed** (Batch 1) removes mid-word titles/descriptions, keeps GMC
  data clean, links the guide from `/`. But **rankings** need **Google Search
  Console** (`sitemap` submit, request re-validation, confirm canonical, watch
  "Trang trùng lặp", "Không tìm thấy trang", `/?buy=` nofollow, `rel=sponsored`,
  `docs/MERCHANT-CENTER-MISREPRESENTATION-REMEDIATION.md`), **time**, and
  **backlinks/authority**. No metadata change forces a top-10. Positions can
  only be verified in GSC; off-Google evidence (DuckDuckGo/Bing) is weak.
  **Direction:** owner connects GSC + GMC, syncs catalogue, gains niche
  backlinks (Spark guide, dev-tool content), then measures. Code cannot rank.
- **Customer acquisition / ad revenue.** Sponsor slot is ready; **empty in
  production → currently zero revenue**; realistic first-party sponsor estimate
  ~0.5–3M VND/month **only after** meaningful niche traffic; AdSense not
  justified. **Direction:** acquire niche traffic first (Spark SEO + free
  download lead capture + legal sponsor contracts/tax/invoicing), then sell the
  labelled slot; optionally **Search ads** to `/free` + product pages (not GMC).
  Free→paid conversion and sponsor sales are business actions. `docs/QUALITY-
  L4-L5-BACKLOG.md`, `docs/DISCOVERABILITY-L5-PLAN.md`.
- **Spark advertisement restriction.** A sponsored ad on a free page is not
  illegal; existing format is low-risk. **Direction:** disclosure + truthful
  claims + sponsor eligibility + contract/invoice/tax + **never let sponsorship
  affect PASS/FAIL**. Vietnamese ad rules/landing consistency are legal review,
  not code. Free Spark: Search ads to landing, not a GMC product.

## 4. Honest L5 verdict

**Not a certified CMMI Level 5.** The repo's own `docs/CMMI-L5-ROADMAP.md`
says Level 5 is "nền đã dựng, chưa có chu kỳ đo lường"; prior audit rated it
Level 4 approaching 5. This session removes concrete code gaps (word-safe SEO,
Spark metadata, crawlable guide, live p95 instrumentation, capacity test,
Lighthouse note crash) and makes previously-"unknown" metrics *measurable*, but
**real evidence still needs production time, credentials, and operator actions**.
Several items are correctly `unknown`, not forced green. The wording mismatch
between the requested "L5 table 2.3 / split 2.4" and this repo's roadmap is
stated, not papered over.
