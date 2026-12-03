// Presence-first env sync for the three production origins.
//
// All three hosts already carry values that must not be replaced by a stale
// .env on whichever laptop happens to run the sync:
//   - Render exposes values through GET /services/:id/env-vars
//   - Fly secrets are write-only, so only their NAMES can be checked
//   - GCP keeps a plain .env on the VM, reached over SSH
//
// The planner is pure and testable. Every network/SSH helper returns *names
// only*: no secret value is ever printed, logged or mailed by this module.
import { spawnSync } from "node:child_process";
import { mkdtempSync, chmodSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { setFlySecret } from "./cloudflare-rotation.mjs";

const FLY_GRAPHQL = "https://api.fly.io/graphql";
const HOSTS = ["render", "fly", "gcp"];

const hasKey = (present, key) => {
  if (present instanceof Set || present instanceof Map) return present.has(key);
  return Boolean(present && present[key]);
};

/**
 * Decide which (key, host) pairs need a write.
 *
 * presence[host] is a Set/Map/object of keys already on that host, or a falsy
 * value when the host could not be checked (no credentials, unreachable).
 * A key that exists is never overwritten unless the operator explicitly put it
 * in pushDifferent — rotation scripts own their tokens, not a local .env.
 */
export function planHostWrites({ keys = [], presence = {}, pushDifferent = [] } = {}) {
  const force = new Set(pushDifferent.map((key) => String(key).trim()).filter(Boolean));
  const writes = [];
  const skipped = [];
  for (const key of keys) {
    for (const host of HOSTS) {
      const present = presence[host];
      if (!present) {
        skipped.push({ key, host, reason: "host-unavailable" });
      } else if (!hasKey(present, key)) {
        writes.push({ key, host, action: "add" });
      } else if (force.has(key)) {
        writes.push({ key, host, action: "update" });
      } else {
        skipped.push({ key, host, reason: "exists" });
      }
    }
  }
  return { writes, skipped };
}

/** Fly's GraphQL app.secrets exposes names, never values. */
export async function listFlySecretNames(fetchImpl, { apiToken, appName }) {
  const response = await fetchImpl(FLY_GRAPHQL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      query: "query($name:String!){ app(name:$name){ secrets { name } } }",
      variables: { name: String(appName) },
    }),
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`fly secrets HTTP ${response.status}: ${text.slice(0, 200)}`);
  let body;
  try { body = JSON.parse(text); } catch { throw new Error("fly secrets trả về JSON không hợp lệ"); }
  if (body && Array.isArray(body.errors) && body.errors.length) {
    throw new Error(`fly secrets: ${body.errors.map((e) => e.message || String(e)).join("; ").slice(0, 200)}`);
  }
  const secrets = body && body.data && body.data.app && body.data.app.secrets;
  if (!Array.isArray(secrets)) throw new Error("fly app không trả về danh sách secrets");
  return new Set(secrets.map((item) => String(item && (item.name || item.key) || "").trim()).filter(Boolean));
}

export const writeFlySecret = (fetchImpl, { apiToken, appName, key, value }) =>
  setFlySecret(fetchImpl, { apiToken, appName, key, value });

const shellQuote = (value) => `'${String(value).replace(/'/g, `'\\''`)}'`;

function withSshKey(sshKey, run) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "svd-envsync-"));
  const keyFile = path.join(dir, "gcp_ssh");
  try {
    writeFileSync(keyFile, sshKey.endsWith("\n") ? sshKey : sshKey + "\n", "utf8");
    chmodSync(keyFile, 0o600);
    return run(keyFile);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const sshArgs = (keyFile, vmUser, vmIp) => [
  "-i", keyFile,
  "-o", "StrictHostKeyChecking=accept-new",
  `${vmUser}@${vmIp}`,
  "sudo sh -s",
];

/** Read only the names of keys present in the GCP VM's env file. */
export function readGcpEnvKeys({ sshKey, vmIp, vmUser, envFile, keys = [] }) {
  if (!sshKey || !vmIp || !vmUser) return null;
  return withSshKey(sshKey, (keyFile) => {
    const remote = [
      "set -eu",
      `ENV_FILE=${shellQuote(envFile)}`,
      '[ -f "$ENV_FILE" ] || exit 0',
      ...keys.map((key) => `grep -q '^${key}=' "$ENV_FILE" && printf '%s\\n' ${shellQuote(key)} || true`),
      "",
    ].join("\n");
    const result = spawnSync("ssh", sshArgs(keyFile, vmUser, vmIp), { input: remote, encoding: "utf8" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`ssh exited ${result.status}: ${String(result.stderr || "").slice(0, 200)}`);
    return new Set(String(result.stdout || "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  });
}

/** Append ONLY absent keys to the GCP env file, then run the deploy script. */
export function writeGcpEnvVars({ sshKey, vmIp, vmUser, envFile, deployScript, entries = [] }) {
  if (!sshKey || !vmIp || !vmUser) return;
  withSshKey(sshKey, (keyFile) => {
    const remote = [
      "set -eu",
      `ENV_FILE=${shellQuote(envFile)}`,
      `DEPLOY=${shellQuote(deployScript)}`,
      'mkdir -p "$(dirname "$ENV_FILE")"',
      'touch "$ENV_FILE"',
      ...entries.map(({ key, value }) =>
        `if grep -q '^${key}=' "$ENV_FILE"; then :; else printf '\\n${key}=%s\\n' ${shellQuote(value)} >> "$ENV_FILE"; fi`),
      'sudo "$DEPLOY"',
      "",
    ].join("\n");
    const result = spawnSync("ssh", sshArgs(keyFile, vmUser, vmIp), { input: remote, encoding: "utf8" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`ssh exited ${result.status}: ${String(result.stderr || "").slice(0, 200)}`);
  });
}
