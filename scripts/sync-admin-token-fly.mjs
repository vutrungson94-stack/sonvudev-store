// Copy the current admin token from Render to Fly.
//
// Fly secrets are write-only, so there is no read-back to compare. The token
// read from Render is the single source of truth; this always writes the same
// value to Fly before a catalogue sync calls APP_URL. Nothing secret is logged.
import { setFlySecret } from '../src/lib/cloudflare-rotation.mjs';

const apiToken = String(process.env.FLY_API_TOKEN || '').trim();
const appName = String(process.env.FLY_APP_NAME || 'sonvudev-store').trim();
const value = String(process.env.ADMIN_API_TOKEN || '').trim();
const key = String(process.env.ADMIN_VAR_KEY || 'ADMIN_API_TOKEN').trim();

if (!apiToken) {
  console.error('::error::FLY_API_TOKEN is required');
  process.exit(1);
}
if (!appName) {
  console.error('::error::FLY_APP_NAME is required');
  process.exit(1);
}
if (!value) {
  console.error('::error::ADMIN_API_TOKEN is required');
  process.exit(1);
}

await setFlySecret(fetch, { apiToken, appName, key, value });
console.log(`[sync-admin-token-fly] set ${key} on Fly app ${appName}; no secret value printed`);
