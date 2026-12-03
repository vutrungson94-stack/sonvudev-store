# Change plan — 2026-12-03 — Live p95 instrumentation and capacity testing

rev: 1 — initial plan. Baseline on the tree with batch 1 already applied:
`npm run lint` PASS 280 files, `npm run audit` 35 groups / 0 issues,
`npm test` PASS 856/856 (130 files), `npm run case`, `npm run workflow` and
`npm run build` PASS (batch 1 verification).

```yaml
task: "Give the running shop a real, honest p95 from the requests it actually serves, and turn the existing benchmark into a capacity test that can show where the free tier saturates"

scope:
  - file: src/lib/latency.mjs
    region: "new dependency-free bounded request-latency recorder (ring buffer, percentiles, summary)"
  - file: src/app.js
    region: "record duration in the existing res.on('finish') middleware; expose a labelled liveLatency block on /api/status"
  - file: scripts/lib/benchmark.mjs
    region: "new shared pure helpers: percentile, round, analyzeCapacity (mirrors scripts/lib/slo.mjs)"
  - file: scripts/benchmark.mjs
    region: "import the shared helpers; add --capacity/--levels concurrency ramp; write build-reports/capacity-baseline.json; default behaviour unchanged"
  - file: test/live-latency.test.js
    region: "recorder percentiles, ring-buffer bound, probe exclusion, /api/status integration"
  - file: test/benchmark.test.js
    region: "percentile/round/analyzeCapacity pure tests"
  - file: docs/CHANGE-PLAN-2026-12-03-LIVE-P95-CAPACITY.md
    region: "this plan"

why: |
  /api/status reports latencyP95 from a committed 30-day evidence file. No
  evidence file exists in this workspace and the Render/Cloudflare sources need
  credentials the owner has not supplied, so the live field stays null/unknown.
  The server already computes the real duration of every request in its access
  log middleware, but throws that number away after printing it. Recording a
  bounded sample of those real durations gives the running instance an honest
  p95 with no credentials and no fabricated number.

  The honesty rules in AGENTS.md and scripts/lib/slo.mjs forbid a synthetic
  probe and a hand-edited number. This change does neither: it measures real
  requests the instance served, excludes the health/status probes (the same
  exclusion slo-ingest --render-logs already documents), keeps a bounded window
  labelled "since process start", and keeps it SEPARATE from the 30-day SLO
  field so a short local window can never be read as a certified month.

  Separately, benchmark.mjs already produces real p50/p95/p99/rps samples but
  only at one fixed concurrency, so it cannot answer "how much load does one
  shared 1 CPU / 256 MB free-tier instance take before p95 breaks the 400 ms
  target?" A concurrency ramp with a saturation verdict answers that question
  and writes a report an operator can attach to the capacity evidence.

invariants_checked:
  no_fabricated_metric: "values come only from process.hrtime durations of real finished requests; there is no constant, no fallback number, no self-certifying 100"
  separate_from_slo: "liveLatency is a new /api/status field; slo.latencyP95 and metrics-slo.json are untouched; a short window is never presented as a 30-day measurement"
  bounded: "ring buffer is capped; recording is O(1) and does not grow without limit on a 256 MB VM"
  probe_exclusion: "/api/health and /api/status are excluded — they are the monitor, not buyer traffic — matching slo-ingest --render-logs"
  no_secret_leak: "the recorder stores only ms + timestamp, never headers, ids, tokens or paths in the status payload"
  no_new_dependency: "pure Node built-ins only; no package added"
  default_unchanged: "benchmark.mjs without --capacity writes the same perf-baseline.json as before"
  i18n: "no UI/translation key added; the live value is exposed in JSON with English labels and documented for a later UI pass"

tests:
  added:
    - "live-latency.test.js: percentile on known samples, p95/p99, ring-buffer eviction, probe paths excluded, summary window/sample count"
    - "live-latency.test.js: /api/status exposes liveLatency built from real requests (after generating traffic)"
    - "benchmark.test.js: percentile/round edge cases; analyzeCapacity detects the first saturating level; reports no saturation honestly when none is seen"
  changed: "none (source-shape assertions, if any, will be widened only if they fail on a correct implementation)"

risk:
  wrong_behavior: "the recorder counts monitor probes and reports a flattering p95, or the capacity verdict calls a healthy ramp saturated"
  detection: "exclusion test, known-sample percentile test, and a saturation test with a synthetic level series"
  rollback: "git revert the batch commit; app.js changes are one middleware call and one status field"

verified:
  - cmd: npm run lint; npm run audit; npm run case; npm run workflow
    result: "PASS — lint 284 files, audit 35 groups / 0 issues, case 460 refs, workflow 9 files"
  - cmd: npm test
    result: "PASS — 871/871 (132 files), up from the 856 baseline; 15 new assertions cover live p95 and capacity analysis"
  - cmd: npm run build
    result: "PASS — 89 required files, 284 JS files, 240 deploy files packaged into publish-output/node"
  - cmd: "live smoke: npm start on :3100, 5 GET /api/products, then GET /api/status"
    result: "PASS — liveLatency { samples: 5, p50Ms: 0.6, p95Ms: 3.4, p99Ms: 3.4, maxMs: 3.4,
      window: 'since process start', excluded: ['/api/health','/api/status'] }; real durations only"
  - cmd: "node scripts/benchmark.mjs --capacity --base-url http://127.0.0.1:3100 --requests 20 --warmup 3 --levels 1,2,4,8 --target-ms 400"
    result: "PASS — measured all four levels with 0 errors; verdict 'headroom'. An earlier draft called a
      1.5 -> 4.2 ms change a 'plateau'; analyzeCapacity now also requires material, still-climbing latency
      so a micro-benchmark cannot advise buying a bigger VM."
  - note: |
      env-contract.test.js requires every test file to reference helpers/env.mjs. The new pure
      benchmark.test.js was added with that import in the same change; the gate was not weakened.

non_code_gaps_recorded:
  - "A certified 30-day p95 still requires production edge/app logs and credentials (RENDER_API_KEY/RENDER_SERVICE_ID or Cloudflare token); run npm run slo:ingest --render-logs on the owner's machine."
  - "Availability 92.64% and error rate 7.36% are infra/capacity facts (shared free tier, min_machines_running=0, Render free spin-down), not bugs a patch removes; the capacity report is the evidence that justifies a paid tier or autoscale."
  - "The status page UI still shows only the 30-day SLO p95; rendering liveLatency needs translated labels across all locales and is a separate, later change."
```
