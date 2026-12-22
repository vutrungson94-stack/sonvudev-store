// Syncs environment variables from .env (or from Render) to the three origins.
//
// Usage:
//   npm run render:sync                  dry run from .env, add-only
//   npm run render:sync:apply            write missing .env keys to all hosts
//   npm run render:sync:deploy           write, then restart Render
//   npm run env:check                    read-only diff; writes the cache
//   npm run env:sync:auto                check, then write only when a diff exists
//
// `--from-render` makes Render the source of truth instead of this laptop's
// .env. That is the mode the scheduled workflow and the git hook use: it adds a
// key that exists on Render, and it overwrites Fly/GCP whenever the value
// differs — including rotated tokens such as ADMIN_API_TOKEN, because the
// rotation scripts write the new token to Render first. No code change is
// needed when a token is rotated.
import path from "node:path";
import { appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import dotenv from "dotenv";
import {
  planHostWrites,
  readFlySecrets,
  writeFlySecrets,
  reloadFlyMachines,
  readGcpEnvValues,
  writeGcpEnvVars,
  envFingerprint,
  hashValue,
  readSyncCache,
  writeSyncCache,
  cacheIsFresh,
} from "../src/lib/host-env-sync.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Load .env here instead of relying on a side effect of importing config.js.
// The shell wins over the file, exactly like src/config.js on a deployed host.
dotenv.config({ path: path.join(root, ".env") });

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const redeploy = args.includes("--deploy");
const check = args.includes("--check");
const auto = args.includes("--auto");
const fromRender = args.includes("--from-render");
const failOnDiff = args.includes("--fail-on-diff");
const noCache = args.includes("--no-cache");
// A manual .env run is add-only: a stale laptop value must never replace an
// existing host value, especially a freshly rotated token. An operator who
// deliberately changed a rotated token locally opts in per key:
//   RENDER_SYNC_PUSH_DIFFERENT=ADMIN_API_TOKEN npm run render:sync:apply
// Automated runs use --from-render, where Render is authoritative and every key
// may overwrite Fly/GCP.
const diffArg = args.find((arg) => arg.startsWith("--push-different="));
const pushDifferent = String(diffArg ? diffArg.slice("--push-different=".length) : (process.env.RENDER_SYNC_PUSH_DIFFERENT || ""))
  .split(",").map((key) => key.trim()).filter(Boolean);
const token = (process.env.RENDER_API_KEY || "").trim();
const api = "https://api.render.com/v1";
const cacheFile = (process.env.ENV_SYNC_CACHE_FILE || "").trim() || path.join(root, ".cache", "env-sync.json");
const cacheTtl = Number(process.env.ENV_SYNC_CACHE_TTL_SECONDS || 900);

// Render assigns PORT and injects its own RENDER_* vars, so neither the Render
// credentials nor PORT belong in this list. Each key is written individually
// via PUT /env-vars/{key} rather than the collection endpoint, which replaces
// every variable and would wipe those.
// Every variable src/config.js reads, and nothing else.
//
// The list is the problem, not the copy. The script pushes each of these to Render
// before every deploy, and it omitted the five BRAND_ ones: the shop name, the
// legal entity, the founder and the social links. So on the Render host those kept
// falling back to the defaults baked into config.js while .env held the real
// values, and a deploy did nothing about it — the name on a buyer's bank
// statement, the entity named in the terms they agree to, and the profile links
// that tell a crawler the homepage and the product pages describe one shop all
// disagreed with each other, and only on that host.
//
// PORT is the one deliberate omission: Render assigns it, and pushing a local one
// would make the service bind somewhere it was not given.
//
// Kept next to a test that holds it against config.js, because this is the third
// place these names are written down and the only one with no caller to complain
// when it falls behind.
const ALLOWED = [
  "HOST", "APP_URL", "ADMIN_API_TOKEN", "NODE_ENV", "TRUST_PROXY",
  "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET_NAME",
  "R2_UPLOAD_URL_TTL_SECONDS", "R2_DOWNLOAD_URL_TTL_SECONDS",
  "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY",
  "MONGODB_URI", "MONGODB_DB_NAME",
  "GEO_LOOKUP", "GEO_CACHE_HOURS", "GEO_PROVIDER_1_URL", "GEO_PROVIDER_2_URL",
  "GOOGLE_SITE_VERIFICATION", "BING_SITE_VERIFICATION", "GA4_MEASUREMENT_ID", "ADSENSE_CLIENT", "ADSENSE_SLOT", "MONETAG_ZONE_ID", "MONETAG_IPP_ZONE_ID", "MONETAG_VIGNETTE_ZONE_ID", "LAMTOAN_PLAY_URL", "GOOGLE_REVIEWS_MERCHANT_ID", "GEMINI_API_KEY", "GEMINI_MODEL", "INDEXNOW_KEY", "INDEXNOW_ENDPOINT",
  "PAYPAL_ENVIRONMENT", "PAYPAL_CURRENCY", "PAYPAL_VND_TO_USD_RATE", "PAYPAL_VND_TO_USD_FALLBACK",
  "PAYPAL_RATE_TTL_SECONDS", "PAYPAL_RATE_MARGIN_PERCENT",
  "PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_WEBHOOK_ID", "PAYPAL_ACCOUNT_EMAIL",
  "BANK_NAME", "BANK_ACCOUNT_NAME", "BANK_ACCOUNT_NUMBER", "BANK_BIN", "BANK_TRANSFER_NOTE_PREFIX",
  "MOMO_ACCOUNT_NUMBER", "MOMO_QR_IMAGE", "MOMO_QR_AMOUNT_IMAGE", "MOMO_DEEP_LINK",
  "ZALOPAY_ACCOUNT_NUMBER", "ZALOPAY_QR_IMAGE",
  "ORDER_PAYMENT_WINDOW_HOURS", "ORDER_EXPIRY_WARN_HOURS", "ORDER_SWEEP_INTERVAL_MS",
  "FREE_DOWNLOAD_ENABLED", "FREE_DOWNLOAD_IP_LIMIT", "FREE_DOWNLOAD_EMAIL_LIMIT", "FREE_NURTURE_DISABLED", "FREE_LEAD_RETENTION_DAYS",
  "SPONSOR_NAME", "SPONSOR_TAGLINE", "SPONSOR_URL", "SPONSORS_JSON",
  "RESEND_API_KEY", "RESEND_API_URL", "EMAIL_FROM", "SUPPORT_EMAIL",
  "GTEST_LICENSE_PRIVATE_KEY",
  "BRAND_NAME", "BRAND_DESCRIPTION", "BRAND_LEGAL_ENTITY", "BRAND_ADDRESS", "BRAND_PHONE", "BRAND_FOUNDER_NAME", "BRAND_FOUNDER_URL", "BRAND_SOCIAL_LINKS",
  "RATES_SOURCE_URLS",
  "SHOP_LAUNCHED_AT",
  "OTEL_EXPORTER_OTLP_ENDPOINT", "OTEL_TRACES_PATH", "OTEL_EXPORTER_OTLP_HEADERS",
  "OTEL_EXPORTER_OTLP_TIMEOUT", "OTEL_BATCH_SIZE", "OTEL_FLUSH_MS", "OTEL_SERVICE_NAME",
];

// .env carries local-development values that are wrong on Render.
const OVERRIDE = { HOST: "0.0.0.0" };

const auth = { Authorization: `Bearer ${token}`, Accept: "application/json" };

async function call(method, url, body) {
  const response = await fetch(url, {
    method,
    headers: { ...auth, ...(body ? { "Content-Type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`${method} ${url.replace(api, "")} -> HTTP ${response.status} ${detail.slice(0, 300)}`);
  }
  // Render answers a deploy request with 200 and no body at all. Calling
  // response.json() on that throws "Unexpected end of JSON input" *after* the
  // deploy has been created, which reads like the deploy failed and invites
  // triggering a second one. An empty body is a success with nothing to report.
  const text = await response.text();
  if (!text.trim()) return null;
  try { return JSON.parse(text); } catch { return null; }
}

async function findService() {
  const explicit = (process.env.RENDER_SERVICE_ID || "").trim();
  if (explicit) return { service: { id: explicit }, name: explicit };
  // The name used to fall back to a literal typed into this file. A service
  // name belongs to the Render account, not to the script: renaming the service
  // on the dashboard would fail with a message pointing at a name that no
  // longer exists, instead of naming the variable that decides it. So the
  // variable is required and its absence says what to set.
  const wanted = (process.env.RENDER_SERVICE || "").trim();
  if (!wanted) {
    console.error("Thieu RENDER_SERVICE hoac RENDER_SERVICE_ID trong .env.");
    console.error("Dat mot trong hai: RENDER_SERVICE_ID (id cua service) hoac RENDER_SERVICE (ten service).");
    throw new Error("Khong xac dinh duoc service Render.");
  }
  // The ?name= filter only matches the exact service name and returns nothing
  // when it differs, so list everything and match here where the naming can be
  // normalised and the failure can show the user what actually exists.
  const data = await call("GET", `${api}/services?limit=100`);
  const services = (Array.isArray(data) ? data : []).map((item) => item.service || item);
  const normalise = (item) => String(item || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const match = services.find((item) => item.name === wanted)
    || services.find((item) => normalise(item.name) === normalise(wanted))
    || services.find((item) => normalise(item.name).includes(normalise(wanted)));
  if (!match) {
    console.error(`Không tìm thấy service nào khớp với "${wanted}".`);
    if (services.length) {
      console.error("Các service đang có trong tài khoản Render:");
      for (const item of services) console.error(`  - ${item.name}  (${item.id})  ${item.type}`);
      console.error(`\nDat RENDER_SERVICE trong .env bang mot trong cac ten tren.`);
    } else {
      console.error("Tài khoản Render chưa có service nào. Hãy tạo service trước.");
    }
    throw new Error("Không xác định được service.");
  }
  return { service: match, name: match.name };
}

// The list endpoint paginates and wraps each entry as { envVar, cursor }.
async function readRemoteVars(serviceId) {
  const vars = new Map();
  let cursor = "";
  do {
    const page = await call("GET", `${api}/services/${serviceId}/env-vars?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    const entries = Array.isArray(page) ? page : [];
    for (const entry of entries) {
      const item = entry.envVar || entry;
      if (item?.key) vars.set(item.key, item.value ?? "");
    }
    // Take the cursor from the page itself, not from the loop body. An empty
    // final page never runs the body, so reading it there would keep the old
    // cursor and paginate forever.
    const last = entries[entries.length - 1];
    cursor = last?.cursor || "";
  } while (cursor && vars.size <= 1000);
  return vars;
}

function writeGithubOutput(values) {
  const file = String(process.env.GITHUB_OUTPUT || "").trim();
  if (!file) return;
  try {
    appendFileSync(file, Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(""));
  } catch { /* a missing output file must not fail the sync */ }
}

function printPlan({ changes, skipped, checkedHosts, fromCache = false }) {
  const checked = checkedHosts.length ? checkedHosts.join(",") : "none";
  console.log(`[env-sync] diff=${changes.length ? "true" : "false"} source=${fromRender ? "render" : "env"} cache=${fromCache ? "hit" : "miss"} hosts=${checked}`);
  for (const item of changes) console.log(`  ${item.action.padEnd(6)} ${item.host.padEnd(6)} ${item.key}`);
  const reasons = skipped.reduce((acc, item) => {
    acc[item.reason] = (acc[item.reason] || 0) + 1;
    return acc;
  }, {});
  const summary = Object.entries(reasons).map(([reason, count]) => `${reason}=${count}`).join(", ");
  if (summary) console.log(`[env-sync] bo qua: ${summary}`);
  const unknown = skipped.filter((item) => item.reason === "unknown-value" && item.host === "fly").length;
  if (unknown) console.log(`[env-sync] ${unknown} key Fly chua co fingerprint; ghi baseline, khong ghi de.`);
}

function currentHosts({ flyToken, flyApp, gcpSshKey, gcpVmIp, gcpVmUser }) {
  const hosts = ["render"];
  if (flyToken && flyApp) hosts.push("fly");
  if (gcpSshKey && gcpVmIp && gcpVmUser) hosts.push("gcp");
  return hosts.sort();
}

const sameHosts = (left = [], right = []) =>
  [...left].map(String).sort().join(",") === [...right].map(String).sort().join(",");

function cachePayload({ result, checkedHosts }) {
  const unavailable = ["render", "fly", "gcp"].filter((host) => !checkedHosts.includes(host));
  return {
    source: fromRender ? "render" : "env",
    sourceFingerprint,
    checkedAt: new Date().toISOString(),
    result,
    checkedHosts: [...checkedHosts].sort(),
    unavailableHosts: unavailable,
  };
}

// Writing env vars to any host restarts it, so every mutating run is a deploy
// and is gated like one: the build (syntax check, audit, metrics) and the test
// suite run first, and a red gate aborts before anything is written. A dry run
// stays read-only and is never gated, because it changes nothing.
//
// The test files are listed explicitly rather than passed as a directory: the
// runner only discovers what it is pointed at, and a directory argument
// silently ran nothing while reporting success on some platforms.
async function runDeployGate() {
  console.log("Kiểm tra build trước khi ghi...");
  const build = spawnSync(process.execPath, [path.join(root, "scripts", "build-web.mjs")], { stdio: "inherit" });
  if (build.status !== 0) {
    throw new Error("Build thất bại — đã dừng, chưa ghi gì lên Render. Sửa cho xanh rồi chạy lại.");
  }
  console.log("Chạy test trước khi ghi...");
  const { readdir } = await import("node:fs/promises");
  const testFiles = (await readdir(path.join(root, "test")))
    .filter((name) => name.endsWith(".test.js"))
    .map((name) => path.join(root, "test", name));
  const tests = spawnSync(process.execPath, ["--test", ...testFiles], { stdio: "inherit" });
  if (tests.status !== 0) {
    throw new Error("Test thất bại — đã dừng, chưa ghi gì lên Render. Sửa cho xanh rồi chạy lại.");
  }
}

let sourceFingerprint = "";

async function main() {
  if (!token) {
    console.error("Thieu RENDER_API_KEY trong .env.");
    console.error("Lay key tai https://dashboard.render.com/ > Account Settings > API Keys.");
    process.exitCode = 1;
    return;
  }

  // Explicit write commands are gated before the first network call. `--auto`
  // is gated later, only after its preflight proves there is something to write.
  if (apply || redeploy) await runDeployGate();

  const { service, name } = await findService();
  const serviceId = service.id;
  console.log(`Service: ${name} (${serviceId})`);

  let remote = null;
  const getRemote = async () => {
    if (!remote) remote = await readRemoteVars(serviceId);
    return remote;
  };

  const source = new Map();
  const missingSource = [];
  if (fromRender) {
    remote = await getRemote();
    for (const key of ALLOWED) {
      const value = String(remote.get(key) ?? "").trim();
      if (!value) { missingSource.push(key); continue; }
      source.set(key, OVERRIDE[key] || value);
    }
  } else {
    for (const key of ALLOWED) {
      // config.js loads .env into process.env, and the shell wins over the file.
      // The old code read `env[key]` from config's camelCase object, so every
      // ALLOWED key looked empty and the sync silently pushed nothing.
      const value = (process.env[key] ?? "").trim();
      if (!value) { missingSource.push(key); continue; }
      source.set(key, OVERRIDE[key] || value);
    }
  }
  console.log(`${source.size}/${ALLOWED.length} bien co gia tri trong ${fromRender ? "Render" : ".env"}`);
  if (missingSource.length) console.log(`Khong co gia tri, giu nguyen tren cac host: ${missingSource.join(", ")}`);
  if (pushDifferent.length) console.log(`[policy] duoc phep ghi de: ${pushDifferent.join(", ")}`);

  sourceFingerprint = envFingerprint(source);
  const sourceHashes = new Map([...source].map(([key, value]) => [key, hashValue(value)]));

  const flyToken = (process.env.FLY_API_TOKEN || "").trim();
  const flyApp = (process.env.FLY_APP_NAME || "sonvudev-store").trim();
  const gcpSshKey = (process.env.GCP_SSH_KEY || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const gcpVmIp = (process.env.GCP_VM_IP || "").trim();
  const gcpVmUser = (process.env.GCP_VM_USER || "").trim();
  const gcpEnvFile = (process.env.GCP_ENV_FILE || "/opt/sonvudev/.env").trim();
  const gcpDeployScript = (process.env.GCP_DEPLOY_SCRIPT || "/opt/sonvudev/deploy-latest.sh").trim();
  const expectedHosts = currentHosts({ flyToken, flyApp, gcpSshKey, gcpVmIp, gcpVmUser });

  // Preflight cache: if the source and the set of reachable hosts are unchanged
  // since the last completed check, do not spend three API calls re-learning it.
  const cached = noCache ? null : readSyncCache(cacheFile);
  const cacheUsable = cached
    && cacheIsFresh(cached, { ttlSeconds: cacheTtl })
    && cached.sourceFingerprint === sourceFingerprint
    && (cached.result === "in-sync" || cached.result === "partial")
    && sameHosts(cached.checkedHosts, expectedHosts);
  if (cacheUsable) {
    console.log(`[env-sync] cache hit (${cacheTtl}s), khong goi lai cac host.`);
    printPlan({ changes: [], skipped: [], checkedHosts: cached.checkedHosts, fromCache: true });
    writeGithubOutput({ diff: "false", result: "cached", changes: 0 });
    return;
  }

  // Presence check on every origin BEFORE any write. A host we cannot check is
  // skipped with an explicit reason; it is never treated as "missing" and
  // overwritten with whatever this laptop happens to have in .env.
  const presence = {};
  const values = {};
  const digests = { fly: new Map() };
  const checkedHosts = [];

  remote = await getRemote();
  presence.render = new Set(remote.keys());
  values.render = remote;
  checkedHosts.push("render");

  if (!flyToken || !flyApp) {
    console.log("[skip] fly: thieu FLY_API_TOKEN / FLY_APP_NAME");
  } else {
    try {
      const flySecrets = await readFlySecrets(fetch, { apiToken: flyToken, appName: flyApp });
      presence.fly = flySecrets;
      for (const [key, info] of flySecrets) digests.fly.set(key, info.digest);
      checkedHosts.push("fly");
    } catch (error) {
      console.log(`[skip] fly: khong doc duoc secrets (${error.message}); bo qua host nay.`);
    }
  }

  if (!gcpSshKey || !gcpVmIp || !gcpVmUser) {
    console.log("[skip] gcp: thieu GCP_SSH_KEY / GCP_VM_IP / GCP_VM_USER");
  } else {
    try {
      const gcpValues = readGcpEnvValues({
        sshKey: gcpSshKey, vmIp: gcpVmIp, vmUser: gcpVmUser,
        envFile: gcpEnvFile, keys: ALLOWED,
      });
      presence.gcp = gcpValues;
      values.gcp = gcpValues;
      checkedHosts.push("gcp");
    } catch (error) {
      console.log(`[skip] gcp: khong doc duoc env (${error.message}); bo qua host nay.`);
    }
  }

  // In --from-render mode every key may be updated on the other origins. That
  // includes rotation-owned tokens: the rotation scripts write the new value to
  // Render first, and this is the path that carries it to a host they missed.
  // In .env mode the default is still add-only, so a stale local token cannot
  // roll production backwards.
  const updateKeys = fromRender ? ALLOWED : [];

  const { writes: changes, skipped } = planHostWrites({
    keys: [...source.keys()],
    presence,
    values,
    digests,
    source,
    sourceHashes,
    cache: cached || {},
    pushDifferent,
    updateKeys,
  });

  // Fly never returns values, so record a baseline for keys that are already
  // there but have no fingerprint yet. Without this, the first auto run would
  // either rewrite every existing secret or never notice a later change.
  const flyCache = { ...(cached?.fly || {}) };
  for (const key of source.keys()) {
    const present = presence.fly && presence.fly.has(key);
    const planned = changes.some((change) => change.host === "fly" && change.key === key);
    if (present && !planned && !flyCache[key]) {
      flyCache[key] = {
        sourceHash: sourceHashes.get(key),
        digest: digests.fly.get(key) || "",
        assumed: true,
      };
    }
  }

  const unavailable = ["render", "fly", "gcp"].filter((host) => !checkedHosts.includes(host));
  const settledResult = unavailable.length ? "partial" : "in-sync";

  if (check) {
    writeSyncCache(cacheFile, { ...cachePayload({ result: changes.length ? "diff" : settledResult, checkedHosts }), fly: flyCache });
    printPlan({ changes, skipped, checkedHosts });
    writeGithubOutput({ diff: changes.length ? "true" : "false", result: changes.length ? "diff" : settledResult, changes: changes.length });
    if (failOnDiff && changes.length) process.exitCode = 10;
    return;
  }

  if (!changes.length) {
    writeSyncCache(cacheFile, { ...cachePayload({ result: settledResult, checkedHosts }), fly: flyCache });
    // "Khong co thay doi" is deliberately searchable by test/render-deploy.test.js.
    console.log(`Không có thay đổi. ${source.size} bien da khop voi cac host.`);
    printPlan({ changes: [], skipped, checkedHosts });
    writeGithubOutput({ diff: "false", result: settledResult, changes: 0 });
    // A redeploy is worth doing even with nothing to write, and it is asked for
    // separately from writing: --apply means "put the environment on Render",
    // --deploy means "restart the thing".
    //
    // Gating this on `apply` meant `npm run render:deploy` did nothing whenever the
    // environment already matched — which is every code-only change, the most common
    // reason to redeploy at all. The script printed "Khong co thay doi" and exited
    // successfully, so the redeploy it was named after never happened and nothing
    // said so. It is still gated on `redeploy`, so a plain `render:sync` stays a
    // read-only check.
    if (redeploy) {
      const deploy = await call("POST", `${api}/services/${serviceId}/deploys`, { clearCache: "do_not_clear" });
      console.log(`Da trigger deploy: ${deploy?.deploy?.id || deploy?.id || "unknown"}`);
      console.log("Deploy mất vài phút. Kiểm tra bằng: npm run check:production");
    }
    return;
  }

  for (const change of changes) console.log(`  ${change.action.padEnd(6)} ${change.host.padEnd(6)} ${change.key}`);
  console.log(`\n${changes.length} thay doi tren ${source.size} bien.`);

  const autoWrite = auto && changes.length > 0;
  if (!apply) {
    if (!autoWrite) {
      console.log("Chưa ghi gì lên Render. Đây mới là phần kiểm tra.");
      console.log("Để ghi thật:  npm run render:sync:apply");
      // A dry run that reports "4 changes" reads like four changes happened. It
      // matters most for PayPal, where PAYPAL_ENVIRONMENT and the credential pair
      // have to move together: a live deployment left holding sandbox credentials
      // shows PayPal in the checkout and fails it at the last step, for real
      // customers, with no error on the machine that made the change.
      const money = changes.filter((change) => /^(PAYPAL_|SUPABASE_|R2_|BANK_|RESEND_|ADMIN_|APP_URL)/.test(change.key));
      if (money.length) {
        console.log(`\n${money.length} trong các thay đổi này là thông tin thanh toán và kết nối dữ liệu:`);
        console.log(`  ${money.map((change) => change.key).join(", ")}`);
        console.log("  Chưa thay thì site đang chạy trên cấu hình CŨ, không phải cấu hình mới.");
      }
      writeSyncCache(cacheFile, { ...cachePayload({ result: "diff", checkedHosts }), fly: flyCache });
      writeGithubOutput({ diff: "true", result: "diff", changes: changes.length });
      return;
    }
    await runDeployGate();
  }

  for (const host of ["render", "fly", "gcp"]) {
    const entries = changes.filter((change) => change.host === host);
    if (!entries.length) continue;
    if (host === "render") {
      for (const change of entries) {
        await call("PUT", `${api}/services/${serviceId}/env-vars/${encodeURIComponent(change.key)}`, { key: change.key, value: source.get(change.key) });
      }
    } else if (host === "fly") {
      // One setSecrets call starts one release. Sending twenty keys one at a
      // time would roll the app twenty times for the same edit.
      await writeFlySecrets(fetch, {
        apiToken: flyToken, appName: flyApp,
        entries: entries.map((change) => ({ key: change.key, value: source.get(change.key) })),
      });
      // setSecrets stores the values; the machines keep the secret snapshot
      // they booted with until their config is posted back. That update is
      // what injects the new environment.
      const reloaded = await reloadFlyMachines(fetch, { apiToken: flyToken, appName: flyApp });
      if (reloaded.length) console.log(`Da cap nhat ${reloaded.length} machine Fly de nap secret moi.`);
      try {
        const after = await readFlySecrets(fetch, { apiToken: flyToken, appName: flyApp });
        for (const change of entries) {
          flyCache[change.key] = {
            sourceHash: sourceHashes.get(change.key),
            digest: after.get(change.key)?.digest || "",
          };
        }
      } catch {
        for (const change of entries) {
          flyCache[change.key] = { sourceHash: sourceHashes.get(change.key), digest: "" };
        }
      }
    } else {
      writeGcpEnvVars({
        sshKey: gcpSshKey,
        vmIp: gcpVmIp,
        vmUser: gcpVmUser,
        envFile: gcpEnvFile,
        deployScript: gcpDeployScript,
        entries: entries.map((change) => ({ key: change.key, value: source.get(change.key), action: change.action })),
      });
    }
    console.log(`Da ghi ${entries.length} bien len ${host}.`);
  }

  writeSyncCache(cacheFile, { ...cachePayload({ result: settledResult, checkedHosts }), fly: flyCache });
  writeGithubOutput({ diff: "false", result: settledResult, changes: changes.length });

  if (!redeploy) {
    console.log("Chạy lại với --deploy để trigger deploy mới, hoặc bấm Manual Deploy trên Dashboard.");
    return;
  }
  const deploy = await call("POST", `${api}/services/${serviceId}/deploys`, { clearCache: "do_not_clear" });
  console.log(`Da trigger deploy: ${deploy?.deploy?.id || deploy?.id || "unknown"}`);
  console.log("Deploy mất vài phút. Kiểm tra bằng: npm run check:production");
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
