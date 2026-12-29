import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// Môi trường dùng chung cho mọi test file — phải import trước src/.
import './helpers/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Isolate DATA_DIR so scan không đụng vào data/ thật của repo.
process.env.DATA_DIR = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-security-data-'));

async function makeFixture(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-security-'));
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(dir, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf8');
  }
  return dir;
}

test('security-scan phát hiện hardcoded secret trong source (fixture)', async () => {
  const dir = await makeFixture({
    'src/app.js': 'const API_KEY = "test-fixture-api-key-12345678";\nexport const x = 1;',
  });
  const { runScan } = await import('../scripts/security-scan.mjs');
  const findings = await runScan(dir);
  const hardcoded = findings.filter((f) => f.check === 'hardcodedSecret');
  assert.ok(hardcoded.length > 0, 'Phát hiện hardcoded secret trong fixture');
});

test('security-scan trả về mảng findings có cấu trúc đúng (repo thật)', async () => {
  const { runScan } = await import('../scripts/security-scan.mjs');
  const findings = await runScan();
  assert.ok(Array.isArray(findings));
  for (const f of findings) {
    assert.ok(f.id, 'finding phải có id');
    assert.ok(f.check, 'finding phải có check');
    assert.ok(['P1','P2','P3','P4'].includes(f.severity), `severity phải là P1-P4, có: ${f.severity}`);
    assert.ok(f.file, 'finding phải có file');
    assert.ok(f.detail, 'finding phải có detail');
    assert.ok(typeof f.autoFixable === 'boolean', 'finding phải có autoFixable boolean');
  }
});

test('security-scan không false-positive trên mã đã sạch (negative control)', async () => {
  const dir = await makeFixture({
    'src/app.js': `import { createRateLimiter } from './rate-limit.js';
const limiter = createRateLimiter();
app.post('/api/checkout', limiter, (req, res) => { res.json({ ok: true }); });
const token = process.env.ADMIN_API_TOKEN;`,
    'cloudflare/r2-cors.json': JSON.stringify(['https://shop.example']),
  });
  const { runScan } = await import('../scripts/security-scan.mjs');
  const findings = await runScan(dir);
  assert.ok(Array.isArray(findings));
  const p1 = findings.filter((f) => f.severity === 'P1' && f.check === 'hardcodedSecret');
  assert.equal(p1.length, 0, 'Không false-positive hardcodedSecret trên mã đã sạch');
});

test('mapSeverity trong ai-analyze đúng theo SLA.md', async () => {
  const { mapSeverity } = await import('../scripts/security-ai-analyze.mjs');
  assert.equal(mapSeverity('critical'), 'P1');
  assert.equal(mapSeverity('high'), 'P2');
  assert.equal(mapSeverity('moderate'), 'P3');
  assert.equal(mapSeverity('low'), 'P4');
  assert.equal(mapSeverity('P1'), 'P1');
  assert.equal(mapSeverity('unknown'), 'P3'); // fallback
});
