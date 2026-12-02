// Xoay ADMIN_API_TOKEN định kỳ trên Render, không bao giờ khóa admin ra ngoài.
//
// Cách hoạt động (đúng thứ tự này):
//   1. Đọc ADMIN_API_TOKEN cũ (read-only) — cần cho rollback
//   2. PUT /services/{id}/env-vars/ADMIN_API_TOKEN — cập nhật MỘT biến, các biến khác không động tới
//   3. POST deploy để env var có hiệu lực
//   4. Poll GET {APP_URL}/api/admin/products với token mới đến khi trả 200 (tối đa ~10 phút)
//   5. CHỈ KHI đó gửi email token mới cho SUPPORT_EMAIL (qua Resend)
//   6. Lỗi bất kỳ trước bước 5 → rollback về token cũ + redeploy + email cảnh báo
//
// Chạy:
//   npm run rotate:admin-token              # KHÔNG làm gì — chỉ in kế hoạch (an toàn)
//   npm run rotate:admin-token:apply   # xoay thật (cần env vars đầy đủ)
//   node scripts/rotate-admin-token.mjs --apply --bootstrap   # chỉ khi CHƯA có token cũ
//
// Preflight: nếu không đọc được ADMIN_API_TOKEN cũ, script TỪ CHỐI xoay (không có
// rollback thì không được đổi). --bootstrap là opt-in có ý thức: tạo token mới, không có rollback.
//
// Nguyên tắc chống lỗi liên hoàn: script LUÔN an toàn khi gõ sai. Mặc định là
// dry-run, chỉ --apply mới chạm vào Render.
//
// Yêu cầu (GitHub Actions secrets hoặc .env):
//   RENDER_API_KEY, RENDER_SERVICE_ID, RESEND_API_KEY, APP_URL
//   SUPPORT_EMAIL, EMAIL_FROM
import { randomBytes } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, appendFileSync, mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';
import { esc } from '../src/format.js';
import { setFlySecret } from '../src/lib/cloudflare-rotation.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), override: true });
const value = (key, fallback = '') => (process.env[key] || fallback).trim();

const APPLY = process.argv.includes('--apply');
// --bootstrap is the explicit "there is no old token, create one" opt-in. Without
// it the script refuses when ADMIN_API_TOKEN cannot be read back, because a
// rotation with no known previous value cannot be rolled back.
const BOOTSTRAP = process.argv.includes('--bootstrap');
const token = value('RENDER_API_KEY');
const serviceId = value('RENDER_SERVICE_ID');
const resendKey = value('RESEND_API_KEY');
// Domain không được gõ tay vào file nào ngoài config: mọi host lấy từ env.
const appUrlRaw = value('APP_URL');
const appUrl = appUrlRaw.replace(/\/+$/, '');
const supportEmail = value('SUPPORT_EMAIL');
const emailFrom = value('EMAIL_FROM');
const api = 'https://api.render.com/v1';
const adminVarKey = 'ADMIN_API_TOKEN';

// Production has three origins. The same admin token must be present in all
// of them; a token rotated only on Render while APP_URL reaches Fly/GCP is a
// guaranteed 401. Fly secrets are write-only, so we always write the value.
const flyApiToken = value('FLY_API_TOKEN');
const flyAppName = value('FLY_APP_NAME', 'sonvudev-store');
// GCP origin is optional, but if any SSH material is supplied all of it must be.
const gcpSshKey = (process.env.GCP_SSH_KEY || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
const gcpVmIp = value('GCP_VM_IP');
const gcpVmUser = value('GCP_VM_USER');
const gcpEnvFile = value('GCP_ENV_FILE', '/opt/sonvudev/.env');
const gcpDeployScript = value('GCP_DEPLOY_SCRIPT', '/opt/sonvudev/deploy-latest.sh');
const gcpConfigured = Boolean(gcpSshKey || gcpVmIp || gcpVmUser);
const gcpPartial = gcpConfigured && !(gcpSshKey && gcpVmIp && gcpVmUser);

const missing = [];
if (!token) missing.push('RENDER_API_KEY');
if (!serviceId) missing.push('RENDER_SERVICE_ID');
if (!resendKey) missing.push('RESEND_API_KEY');
if (!appUrlRaw) missing.push('APP_URL');
if (!supportEmail) missing.push('SUPPORT_EMAIL');
if (!emailFrom) missing.push('EMAIL_FROM');
if (!flyApiToken) missing.push('FLY_API_TOKEN');
if (!flyAppName) missing.push('FLY_APP_NAME');
if (gcpPartial) missing.push('GCP_SSH_KEY/GCP_VM_IP/GCP_VM_USER');
if (missing.length && APPLY) {
  console.error(`[rotate] Thiếu env vars: ${missing.join(', ')}`);
  process.exit(2);
}

const logLine = (line) => {
  try {
    mkdirSync(path.join(root, 'logs'), { recursive: true });
    appendFileSync(path.join(root, 'logs', 'token-rotations.log'), `${new Date().toISOString()} ${line}\n`);
  } catch { /* log best-effort */ }
  console.log(line);
};

const apiCall = async (method, pathName, body) => {
  const response = await fetch(`${api}/services/${serviceId}${pathName}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status} ${pathName}: ${text.slice(0, 300)}`);
  try { return JSON.parse(text); } catch { return text; }
};

// List env vars, paginated (limit=100 covers 56 today, loop guards growth).
const listEnvVars = async () => {
  const all = [];
  let cursor = null;
  for (let page = 0; page < 10; page += 1) {
    const query = cursor ? `?limit=100&cursor=${encodeURIComponent(cursor)}` : '?limit=100';
    const body = await apiCall('GET', `/env-vars${query}`);
    const items = Array.isArray(body) ? body : [];
    for (const item of items) {
      if (item?.envVar?.key) all.push(item.envVar);
    }
    if (items.length < 100) break;
    cursor = items[items.length - 1]?.cursor || null;
    if (!cursor) break;
  }
  return all;
};

const getAdminToken = async () => {
  const vars = await listEnvVars();
  const entry = vars.find((e) => e.key === adminVarKey);
  return entry ? entry.value : null;
};

const putEnvVar = async (key, nextValue) => {
  // Render's PUT /env-vars/{key} schema is { "value": "..." } (api-docs
  // "Add or update environment variable"). The key belongs in the URL, not the
  // body; sending it as an extra field is not part of the documented schema.
  await apiCall('PUT', `/env-vars/${encodeURIComponent(key)}`, { value: nextValue });
};

const triggerDeploy = async () => {
  await apiCall('POST', '/deploys', {});
};

const setAdminTokenOnFly = async (candidate) => {
  await setFlySecret(fetch, {
    apiToken: flyApiToken,
    appName: flyAppName,
    key: adminVarKey,
    value: candidate,
  });
};

const shellQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

const setAdminTokenOnGcp = (candidate) => {
  if (!gcpConfigured) return;
  const dir = mkdtempSync(path.join(os.tmpdir(), 'svd-gcp-'));
  const keyFile = path.join(dir, 'gcp_ssh');
  try {
    writeFileSync(keyFile, gcpSshKey.endsWith('\n') ? gcpSshKey : gcpSshKey + '\n', 'utf8');
    chmodSync(keyFile, 0o600);
    const remote = [
      'set -eu',
      `ENV_FILE=${shellQuote(gcpEnvFile)}`,
      `TOKEN=${shellQuote(candidate)}`,
      `DEPLOY=${shellQuote(gcpDeployScript)}`,
      'mkdir -p "$(dirname "$ENV_FILE")"',
      'touch "$ENV_FILE"',
      `if grep -q '^ADMIN_API_TOKEN=' "$ENV_FILE"; then sed -i "s|^ADMIN_API_TOKEN=.*|ADMIN_API_TOKEN=$TOKEN|" "$ENV_FILE"; else printf '\\nADMIN_API_TOKEN=%s\\n' "$TOKEN" >> "$ENV_FILE"; fi`,
      'sudo "$DEPLOY"',
      '',
    ].join('\n');
    const result = spawnSync('ssh', [
      '-i', keyFile,
      '-o', 'StrictHostKeyChecking=accept-new',
      `${gcpVmUser}@${gcpVmIp}`,
      'sudo sh -s',
    ], { input: remote, encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`GCP ssh exited ${result.status}: ${String(result.stderr || '').slice(0, 300)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

// One credential, one value, every origin. Rollback uses the same helper.
const applyAdminTokenEverywhere = async (candidate) => {
  await putEnvVar(adminVarKey, candidate);
  await setAdminTokenOnFly(candidate);
  await setAdminTokenOnGcp(candidate);
  await triggerDeploy();
};

const adminWorksWith = async (candidate) => {
  try {
    const response = await fetch(`${appUrl}/api/admin/products`, {
      headers: { 'x-admin-token': candidate, authorization: `Bearer ${candidate}` },
      signal: AbortSignal.timeout(10000),
    });
    return response.status === 200;
  } catch {
    return false;
  }
};

const fingerprint = (tok) => (tok ? `${tok.slice(0, 8)}…${tok.slice(-4)}` : 'n/a');
const dateStr = new Date().toISOString().slice(0, 10);
// esc() from src/format.js is the single HTML escaper: this local copy omitted
// the apostrophe, so a brand/host containing ' could break out of the mail HTML.
const hostOf = () => { try { return new URL(appUrl).host; } catch { return appUrl; } };

const email = {
  success: (newToken) => ({
    subject: `[SonVuDev] Admin API token đã xoay — ${dateStr}`,
    html: `<p>Token admin API của <strong>${esc(hostOf())}</strong> đã được xoay tự động vào <strong>${dateStr}</strong>.</p>
<p>Token mới (chỉ người nhận được email này có):</p>
<p><code style="font-size:16px">${newToken}</code></p>
<p>Token cũ đã bị vô hiệu hóa khi Render redeploy. Nếu bạn dùng token này cho:</p>
<ul>
<li>Admin panel tại <a href="${esc(appUrl)}/admin.html">${esc(hostOf())}/admin.html</a> — nhập token mới khi được hỏi.</li>
<li>Script tại máy của bạn — cập nhật biến trong <code>.env</code>.</li>
</ul>
<p>Nếu bạn không mong đợi xoay này, hoặc token có thể đã lộ, hãy xoay thủ công ngay.</p>`,
  }),
  failure: (error, rollbackNote) => ({
    subject: `[SonVuDev] XOAY TOKEN THẤT BẠI — ${rollbackNote.ok ? 'đã rollback' : 'ROLLBACK THẤT BẠI'} — ${dateStr}`,
    html: `<p>Lần xoay token dự kiến <strong>${dateStr}</strong> đã thất bại với lỗi:</p>
<pre>${String(error).replace(/</g, '&lt;')}</pre>
<p>${rollbackNote.text}</p>
<p>Token mới <strong>không</strong> được áp dụng nếu rollback thành công. Kiểm tra log workflow để biết trạng thái rollback.</p>
<p>Nếu rollback thất bại, hãy khôi phục ADMIN_API_TOKEN trên Render bằng tay và redeploy ngay.</p>`,
  }),
};

const sendEmail = async (subject, html) => {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: emailFrom, to: [supportEmail], subject, html }),
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Resend HTTP ${response.status}: ${text.slice(0, 200)}`);
  }
};

if (!APPLY) {
  console.log('[rotate] Chưa có --apply — không gọi API, không email, không thay đổi gì.');
  console.log(`         APP_URL=${appUrl}`);
  console.log(`         SUPPORT_EMAIL=${supportEmail}`);
  console.log(`         RENDER_SERVICE_ID=${serviceId ? 'set' : 'missing'}`);
  console.log('         để xoay thật: npm run rotate:admin-token:apply');
  process.exit(0);
}

let oldToken = null;
try {
  logLine(`[rotate] start — APP_URL=${appUrl}`);
  oldToken = await getAdminToken(); // đọc 1 lần duy nhất, read-only
  logLine(`[rotate] read current ADMIN_API_TOKEN: ${oldToken ? `present (${fingerprint(oldToken)})` : 'absent'}`);

  // Preflight: the rollback promise is only real when the old value is readable.
  // If Render returns an empty value (a secret it will not reveal, or a genuinely
  // absent key), rotating would replace a working token with one nobody can roll
  // back to. Refuse unless the operator explicitly opts into creating one.
  if (!oldToken && !BOOTSTRAP) {
    throw new Error(
      'ADMIN_API_TOKEN không đọc được từ Render API (GET /env-vars). Từ chối xoay vì không thể bảo đảm rollback. '
      + 'Nếu biến chưa tồn tại, đặt nó trên Render trước. Nếu chắc chắn muốn tạo mới, chạy lại với --bootstrap (sẽ không có rollback).',
    );
  }
  if (oldToken) {
    const oldWorks = await adminWorksWith(oldToken);
    logLine(`[rotate] preflight: old token ${oldWorks ? 'verified working on live' : 'did NOT verify (admin may already be locked out) — continuing; the new token is verified before email'}`);
  } else {
    logLine('[rotate] preflight: --bootstrap — no previous token; a failure will have nothing to restore');
  }

  const newToken = randomBytes(32).toString('base64url');
  await applyAdminTokenEverywhere(newToken);
  logLine('[rotate] ADMIN_API_TOKEN updated on Render + Fly' + (gcpConfigured ? ' + GCP' : '') + '; deploys triggered');

  // Đợi deploy xong: poll cho đến khi token mới hoạt động, tối đa ~10 phút.
  let live = false;
  for (let attempt = 1; attempt <= 20 && !live; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 30000));
    live = await adminWorksWith(newToken);
    logLine(`[rotate] poll ${attempt}/20 with new token: ${live ? 'OK' : 'not yet'}`);
  }
  if (!live) throw new Error('Deploy chưa phục vụ token mới sau 10 phút — rollback');

  const { subject, html } = email.success(newToken);
  await sendEmail(subject, html);
  logLine(`[rotate] SUCCESS — new token fingerprint ${fingerprint(newToken)}, email sent to ${supportEmail}`);
  process.exit(0);
} catch (error) {
  logLine(`[rotate] FAILURE — ${error.message}`);
  // Rollback: trả ADMIN_API_TOKEN về giá trị cũ duy nhất ta biết, rồi redeploy.
  let rollbackNote = {
    ok: true,
    text: oldToken
      ? 'Hệ thống đã khôi phục token cũ và redeploy.'
      : 'Không có token cũ để khôi phục (chạy --bootstrap).',
  };
  try {
    if (oldToken) {
      await applyAdminTokenEverywhere(oldToken);
      logLine('[rotate] rolled back to previous ADMIN_API_TOKEN on Render + Fly' + (gcpConfigured ? ' + GCP' : '') + '; redeployed');
    } else {
      logLine('[rotate] no previous ADMIN_API_TOKEN existed — nothing to restore');
    }
  } catch (rollbackError) {
    rollbackNote = { ok: false, text: `ROLLBACK THẤT BẠI: ${rollbackError.message}` };
    logLine(`[rotate] rollback failed: ${rollbackError.message}`);
  }
  try {
    const { subject, html } = email.failure(error.message, rollbackNote);
    await sendEmail(subject, html);
    logLine('[rotate] failure notice sent to admin');
  } catch (mailError) {
    logLine(`[rotate] could not send failure notice: ${mailError.message}`);
  }
  process.exit(1);
}
