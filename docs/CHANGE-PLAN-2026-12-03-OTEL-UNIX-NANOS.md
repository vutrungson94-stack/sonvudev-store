# Change Plan — OTEL spans: Unix epoch nanoseconds, not process-monotonic hrtime

task: Fix OpenTelemetry span timestamps in `src/app.js` so Grafana can find production traces.

## scope
- file: src/app.js
  region: request timing middleware `app.use((req,res,next)=>{...})`:
    - `const startedAt = process.hrtime.bigint();` kept for duration `ms`.
    - add `const startedWallMs = Date.now();` (Unix ms at request start).
    - `exportSpan(...)`: `startTimeUnixNano` / `endTimeUnixNano`.
- new test: test/otel-unix-nanos.test.js

## why
Production `/api/health`.`otel` showed `enabled=true`, `exported>0`, `failed=0`, `lastError=null` (e.g. `exported=165`, `batches=86`, `commit=3a2f1af`), app `POST /v1/traces` got Grafana `200 OK`/`partialSuccess`, `service.name=store`, `name="GET /..."`, `OTEL_EXPORTER_OTLP_PROTOCOL` removed, no `%20`, no secret leak — but Grafana `{resource.service.name="store" && name!="grafana-live-test"}` returned no traces. A manually sent `grafana-live-test` with `startTimeUnixNano=Date.now()*1_000_000` + `endTimeUnixNano` Unix-ns appeared; production spans did not.

Root cause (`src/app.js`, request `res.on("finish")`):
- `const startedAt = process.hrtime.bigint();`
- `startTimeUnixNano: String(startedAt)`
- `endTimeUnixNano: String(process.hrtime.bigint())`

`process.hrtime.bigint()` is nanoseconds since an arbitrary origin (system/process reference), NOT Unix epoch. OTLP `startTimeUnixNano`/`endTimeUnixNano` require nanoseconds since Unix epoch (1970-01-01). Grafana stores/can't query spans with invalid times → no production traces. `otel.exported` only means collector POST `200`, not correct indexing.

Fix uses `Date.now()` (Unix ms) → `BigInt(ms) * 1_000_000n`, `process.hrtime.bigint()` retained ONLY for `ms` duration + `startedAt`. Not `process.timeOrigin`; simpler + robust.

## invariants_checked
- src/app.js routing / `/` + `/en/` + otel span: unchanged; only `startTimeUnixNano`/`endTimeUnixNano`.
- `process.hrtime.bigint()` `ms` + `recordLatency` + liveLatency: unchanged (separate from `slo.latencyP95`).
- `exportSpan` signature + `src/otel.js` OTLP `content-type=application/json`, header parsing, `service.name`, `name`, `traceId`, `spanId`, `attributes`, batch/flush, `otelStats`, `lastError`: unchanged.
- `OTEL_EXPORTER_OTLP_PROTOCOL`: app still ignores; recommend removing; app sends JSON + Grafana accepts.
- No `OTEL_EXPORTER_OTLP_HEADERS`/secret change; no committed secrets; `.env` untouched.
- No new dependency; no new module; reuse `src/otel.js`.
- No test weakened; existing `test/otel.test.js`, `test/live-latency.test.js`, etc. unchanged.

## tests
existing: test/otel.test.js (OTLP batching/header/`service.name`/`lastError`), test/live-latency.test.js, test/otel unchanged.
added: test/otel-unix-nanos.test.js — boots `createApp`, mock OTLP collector, real `GET /` + `flushOtel`, asserts:
  - `service.name=store`, `name="GET /"`
  - `startTimeUnixNano`/`endTimeUnixNano` numeric strings, `>=1e15`, `start<=end`, `end-start` small
  - `startTimeUnixNano >= Date.now-before*1e6`, `endTimeUnixNano <= Date.now-after*1e6 + slack` (Unix epoch, NOT hrtime)
  - production span name `!= grafana-live-test`, `name` `GET /...`
changed: none

## risk
wrong_behavior: timestamps still wrong / Grafana no traces; or break `ms`/`liveLatency`; or break existing OTEL tests.
detection: new test + `npm test`; `npm run lint`/`audit`/`case`/`workflow`; `npm run build`; `_Build`/`_Sync`. Production recheck `/api/health`.`otel` + Grafana `{resource.service.name="store" && name!="grafana-live-test"}` after `_Sync` + `render:sync:apply` + traffic. Local OTLP `200` already verified; production `otel.lastError=null`+`exported` already verified pre-fix; post-fix production Grafana not verifiable here (no Render/Grafana access, no secrets printed).

## verified
- baseline `npm run lint` PASS (286); `npm run audit` PASS 35/0; `npm run case` PASS 463; `npm run workflow` PASS 11; `npm test` 873/873; `npm run build` PASS; HEAD `3a2f1af1`.
- pre-fix production `/api/health`.`otel` (admin owner): `enabled=true`,`exported=165`,`failed=0`,`dropped=0`,`lastError=null`,`batches=86`,`queued=165`,`queue=0`,`commit=3a2f1af`.
- pre-fix local real Grafana test span `grafana-live-test` `startTimeUnixNano=Date.now()*1e6` → `200 OK`,`partialSuccess`, token not echoed; `grafana-live-test` appeared.
- Grafana query `{resource.service.name="store" && name!="grafana-live-test"}` empty pre-fix. 

## current_status_2026-12-03
- User requested stop today: no further OTEL debugging. Docs updated, then `_Sync`.
- Code change applied in `src/app.js`: `startedAt = process.hrtime.bigint()` retained only for `ms`; `startedWallMs = Date.now()`; `startTimeUnixNano=String(BigInt(startedWallMs)*1_000_000n)`; `endTimeUnixNano=String(BigInt(Date.now())*1_000_000n)`. `src/otel.js` unchanged; `recordLatency`/liveLatency unchanged; no secrets; no `OTEL_EXPORTER_OTLP_PROTOCOL`; no test weakened.
- Regression test added: `test/otel-unix-nanos.test.js`. Latest focused run `node --test test/otel-unix-nanos.test.js` FAILS `collector received an OTLP batch` (`received=0`; `otelStats queued=0/exported=0/batches=0/failed=0/lastError=null/enabled=true`). Do not claim OTEL fixed. Root cause of test no-POST not proven; app production pre-fix `otel` was green and real Grafana manual test was green; production post-fix Grafana not verified.
- Temporary instrumentation removed; no `OTEL_DEBUG` remains.
- Prior gate output after edit reported lint/audit/case/workflow/npm test/build green, but latest focused test fails; `_Sync` result pending. `_Sync` not used to push a claim of completion. No production recheck, no Render sync, no `render:sync:apply`, no Grafana query after fix, no secrets printed.
