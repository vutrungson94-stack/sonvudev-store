// Google Rich Results check, run after deploy.
//
// Google's hosted Rich Results Test (search.google.com/test/rich-results) is an
// external service; this script does the same offline sanity locally so a
// regression fails here, and prints the exact hosted-test URL to open in a
// browser. It fetches a URL, extracts every JSON-LD block, validates JSON, and
// checks the fields Google needs for rich snippets on a shop.
//
//   node scripts/check-rich-results.mjs <url>/product/<slug>
//   npm run seo:rich-results -- $APP_URL

const base = (process.argv[2] || process.env.APP_URL || "").replace(/\/$/, "");
if (!base) { console.error("[rich-results] need a URL arg or APP_URL"); process.exit(1); }
const paths = process.argv.length > 3 ? process.argv.slice(3) : ["/", "/product/spark-capacity-tester-pro", "/free", "/blog"];

function extractJsonLd(html) {
  const blocks = [];
  const re = /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) blocks.push(m[1]);
  return blocks;
}
function flatten(json) {
  const out = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    out.push(node);
    if (Array.isArray(node["@graph"])) node["@graph"].forEach(visit);
  };
  visit(json);
  return out;
}
const hasType = (n, t) => {
  const ty = n["@type"];
  return Array.isArray(ty) ? ty.includes(t) : ty === t;
};

let failed = false;
for (const p of paths) {
  const url = `${base}${p}`;
  let html;
  try {
    const res = await fetch(url, { headers: { "user-agent": "rich-results-check" } });
    html = await res.text();
  } catch (e) { console.error(`[rich-results] FAIL fetch ${url}: ${e.message}`); failed = true; continue; }

  const nodes = [];
  for (const block of extractJsonLd(html)) {
    try { nodes.push(...flatten(JSON.parse(block.trim()))); }
    catch (e) { console.error(`[rich-results] FAIL invalid JSON-LD ${url}: ${e.message}`); failed = true; }
  }

  const problems = [];
  for (const n of nodes) {
    if (hasType(n, "Product") || hasType(n, "SoftwareApplication")) {
      const isProduct = hasType(n, "Product");
      if (!n.name) problems.push("Product missing name");
      if (!n.image) problems.push("Product missing image");
      if (!n.url) problems.push("Product missing url");
      if (isProduct) {
        const offers = Array.isArray(n.offers) ? n.offers : n.offers ? [n.offers] : [];
        if (!offers.length) problems.push("Product missing offers");
        for (const o of offers) {
          if (o.price == null) problems.push("Offer missing price");
          if (!o.priceCurrency) problems.push("Offer missing priceCurrency");
          if (!o.availability) problems.push("Offer missing availability");
        }
      }
    }
    if (hasType(n, "BreadcrumbList") && !Array.isArray(n.itemListElement)) problems.push("BreadcrumbList missing itemListElement");
    if (hasType(n, "Organization") && (!n.name || !n.url)) problems.push("Organization missing name/url");
  }

  const counts = {};
  for (const n of nodes) { const t = Array.isArray(n["@type"]) ? n["@type"].join("+") : n["@type"]; if (!t) continue; counts[t] = (counts[t] || 0) + 1; }
  if (problems.length) { failed = true; console.error(`[rich-results] FAIL ${url}: ${problems.join("; ")}`); }
  else console.log(`[rich-results] PASS ${url} types=${Object.entries(counts).map(([k, v]) => `${k}x${v}`).join(",") || "none"}`);
  console.log(`    hosted test: https://search.google.com/test/rich-results?url=${encodeURIComponent(url)}`);
}

if (failed) { console.error("[rich-results] FAIL"); process.exit(1); }
console.log("[rich-results] PASS local JSON-LD checks; verify hosted Google test after cache purge.");
