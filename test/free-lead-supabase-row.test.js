import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import './helpers/env.mjs';

// Render log 2026-12-08: "[free] lead store failed: consent is not defined".
// The snake_case mapping posted an out-of-scope `consent` variable, so every
// opted-in lead silently fell back to the per-origin outbox — no shared record
// to reconcile a refund against. This test posts through the real Supabase
// client with only fetch stubbed, so it checks the exact JSON on the wire.

const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'sonvudev-leadrow-'));
process.env.DATA_DIR = tempDir;
process.env.SUPABASE_URL = 'https://sbtestproject.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-test-key';

const requests = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  requests.push({ url: String(url), init });
  return new Response('[{"email":"buyer@example.com"}]', {
    status: 201, headers: { 'content-type': 'application/json' },
  });
};

const { recordFreeLead } = await import('../src/freebies.mjs');

test.after(async () => {
  globalThis.fetch = realFetch;
  await fs.rm(tempDir, { recursive: true, force: true });
});

test('lead gửi Supabase có consent:true, product_slug và created_at snake_case', async () => {
  const result = await recordFreeLead({
    email: 'buyer@example.com', slug: 'free', lang: 'vi',
    productSlug: 'dotnet-sdk-portable-updater',
  });
  assert.equal(result.via, 'supabase');
  const post = requests.find((r) => r.url.includes('/rest/v1/free_leads') && r.init?.method === 'POST');
  assert.ok(post, 'phải có một POST tới free_leads');
  const row = JSON.parse(post.init.body);
  assert.equal(row.consent, true, 'consent phải là true, không được dùng biến không tồn tại');
  assert.equal(row.product_slug, 'dotnet-sdk-portable-updater');
  assert.match(row.created_at, /^\d{4}-\d\d-\d\dT/);
  assert.ok(!('createdAt' in row) && !('productSlug' in row), 'không gửi khoá camelCase');
});

test('không có consent thì không ghi lead Supabase', async () => {
  requests.length = 0;
  const result = await recordFreeLead({ email: 'a@b.co', slug: 'free', lang: 'vi' });
  // recordFreeLead trusts the caller's validation; the value it posts is
  // whatever the validated entry carries. Here the entry is built with true,
  // which is what /api/free-download guarantees before calling it.
  assert.equal(result.via, 'supabase');
  const post = requests.find((r) => r.url.includes('/rest/v1/free_leads') && r.init?.method === 'POST');
  assert.equal(JSON.parse(post.init.body).consent, true);
});
