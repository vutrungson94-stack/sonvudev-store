// Presence-first env sync for the three production origins.
//
// All three hosts already carry values that must not be replaced by a stale
// .env on whichever laptop happens to run the sync:
//   - Render exposes values through GET /services/:id/env-vars
//   - Fly secrets are write-only; the Machines API exposes names + digests
//   - GCP keeps a plain .env on the VM, reached over SSH
//
// The planner is pure and testable. Every network/SSH helper returns *names or
// hashes only* to its callers: no secret value is ever printed, logged or
// mailed by this module. Values are used in memory and, for Fly, only their
// SHA-256 is cached.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { setFlySecrets } from "./cloudflare-rotation.mjs";

const FLY_MACHINES = "https://api.machines.dev";
const HOSTS = ["render", "fly", "gcp"];

export const ENV_SYNC_CACHE_VERSION = 1;

// Keys whose value belongs to a rotation script or to the platform, never to a
// local .env. They are still ADDED when a host is missing them; they are only
// overwritten when an operator names them in --push-different.
export const ADD_ONLY_KEYS = new Set([
  "ADMIN_API_TOKEN",
  "PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID",
  "PAYPAL_ENVIRONMENT",
  "RESEND_API_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY",
  "INDEXNOW_KEY",
  "GOOGLE_SITE_VERIFICATION", "BING_SITE_VERIFICATION",
]);

/** The keys an automatic sync may update when the source value differs. */
export const managedKeys = (keys = []) => keys.filter((key) => !ADD_ONLY_KEYS.has(key));

/** SHA-256 of a value. Used for cache comparison, never as a stored secret. */
export const hashValue = (value) => createHash("sha256").update(String(value ?? "")).digest("hex");

/** Stable fingerprint of the source environment (keys sorted, values hashed). */
export function envFingerprint(values = new Map()) {
  const map = values instanceof Map ? values : new Map(Object.entries(values || {}));
  const keys = [...map.keys()].map(String).sort();
  return hashValue(keys.map((key) => `${key}\0${map.get(key) ?? ""}`).join("\n"));
}

const hasKey = (present, key) => {
  if (present instanceof Set || present instanceof Map) return present.has(key);
  return Boolean(present && Object.prototype.hasOwnProperty.call(present, key));
};

const getValue = (values, key) => {
  if (!values) return undefined;
  if (values instanceof Map) return values.get(key);
  return Object.prototype.hasOwnProperty.call(values, key) ? values[key] : undefined;
};

/**
 * Decide which (key, host) pairs need a write.
 *
 * presence[host] is a Set/Map/object of keys already on that host, or a falsy
 * value when the host could not be checked (no credentials, unreachable).
 * A key that exists is never overwritten unless the operator explicitly put it
 * in pushDifferent, or the key is in updateKeys and the readable value (or the
 * cached Fly fingerprint) proves it differs.
 */
export function planHostWrites({
  keys = [],
  presence = {},
  values = {},
  digests = {},
  source = new Map(),
  sourceHashes = new Map(),
  cache = {},
  pushDifferent = [],
  updateKeys = [],
} = {}) {
  const force = new Set(pushDifferent.map((key) => String(key).trim()).filter(Boolean));
  const updatable = new Set(updateKeys);
  const writes = [];
  const skipped = [];
  const sourceValue = (key) => (source instanceof Map ? source.get(key) : getValue(source, key));

  for (const key of keys) {
    for (const host of HOSTS) {
      const present = presence[host];
      if (!present) {
        skipped.push({ key, host, reason: "host-unavailable" });
        continue;
      }
      if (!hasKey(present, key)) {
        writes.push({ key, host, action: "add" });
        continue;
      }
      if (force.has(key)) {
        writes.push({ key, host, action: "update" });
        continue;
      }
      if (!updatable.has(key)) {
        skipped.push({ key, host, reason: "exists" });
        continue;
      }

      if (host === "fly") {
        // Fly never returns values. The cache remembers the source hash we last
        // wrote and the digest Fly reported then, so a changed source or a
        // secret changed outside this script is visible on the next run.
        const cached = cache && cache.fly && cache.fly[key];
        const digestNow = getValue(digests.fly, key);
        if (!cached || !cached.sourceHash) {
          skipped.push({ key, host, reason: "unknown-value" });
        } else if (cached.sourceHash !== sourceHashes.get(key)) {
          writes.push({ key, host, action: "update" });
        } else if (cached.digest && digestNow && cached.digest !== digestNow) {
          writes.push({ key, host, action: "update" });
        } else {
          skipped.push({ key, host, reason: "same" });
        }
        continue;
      }

      const hostValues = values[host];
      if (!hostValues || !hasKey(hostValues, key)) {
        skipped.push({ key, host, reason: "unknown-value" });
      } else if (String(getValue(hostValues, key) ?? "") !== String(sourceValue(key) ?? "")) {
        writes.push({ key, host, action: "update" });
      } else {
        skipped.push({ key, host, reason: "same" });
      }
    }
  }
  return { writes, skipped };
}

/**
 * Read Fly secret names and digests through the Machines API.
 *
 * The GraphQL `app.secrets` field returned only ADMIN_API_TOKEN on an app that
 * the Machines API reports as having 59 secrets. Presence built from GraphQL
 * therefore looked empty, and a mutating sync would have rewritten every Fly
 * secret from whatever the local .env held. The Machines API is the same source
 * the Fly CLI uses.
 */
export async function readFlySecrets(fetchImpl, { apiToken, appName }) {
  const url = `${FLY_MACHINES}/v1/apps/${encodeURIComponent(String(appName))}/secrets`;
  const body = await flyCall(fetchImpl, url, { apiToken });
  const list = Array.isArray(body) ? body : (Array.isArray(body?.secrets) ? body.secrets : null);
  if (!list) throw new Error("fly app không trả về danh sách secrets");
  const secrets = new Map();
  for (const item of list) {
    const name = String(item?.name || item?.key || "").trim();
    if (!name) continue;
    secrets.set(name, {
      digest: String(item?.digest || ""),
      updatedAt: String(item?.updated_at || item?.updatedAt || ""),
    });
  }
  return secrets;
}

/** Names only, kept for callers that do not need digests. */
export async function listFlySecretNames(fetchImpl, options) {
  return new Set((await readFlySecrets(fetchImpl, options)).keys());
}

export const writeFlySecrets = (fetchImpl, { apiToken, appName, entries = [] }) =>
  setFlySecrets(fetchImpl, {
    apiToken,
    appName,
    secrets: entries.map(({ key, value }) => ({ key, value })),
  });

/**
 * Update each running machine in place so new secrets reach the process.
 *
 * `setSecrets` stores the secrets but does not touch the machines. A plain
 * `/restart` is not enough either: the Machine boots with the secret snapshot
 * it was created with, so on 2026-12-04 the four SPONSOR keys were in the vault
 * at 02:45 while `env` inside the machine still had none of them at 02:53.
 * Posting the machine's own config back (no min_secrets_version) makes flyd
 * inject the current secrets; `env` then showed all four and Fly served the
 * banner. Suspended machines are left alone; they are not serving.
 */
export async function reloadFlyMachines(fetchImpl, { apiToken, appName }) {
  const base = `${FLY_MACHINES}/v1/apps/${encodeURIComponent(String(appName))}`;
  const machines = await flyCall(fetchImpl, `${base}/machines`, { apiToken });
  const started = (Array.isArray(machines) ? machines : [])
    .filter((machine) => machine?.state === "started" && machine?.id)
    .map((machine) => String(machine.id));
  for (const id of started) {
    const machine = await flyCall(fetchImpl, `${base}/machines/${encodeURIComponent(id)}`, { apiToken });
    if (!machine?.config) throw new Error(`fly machine ${id} không trả về config`);
    await flyCall(fetchImpl, `${base}/machines/${encodeURIComponent(id)}`, {
      apiToken,
      method: "POST",
      body: { config: machine.config, region: machine.region, skip_launch: false },
    });
  }
  return started;
}

async function flyCall(fetchImpl, url, { apiToken, method = "GET", body } = {}) {
  const response = await fetchImpl(url, {
    method,
    headers: {
      Authorization: `Bearer ${apiToken}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20000),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`fly HTTP ${response.status}: ${text.slice(0, 200)}`);
  if (!text.trim()) return null;
  let parsed;
  try { parsed = JSON.parse(text); } catch { throw new Error("fly trả về JSON không hợp lệ"); }
  if (parsed && Array.isArray(parsed.errors) && parsed.errors.length) {
    throw new Error(`fly: ${parsed.errors.map((e) => e.message || String(e)).join("; ").slice(0, 200)}`);
  }
  return parsed;
}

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

/**
 * Read the values of the GCP env file over SSH.
 *
 * Values are base64-encoded on the VM so a quote, a `$` or a space cannot change
 * the script that reads it. They are returned to the caller in memory and are
 * never printed. A missing key is simply absent from the Map.
 */
export function readGcpEnvValues({ sshKey, vmIp, vmUser, envFile, keys = [] }) {
  if (!sshKey || !vmIp || !vmUser) return null;
  return withSshKey(sshKey, (keyFile) => {
    const remote = [
      "set -eu",
      `ENV_FILE=${shellQuote(envFile)}`,
      '[ -f "$ENV_FILE" ] || exit 0',
      ...keys.map((key) => [
        `if line=$(grep -m1 '^${key}=' "$ENV_FILE"); then`,
        `  printf '%s\\t' ${shellQuote(key)}`,
        `  printf '%s' "\${line#${key}=}" | base64 -w0`,
        "  printf '\\n'",
        "fi",
      ].join("\n")),
      "",
    ].join("\n");
    const result = spawnSync("ssh", sshArgs(keyFile, vmUser, vmIp), {
      input: remote,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`ssh exited ${result.status}: ${String(result.stderr || "").slice(0, 200)}`);
    const values = new Map();
    for (const line of String(result.stdout || "").split(/\r?\n/)) {
      const tab = line.indexOf("\t");
      if (tab <= 0) continue;
      const key = line.slice(0, tab);
      const encoded = line.slice(tab + 1);
      try { values.set(key, Buffer.from(encoded, "base64").toString("utf8")); } catch { /* ignore a torn line */ }
    }
    return values;
  });
}

/**
 * Write env entries to the GCP env file, then run the deploy script.
 *
 * `action: "add"` keeps an existing line and only appends when absent.
 * `action: "update"` removes the old line first; this is what lets a changed
 * sponsor link replace the old value instead of silently keeping it forever.
 */
export function writeGcpEnvVars({ sshKey, vmIp, vmUser, envFile, deployScript, entries = [] }) {
  if (!sshKey || !vmIp || !vmUser) return;
  withSshKey(sshKey, (keyFile) => {
    const updates = entries.filter((entry) => entry.action === "update");
    const removeLines = [...new Set(updates.map((entry) => entry.key))].map((key) => [
      `grep -v '^${key}=' "$ENV_FILE" > "$ENV_FILE.svd-tmp" || true`,
      `mv "$ENV_FILE.svd-tmp" "$ENV_FILE"`,
    ].join("\n"));
    const appendLines = entries.map(({ key, value, action }) => (action === "update"
      ? `printf '\\n${key}=%s\\n' ${shellQuote(value)} >> "$ENV_FILE"`
      : `if ! grep -q '^${key}=' "$ENV_FILE"; then printf '\\n${key}=%s\\n' ${shellQuote(value)} >> "$ENV_FILE"; fi`));
    const remote = [
      "set -eu",
      `ENV_FILE=${shellQuote(envFile)}`,
      `DEPLOY=${shellQuote(deployScript)}`,
      'mkdir -p "$(dirname "$ENV_FILE")"',
      'touch "$ENV_FILE"',
      ...removeLines,
      ...appendLines,
      'chmod 600 "$ENV_FILE"',
      'sudo "$DEPLOY"',
      "",
    ].join("\n");
    const result = spawnSync("ssh", sshArgs(keyFile, vmUser, vmIp), {
      input: remote,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`ssh exited ${result.status}: ${String(result.stderr || "").slice(0, 200)}`);
  });
}

// ---------------------------------------------------------------------------
// Cache. The cache stores fingerprints, never values: a source hash for Fly
// comparison and the timestamp of the last completed check.
// ---------------------------------------------------------------------------

export function readSyncCache(file) {
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"));
    if (!parsed || parsed.version !== ENV_SYNC_CACHE_VERSION) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeSyncCache(file, data) {
  mkdirSync(path.dirname(file), { recursive: true });
  const body = JSON.stringify({ version: ENV_SYNC_CACHE_VERSION, ...data }, null, 2) + "\n";
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, body, { encoding: "utf8", mode: 0o600 });
  renameSync(temp, file);
}

export function cacheIsFresh(cache, { now = Date.now(), ttlSeconds = 900 } = {}) {
  const ttl = Number(ttlSeconds);
  if (!cache || !Number.isFinite(ttl) || ttl <= 0) return false;
  const checked = Date.parse(cache.checkedAt || "");
  if (!Number.isFinite(checked)) return false;
  return now - checked >= 0 && now - checked <= ttl * 1000;
}
