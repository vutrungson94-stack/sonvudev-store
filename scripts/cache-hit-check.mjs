// Read-only edge-cache monitor. No Cloudflare token, no writes to Cloudflare.
//
// Cloudflare's `cf-cache-status` is the only honest answer to "is the edge
// actually caching us?": origin headers can say `public, max-age=31536000`
// while the edge still reports DYNAMIC on every request. This reads the live
// site twice per path so a first MISS followed by a HIT is recorded as such,
// and writes the result to metrics-cache-hit.json for the daily series.
//
// Usage: npm run cache:check [-- --samples=3] [-- --strict]
// `--samples=N` reads each path N times (default 3); one read primes the edge,
// the last one answers the repeat-visitor question. `--strict` exits 1 while
// any steady-state reading is not HIT or any reading is a 5xx; the default only
// measures. The arithmetic lives in scripts/lib/cache.mjs so the CLI and its
// tests cannot disagree.
import "dotenv/config";
import process from "node:process";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarizeCacheResults } from "./lib/cache.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const appUrl = (process.env.APP_URL || "").trim();
if (!appUrl) {
  console.error("[cache:check] APP_URL is required; the origin host is never typed into source.");
  process.exit(1);
}
const origin = appUrl.replace(/\/+$/, "");

// The product slug comes from the catalogue, not from a string kept here: the
// first active product is enough of a canary and cannot drift when the shop changes.
let productPath = null;
try {
  const catalog = JSON.parse(await readFile(path.join(root, "data", "products.json"), "utf8"));
  const product = (Array.isArray(catalog) ? catalog : catalog.products || []).find(
    (p) => p && p.status === "active" && p.slug,
  );
  if (product) productPath = `/product/${product.slug}`;
} catch {
  // No catalogue available: measure the pages that do not depend on it.
}

const samplesArg = process.argv.find((a) => a.startsWith("--samples="));
const samples = samplesArg ? Math.max(2, Number(samplesArg.slice("--samples=".length)) || 3) : 3;

const targets = ["/", "/en/", "/styles.min.css", ...(productPath ? [productPath] : [])];
const results = [];
for (const target of targets) {
  const readings = [];
  for (let i = 0; i < samples; i += 1) {
    const response = await fetch(new URL(target, origin), {
      signal: AbortSignal.timeout(20000),
    });
    await response.arrayBuffer();
    readings.push({
      cache: response.headers.get("cf-cache-status") || "missing",
      age: response.headers.get("age") || null,
      cacheControl: response.headers.get("cache-control") || null,
      ray: response.headers.get("cf-ray") || null,
      status: response.status,
    });
  }
  results.push({ path: target, readings });
  console.log(`[cache:check] ${target}: ${readings.map((r) => r.cache).join(" -> ")}`);
}

// The first request primes the edge: a MISS then HIT is a working cache, not a
// broken one. Counting only the last read answers the question the SLO asks
// ("does a repeat visitor get a cached response"), while the raw hitRate stays
// in the file so the priming cost remains visible. A 5xx is never a HIT.
const summary = summarizeCacheResults(results);
const snapshot = {
  generatedAt: new Date().toISOString(),
  origin,
  samples,
  ...summary,
  results,
};
await writeFile(path.join(root, "metrics-cache-hit.json"), `${JSON.stringify(snapshot, null, 2)}\n`, "utf8");
console.log(
  `[cache:check] ${summary.status}: HIT ${summary.hits}/${summary.total} (cold reads included); `
  + `steady-state ${summary.steadyStateHits}/${summary.steadyStateTotal} `
  + `(${Math.round(summary.steadyStateHitRate * 100)}%); 5xx ${summary.errors} `
  + `-> metrics-cache-hit.json`,
);

if (process.argv.includes("--strict")
  && (summary.errors > 0 || summary.steadyStateHits < summary.steadyStateTotal)) {
  process.exit(1);
}
