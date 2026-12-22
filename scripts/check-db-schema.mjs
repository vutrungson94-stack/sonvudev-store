// Keeps the code's database field contract honest against the real Supabase
// schema.
//
// Why this exists: on 22/12 three fields broke in the same silent way. The
// order object carried `lang` and the orders table had no such column, so every
// live checkout failed from 03/11 while every gate stayed green - the test
// store is JSON and has no columns to violate. `item_group_id` and
// `license_code` were the same story on the product/order side. A local test
// can never see this; only a comparison with the real schema can.
//
//   node scripts/check-db-schema.mjs                # offline: code literals vs snapshot
//   node scripts/check-db-schema.mjs --via-admin    # CI: snapshot vs live schema (admin token)
//   node scripts/check-db-schema.mjs --refresh      # rewrite the snapshot from live (needs Supabase env)
//
// The snapshot (docs/db-schema.json) is the reviewed contract; --refresh is the
// only way it changes, and a diff in it is exactly "the database changed".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const snapshotPath = path.join(root, 'docs', 'db-schema.json');
const storePath = path.join(root, 'src', 'store.js');
const args = process.argv.slice(2);
const TABLES = ['orders', 'products'];

const readSnapshot = () => JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
const problems = [];
const fail = (message) => problems.push(message);

async function liveFromAdmin() {
  const base = String(process.env.APP_URL || '').replace(/\/$/, '');
  const token = String(process.env.ADMIN_API_TOKEN || '');
  if (!base || !token) throw new Error('--via-admin cần APP_URL và ADMIN_API_TOKEN');
  const res = await fetch(`${base}/api/admin/db-schema`, { headers: { 'x-admin-token': token } });
  if (!res.ok) throw new Error(`/api/admin/db-schema HTTP ${res.status}`);
  const body = await res.json();
  const tables = {};
  for (const name of TABLES) tables[name] = [...(body.tables?.[name] || [])].sort();
  return tables;
}

function compare(label, expected, actual) {
  for (const table of TABLES) {
    const want = expected[table] || [];
    const got = actual[table] || [];
    const missing = want.filter((c) => !got.includes(c));
    const extra = got.filter((c) => !want.includes(c));
    if (missing.length) fail(`${label} ${table}: database thiếu cột mà code/snapshot dùng: ${missing.join(', ')}`);
    if (extra.length) fail(`${label} ${table}: snapshot thiếu cột đang có trong database: ${extra.join(', ')} (chạy --refresh)`);
  }
}

// Offline half: every snake_case column literal the mappers mention, and the
// explicit select lists, must exist in the snapshot.
function checkCodeLiterals(snapshot) {
  const source = fs.readFileSync(storePath, 'utf8');
  for (const fn of ['fromOrder', 'toOrder', 'fromProduct', 'toProduct']) {
    const start = source.indexOf(`const ${fn} =`);
    if (start < 0) { fail(`không tìm thấy ${fn} trong store.js`); continue; }
    const end = source.indexOf('\n', start);
    const body = source.slice(start, end);
    const table = fn.toLowerCase().includes('order') ? 'orders' : 'products';
    for (const m of body.matchAll(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g)) {
      if (!snapshot.tables[table].includes(m[1])) fail(`store.js ${fn} nhắc cột '${m[1]}' không có trong snapshot ${table} (và chưa chắc có trong DB)`);
    }
  }
  for (const m of source.matchAll(/select=([a-z_]+(?:,[a-z_]+)+)/g)) {
    const table = m[0].includes('product') ? 'products' : 'orders';
    for (const col of m[1].split(',')) {
      if (!snapshot.tables[table].includes(col)) fail(`select ${table} đọc cột '${col}' không có trong snapshot`);
    }
  }
  const selectList = source.match(/const columns = "([a-z_,]+)"/);
  if (selectList) for (const col of selectList[1].split(',')) {
    if (!snapshot.tables.orders.includes(col)) fail(`listOrders select cột '${col}' không có trong snapshot orders`);
  }
}

if (args.includes('--refresh')) {
  // The service-role header is built by its single owner (src/supabase-http.js),
  // never here; that module reads .env itself.
  let doc;
  try {
    const { supabaseRequest } = await import('../src/supabase-http.js');
    doc = await supabaseRequest('');
  } catch (error) {
    console.error(`--refresh cần SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY trong môi trường/.env: ${error.message}`);
    process.exit(2);
  }
  const tables = {};
  for (const name of TABLES) {
    const props = doc?.definitions?.[name]?.properties;
    if (!props) { console.error(`bảng ${name} không có trong schema live`); process.exit(2); }
    tables[name] = Object.keys(props).sort();
  }
  fs.writeFileSync(snapshotPath, `${JSON.stringify({ generatedAtUtc: new Date().toISOString(), source: 'Supabase PostgREST OpenAPI (GET /rest/v1/)', tables }, null, 2)}\n`);
  console.log(`[schema] đã ghi ${snapshotPath}: ${TABLES.map((t) => `${t}=${tables[t].length}`).join(' ')} cột`);
  process.exit(0);
}

let snapshot;
try { snapshot = readSnapshot(); } catch (error) { console.error(`[schema] không đọc được ${snapshotPath}: ${error.message}`); process.exit(2); }

checkCodeLiterals(snapshot);

if (args.includes('--via-admin')) {
  try { compare('live', snapshot.tables, await liveFromAdmin()); }
  catch (error) { fail(`không đối chiếu được schema live: ${error.message}`); }
}

if (problems.length) {
  console.error('[schema] FAIL:');
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log(`[schema] OK: code khớp snapshot${args.includes('--via-admin') ? ' và snapshot khớp database live' : ''} (orders=${snapshot.tables.orders.length}, products=${snapshot.tables.products.length})`);
