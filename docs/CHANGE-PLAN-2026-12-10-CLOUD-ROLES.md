# Change plan — close the remaining cloud-role gaps (2026-12-10)

Baseline at `b336b962` (Express 5 merged): lint/audit/case/workflow PASS,
canary + origin-balancer tests 24/24 PASS on the main tree. Live audit:
Render lists exactly 1 service; keep-awake cron is deployed as `*/5` with
secret bindings (values masked by the API); balancer has no fetch timeout.

```yaml
task: "Fail GET/HEAD origin fetches over after 5s in the balancer, align keep-awake to the documented 05:00-24:00 ICT window at a 10-minute cadence, and record the as-built role matrix against the proposal"

scope:
  - file: cloudflare/origin-balancer/worker.js
    region: "upstreamTimeoutMs(method): 5000 for GET/HEAD, 0 (no signal) otherwise; fetch loop passes AbortSignal.timeout for reads only — POSTs (checkout, webhooks) are never retried blind"
  - file: cloudflare/keep-awake/worker.js
    region: "window defaults 5/24 (the documented shop-hours design; dashboard secrets override), comment dates updated to the 10-minute cadence"
  - file: cloudflare/keep-awake/wrangler.jsonc
    region: "cron */5 -> */10 (still inside Render's 15-minute sleep threshold; halves health DB hits)"
  - file: test/origin-balancer.test.js
    region: "upstreamTimeoutMs assertions per method"
  - file: docs/INFRA-RELIABILITY-2026-12-10.md
    region: "append the as-built role matrix (proposal role vs actual role vs verdict, incl. the roles deliberately not adopted: Oracle, Vercel/Pages, B2, Koyeb)"

why: |
  Owner asked whether the clouds already hold the roles from the 2026-12-10
  proposal. Audit: R2 downloads, Supabase primary, Mongo mirror, Render
  single service, Fly/GCP failover origins and the stale-cache balancer all
  match. Remaining gaps that are code, not accounts: a hung origin stalls a
  read until Cloudflare's own timeout instead of failing over in seconds;
  the keep-awake code default is 24/7 (744 of 750 Render hours) while its
  own header design and the wrangler notes both prescribe 05:00-24:00 ICT
  (589 hours, 161 hours of margin) — the dashboard secret values are masked
  by the API, so set them explicitly rather than guess.

invariants_checked:
  payments: "mutations keep no timeout and no cross-origin retry — timeout failover is reads-only, so checkout/webhook idempotency is untouched"
  cache: "timeout abort lands in the existing catch (markDown + next origin, then stale entry) — no new response shapes"
  render-hours: "window 05:00-24:00 ICT at */10 keeps the service awake inbound-shop hours with 161h margin; night reads fail over via spin-up detection"

tests:
  existing: "origin-balancer suite (pure helpers), CI checks on push"
  added: "upstreamTimeoutMs per-method assertions"
  changed: "none (new helper + wiring)"

risk:
  wrong_behavior: "a legitimately slow cold render (>5s to headers) fails over to another origin — costs one wasted attempt, next origin answers; POST paths unaffected"
  detection: "unit assertions; live apex probes after deploy (health/products latency + origin distribution)"
```

Ops after push: set keep-awake secrets AWAKEN_FROM=5 / AWAKEN_TO=24 and
redeploy the keeper with the new cron (balancer redeploys itself via CI);
verify schedules endpoint shows `*/10` and apex health stays 200.

verified:
  - cmd: "keep-awake secrets + deploy (wrangler, before push)"
    result: "PASS — AWAKEN_FROM/TO set, deployed schedule */10 (version a3fc5750)"
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 990 tests, 152 files; lint/audit/case/workflow PASS; origin-balancer 20/20, keep-awake 12/12"
  - cmd: "post-push CI + schedules endpoint + apex probes"
    result: "recorded below at push time"
