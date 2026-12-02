// Copy ADMIN_API_TOKEN from the environment to the GCP VM and redeploy.
// Secret values are passed over SSH stdin, never printed. SSH material must be
// supplied by GitHub secrets; no key is read from or written into the repo.
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const value = String(process.env.ADMIN_API_TOKEN || '').trim();
const sshKey = String(process.env.GCP_SSH_KEY || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
const vmIp = String(process.env.GCP_VM_IP || '').trim();
const vmUser = String(process.env.GCP_VM_USER || '').trim();
const envFile = String(process.env.GCP_ENV_FILE || '/opt/sonvudev/.env').trim();
const deployScript = String(process.env.GCP_DEPLOY_SCRIPT || '/opt/sonvudev/deploy-latest.sh').trim();

if (!value) { console.error('::error::ADMIN_API_TOKEN is required'); process.exit(1); }
if (!sshKey || !vmIp || !vmUser) { console.error('::error::GCP_SSH_KEY, GCP_VM_IP and GCP_VM_USER are required'); process.exit(1); }

const shellQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;
const dir = mkdtempSync(path.join(os.tmpdir(), 'svd-gcp-'));
const keyFile = path.join(dir, 'gcp_ssh');
try {
  writeFileSync(keyFile, sshKey.endsWith('\n') ? sshKey : sshKey + '\n', 'utf8');
  chmodSync(keyFile, 0o600);
  const remote = [
    'set -eu',
    `ENV_FILE=${shellQuote(envFile)}`,
    `TOKEN=${shellQuote(value)}`,
    `DEPLOY=${shellQuote(deployScript)}`,
    'mkdir -p "$(dirname "$ENV_FILE")"',
    'touch "$ENV_FILE"',
    `if grep -q '^ADMIN_API_TOKEN=' "$ENV_FILE"; then sed -i "s|^ADMIN_API_TOKEN=.*|ADMIN_API_TOKEN=$TOKEN|" "$ENV_FILE"; else printf '\\nADMIN_API_TOKEN=%s\\n' "$TOKEN" >> "$ENV_FILE"; fi`,
    'sudo "$DEPLOY"',
    '',
  ].join('\n');
  const result = spawnSync('ssh', [
    '-i', keyFile,
    '-o', 'StrictHostKeyChecking=accept-new',
    `${vmUser}@${vmIp}`,
    'sudo sh -s',
  ], { input: remote, encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`ssh exited ${result.status}: ${String(result.stderr || '').slice(0, 300)}`);
  console.log('[sync-admin-token-gcp] set ADMIN_API_TOKEN on GCP; no secret value printed');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
