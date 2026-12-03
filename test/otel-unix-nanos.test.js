import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
// Shared shop environment first, like every other test file.
import './helpers/env.mjs';

process.env.NODE_ENV = 'test';
process.env.OTEL_SERVICE_NAME = 'store';
process.env.OTEL_TRACES_PATH = '/v1/traces';
process.env.OTEL_BATCH_SIZE = '1';
process.env.OTEL_FLUSH_MS = '60000';
delete process.env.OTEL_EXPORTER_OTLP_HEADERS;
delete process.env.OTEL_EXPORTER_OTLP_PROTOCOL;

const otel = await import('../src/otel.js');
const { createApp } = await import('../src/app.js');

const received = [];
const collector = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    received.push({ url: req.url, body: Buffer.concat(chunks).toString('utf8') });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end('{}');
  });
});
await new Promise((resolve) => collector.listen(0, '127.0.0.1', resolve));
const collectorBase = `http://127.0.0.1:${collector.address().port}`;

let appServer;
test.before(async () => {
  const app = await createApp();
  appServer = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = collectorBase;
});

test.after(async () => {
  otel.resetOtel();
  delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  if (appServer) await new Promise((resolve) => appServer.close(resolve));
  await new Promise((resolve) => collector.close(resolve));
});

// The bug: src/app.js used process.hrtime.bigint() for OTLP timestamps.
// hrtime is nanoseconds since an arbitrary origin, NOT Unix epoch. otel.exported
// can be >0 and lastError null (collector returns 200) while Grafana can't find
// production traces because startTimeUnixNano/endTimeUnixNano are invalid.
// This test proves a REAL request produces Unix epoch nanosecond timestamps.
test('OTLP production span uses Unix epoch nanoseconds (not hrtime), service.name=store, name=GET ...', async () => {
  otel.resetOtel();
  received.length = 0;

  const appBase = `http://127.0.0.1:${appServer.address().port}`;
  const beforeMs = Date.now();
  const res = await fetch(appBase + '/', { headers: { accept: 'text/html' } });
  await res.arrayBuffer();
  await otel.flushOtel();
  const afterMs = Date.now();

  assert.ok(received.length >= 1, 'collector received an OTLP batch');
  assert.equal(received[0].url, '/v1/traces');

  const payload = JSON.parse(received[0].body);
  const resourceSpans = payload.resourceSpans[0];

  // service.name = store
  const svc = resourceSpans.resource.attributes.find((a) => a.key === 'service.name');
  assert.equal(svc?.value?.stringValue, 'store', 'service.name=store');

  // find the production request span (not my manual grafana-live-test, not probe noise)
  const spans = resourceSpans.scopeSpans[0].spans;
  const span = spans.find((s) => s.name === 'GET /') || spans[0];
  assert.ok(span, 'a span exists');
  assert.notEqual(span.name, 'grafana-live-test', 'production span, not my manual test');
  assert.match(span.name, /^GET /, 'name = GET <path>');

  // timestamps: numeric strings
  assert.equal(typeof span.startTimeUnixNano, 'string');
  assert.equal(typeof span.endTimeUnixNano, 'string');
  assert.match(span.startTimeUnixNano, /^[0-9]+$/, 'startTimeUnixNano numeric');
  assert.match(span.endTimeUnixNano, /^[0-9]+$/, 'endTimeUnixNano numeric');

  const startNs = BigInt(span.startTimeUnixNano);
  const endNs = BigInt(span.endTimeUnixNano);

  // Unix epoch nanos in 2026 are ~1.7e18; hrtime/uptime nanos are far smaller.
  assert.ok(startNs > 1_000_000_000_000_000n, 'startTimeUnixNano is Unix epoch ns, not hrtime');
  assert.ok(endNs > 1_000_000_000_000_000n, 'endTimeUnixNano is Unix epoch ns, not hrtime');

  // ordering + sane duration
  assert.ok(startNs <= endNs, 'start <= end');
  assert.ok(endNs - startNs < 10_000_000_000n, 'duration < 10s in ns');

  // within wall-clock window of the real request (+ small slack), NOT process uptime
  const SLACK_NS = 5_000_000_000n; // 5s
  const beforeNs = BigInt(beforeMs) * 1_000_000n;
  const afterNs = BigInt(afterMs) * 1_000_000n;
  assert.ok(startNs >= beforeNs - SLACK_NS, `startTimeUnixNano ~ Date.now (got ${startNs}, before ${beforeNs})`);
  assert.ok(startNs <= afterNs + SLACK_NS, `startTimeUnixNano ~ Date.now (got ${startNs}, after ${afterNs})`);
  assert.ok(endNs >= beforeNs - SLACK_NS, 'endTimeUnixNano ~ Date.now');
  assert.ok(endNs <= afterNs + SLACK_NS, 'endTimeUnixNano ~ Date.now');

  // OTEL transport unchanged
  assert.equal(received[0].url, '/v1/traces');
});
