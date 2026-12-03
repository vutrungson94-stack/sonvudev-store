# Change Plan — trace every request: register the log/OTEL middleware before page routes

rev: 1 — initial plan for the middleware-order fix.

```yaml
task: "Register the request-log/OTEL middleware before page routes so GET / and /en/ produce spans too"

scope:
  - file: src/app.js
    region: "app.use((req, res, next) => { ... }) that sets X-Request-Id/X-Trace-Id and exports an OTLP span — move from after the sitemap route to before redirectRootLangToEnglish"

why: |
  test/otel-unix-nanos.test.js failed (873/874 in npm test baseline): a real GET /
  reached the server with 200 but the mock OTLP collector received 0 batches,
  otelStats showed queued=0/exported=0/batches=0/failed=0/lastError=null/enabled=true,
  and the response had no X-Trace-Id. The page routes at src/app.js:678-698
  (for example GET /) are registered BEFORE the logger/OTEL middleware at
  src/app.js:1018. sendPage() sends the response and never calls next(), so the
  middleware never runs for storefront pages: no access log line, no X-Request-Id,
  no X-Trace-Id and no span. API routes registered after the middleware are traced
  correctly (verified locally: /api/products, /api/health, /api/status and 404 all
  produced one OTLP batch with Unix-epoch-ns timestamps); production /api/products
  returns X-Trace-Id on commit eb295b1. The timestamp fix itself is correct; the
  regression test exposed a separate ordering defect.

invariants_checked:
  - "routing: no route is added/removed; only middleware registration order changes"
  - "i18n: redirectRootLangToEnglish and every localized route stay registered and keep their order relative to each other"
  - "security CSP/headers: unchanged; the moved middleware only adds X-Request-Id/X-Trace-Id earlier"
  - "observability: one access log line and one span per served request, with X-Request-Id/X-Trace-Id on responses"
  - "metrics: recordLatency still sees the same req.path; no self-certifying metric added"
  - "tests: no test weakened, skipped or changed"

tests:
  existing: "test/otel-unix-nanos.test.js (currently red at baseline), test/otel.test.js, test/observability.test.js, test/live-latency.test.js — all pass after the move"
  added: "none — the committed regression test already covers GET /"
  changed: "none"

risk:
  wrong_behavior: "page responses lose their request id / trace id, log lines double, or a proxy-supplied X-Request-Id is ignored"
  detection: "npm test (full suite), focused OTEL/observability tests, plus a local request to / and /api/products asserting X-Trace-Id and a collector POST"

verified:
  - cmd: "npm test (baseline, before edit)"
    result: "FAIL — 873/874; otel-unix-nanos.test.js:63 collector received an OTLP batch"
  - cmd: "node --test test/otel-unix-nanos.test.js test/otel.test.js test/observability.test.js test/live-latency.test.js"
    result: "PASS — 21/21"
  - cmd: npm test
    result: "PASS — 874/874, 134 file test, exit 0"
  - cmd: npm run lint
    result: "PASS — 287 JavaScript files"
  - cmd: npm run audit
    result: "PASS — 35 nhóm, 0 vấn đề"
  - cmd: npm run case
    result: "PASS — 464 refs trong 302 file"
  - cmd: npm run workflow
    result: "PASS — 11 workflow"
  - cmd: npm run build
    result: "PASS — 89 required files, metrics/provenance green, 241 deploy files"
  - cmd: "local mock collector: GET / then flushOtel"
    result: "PASS — 1 POST /v1/traces, span name 'GET /', Unix-epoch-ns timestamps, X-Trace-Id on response"
```
