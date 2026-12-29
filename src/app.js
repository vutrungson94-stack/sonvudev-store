import express from "express";
import path from "node:path";
import { promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { env, isConfigured } from "./config.js";
import { ORDER_STATUSES, countOrders, countOrdersForProduct, dataDir, ensureSeed, findOrderByIdempotencyKey, findOrderByLicenseCode, getOrder, getProduct, getProductBySlug, isOrderOwner, isSellable, latestOrder, listOpenOrders, listOrders, listOrdersForRevenue, listProducts, listProductsWithLocaleCopy, listRefundedEmails, createOrder, updateOrder, deleteOrder, createProduct, updateProduct, deleteProduct, persistenceMode } from "./store.js";
import { supabaseRequest } from "./supabase-http.js";
import { slugify, truncateAtWord } from "./format.js";
import { paypalEnvironmentIsSet } from "./config.js";
import { createDownloadUrl, createUploadUrl } from "./r2.js";
import { captureOrder, createPayPalOrder, hashToken, newOrderId, newToken, paypalChargeForProduct, paymentMatchesOrder, readOrder, verifyWebhook } from "./paypal.js";
import { paymentInstructions, paymentOptions } from "./payments.js";
import { analyticsMeta, brandMeta, esc, fillCopy, fillPageTokens, groupProductsByFamily, isFreeProduct, pickRelatedProducts, localizeStaticHtml, pageTokenValues, renderAppPromo, renderFeed, renderFinderSection, renderGuideIndexJson, renderIndexCount, renderIndexFilters, renderIndexGrid, renderLlmsTxt, renderMerchantFeed, renderFreeProductsFeed, renderOgImage, renderProductPage, renderSponsorAd, adsenseMeta, monetagIppMeta, monetagMeta, monetagVignetteMeta, renderAdSenseUnit, renderStats, tokenMeta, verificationFile, verificationMeta, REFUND_POLICY_UPDATED } from "./pages.js";
import { assetUrl, isVersionedRequest } from "./lib/assets.mjs";
import { appendSponsorClick } from "./lib/sponsors.mjs";
import { inlineStyles } from "./lib/inline-styles.mjs";
import { rotationConfig, verifyRotationPayload, rotateCloudflareToken, confirmationPage, nextExpiry } from "./lib/cloudflare-rotation.mjs";
import { renderBlogPost, renderBlogIndex, renderBlogFeed, renderHomeBlogCards, loadBlogPosts, getBlogPostBySlug, EXTRA_BLOG_LOCALES, blogLocaleCodesForPost } from "./blog.js";
import { hasPayment, isClosed, isUnpaid, markOrderDelivered, markOrderPaid, paymentDeadline, sweeperRunning, voidPayment } from "./orders.js";
import { isLicenseCode, normaliseLicenseCode, licenseForOrder, planFor, scopeFor, PLANS, addMonths, gtestItem } from "./license.js";
import { notifyOrder, notifyMode, notifyFreeLead } from "./notify.js";
import { FREE_MAGNET, validFreeRequest, recordFreeLead, trialAlreadyClaimed } from "./freebies.mjs";
import { resolveCountry } from "./geo.js";
import { clientIp } from "./client-ip.js";
import { pingIndexNow, isIndexNowConfigured } from "./indexnow.js";
import { vndPerUsd } from "./rates.js";
import { createReview, listReviewsForProduct, reviewLimits } from "./reviews.js";
import { refuse } from "./refuse.js";
import { renderRobotsTxt } from "./robots.js";
import { adminThrottled, downloadThrottled, healthThrottled, tooManyAttempts, checkoutThrottled, freeDownloadThrottled, searchQueryThrottled, licenseThrottled } from "./rate-limit.js";
import { recordSearchQuery } from "./search-queries.mjs";
import { isTranslationConfigured as tIsConfigured, translateText, translateMissingKeys } from "./translate-service.mjs";
import { LOCALE_CODES, DEFAULT_LOCALE, FALLBACK_LOCALE, normalizeLocale, isSupportedLocale } from "./i18n-registry.mjs";
import { adminEntries, matchAdminToken } from "./admin-auth.js";
import { isEnabled } from "./feature-flags.js";
import { otelEnabled, exportSpan, otelStats } from "./otel.js";
import { canaryAssignment, canaryCookie, canaryClearCookie } from "./canary.js";
import { gitCommand } from "./lib/git.mjs";
import { recordLatency, latencyStats } from "./lib/latency.mjs";

const app = express();
const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const json = express.json({ limit: "1mb" });
// The commit a deploy is supposed to be serving. Render injects RENDER_GIT_COMMIT;
// Fly images have no .git, so the deploy command passes GIT_COMMIT as a build arg;
// everywhere else we ask git once at boot. /api/health reports it so the CI
// deployed-site gate can prove it is auditing THIS release and not the previous
// one - before this, the gate raced the deploy and audited whatever happened to
// be live.
const DEPLOYED_COMMIT = String(
  process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || gitCommand(["rev-parse", "HEAD"]) || "",
).trim();

// Language negotiation for first-time visitors.
//
// The storefront serves Vietnamese for an unprefixed URL that carries no stored
// preference, and each additional language under its own prefix: /en/, /de/, etc.
// When a human arrives at the homepage or a product page without a locale
// prefix we look at the device's default language (the first Accept-Language
// tag): a Vietnamese device keeps the unprefixed page, a shipped non-vi locale
// is sent to its own prefixed route, and a device language the shop does not
// ship is sent to English. Prefixed URLs are never rewritten by this.
//
// A *missing* header is not a vote for anything. The SEO gate and every crawler
// that asks without one were being 308'd into /en/ - which nothing served - so
// they followed the redirect into a 404. No header simply serves Vietnamese, the
// source language of the site. Bots are excluded by user-agent for the same
// reason: the Vietnamese page at the unprefixed URL is what gets indexed and
// audited, and hreflang carries the reader to the other editions.
/**
 * The visitor's device default language: the first Accept-Language tag, which is
 * what the browser sends from its own language settings (the server-side twin of
 * navigator.language). A shipped language answers in itself (registry normalises
 * case, region suffixes and zh-* -> zh-CN); a device language the shop does not
 * ship — pt-BR, ko-KR, it-IT — answers in English, the fallback locale (owner
 * request, 2026-12-09). That English fallback is safe now in a way it was not when
 * this function first existed: every redirect target is a real 200 route
 * (/en/product/<slug> exists like every other locale's), and the middleware
 * below never redirects a bot or a header-less request, so audits and crawlers
 * still receive the Vietnamese page at the unprefixed URL.
 *
 * A *missing* header, or a bare "*", is still not a vote for anything: both
 * return null and the Vietnamese source page answers, exactly as before.
 */
export function deviceLanguage(acceptLanguage) {
  const header = String(acceptLanguage || "");
  if (!header.trim()) return null;
  const first = header.split(",")[0].trim().split(";")[0].trim();
  if (!first || first === "*") return null;
  return isSupportedLocale(first) ? normalizeLocale(first) : FALLBACK_LOCALE;
}

// Crawlers and audit tools must never be handed the negotiation redirect: they
// are how the Vietnamese page is indexed and measured, and sending Googlebot or
// Lighthouse to the English URL would hide the x-default page from the very
// tools that verify it (the failure behind the old blanket "no browser-language
// redirect" rule). The bare "bot" alternative catches the named crawlers;
// lighthouse/pagespeed cover the audit tools a human would otherwise lose.
export const BOT_USER_AGENT_RE = /bot|crawler|spider|slurp|lighthouse|pagespeed|facebookexternalhit|meta-externalagent|headlesschrome.*lighthouse/i;
export const isBotUserAgent = (ua) => BOT_USER_AGENT_RE.test(String(ua || ""));

// Paths that answer for the whole shop and therefore are not locale-routes.
// The language redirect exists for a human who landed on the un-prefixed
// homepage or a content URL; it must not reach the crawlers' entry points, the
// answer engines' summaries, the share card, the brand mark or any static asset.
// A crawler that asks for /robots.txt with an English Accept-Language used to be
// sent to /en/robots.txt — which has no route at all — so the redirect turned
// every machine-readable file into a dead end and the SEO gate read the 308 as a
// failure. The exemption is by pattern because the static names are many and the
// list would rot the moment someone adds a new asset prefix.
const NON_LOCALE_PATH_PATTERNS = [
  /^\/robots\.txt$/i,
  /^\/sitemap\.xml$/i,
  /^\/llms\.txt$/i,
  /^\/feed\.json$/i,
  /^\/merchant-feed\.tsv$/i,
  /^\/free-products-feed\.tsv$/i,
  /^\/blog\.json$/i,
  /^\/og(\.|\/|$)/i,
  /^\/logo/i,
  /^\/img(\/|$)/i,
  /^\/favicon/i,
  /^\/site\.webmanifest$/i,
  /^\/apple-touch-icon/i,
  /^\/mask-icon/i,
  /^\/icon-/i,
];
const isNonLocalizedPath = (p) => NON_LOCALE_PATH_PATTERNS.some((re) => re.test(p));

/**
 * Where an unprefixed URL should be sent for this device, or null to serve it
 * as-is. Pure (path + two headers in, target path out) so the test suite can
 * hold the whole matrix without a server; the Cloudflare Worker carries the
 * same rule at the edge, ahead of its cache.
 *
 * Eligible paths are the homepage and every product page — the two URLs a
 * search result or a shared link actually lands a human on (owner request
 * 2026-12-09, applied to all products, not only the .NET updater in the
 * screenshot). Blog and legal paths keep their existing rules (stored choice
 * for the blog, Vietnamese at the unprefixed URL for legal pages); widening
 * this list is a separate decision, not a drive-by. A path that already
 * carries a locale prefix answers for itself and is never rewritten, and the
 * machine/asset paths stay exempt for the reason recorded on
 * NON_LOCALE_PATH_PATTERNS above: /en/og/<slug>.png has no handler.
 */
const NEGOTIATED_PRODUCT_PATH = /^\/product\/[^/]+$/;
/**
 * The language the reader explicitly picked in the switcher, read from the
 * `svd_lang` cookie public/i18n.js writes. null when absent or unsupported.
 * A choice has to outrank the device header: without it an English device
 * that selects Vietnamese is redirected back to /en/ forever, because
 * localStorage is invisible to this server and to the edge.
 */
export function chosenLanguage(cookieHeader) {
  const match = /(?:^|;\s*)svd_lang=([^;]*)/.exec(String(cookieHeader || ""));
  if (!match) return null;
  let value = match[1];
  try { value = decodeURIComponent(value); } catch (_) { /* keep raw */ }
  return isSupportedLocale(value) ? normalizeLocale(value) : null;
}
export function languageRedirectFor(pathname, acceptLanguage, userAgent, choice = null) {
  const path = String(pathname || "");
  const isRoot = path === "/" || path === "/index.html";
  if (!isRoot && !NEGOTIATED_PRODUCT_PATH.test(path)) return null;
  if (isNonLocalizedPath(path)) return null;
  if (isBotUserAgent(userAgent)) return null;
  const langMatch = path.match(/^\/([a-z]{2}(-[A-Za-z]{2})?)(?:\/|$)/);
  if (langMatch && LOCALE_CODES.some((c) => c.toLowerCase() === langMatch[1].toLowerCase())) return null;
  // An explicit choice replaces the device guess, but only by sending the
  // reader to that locale's own prefix (the unprefixed URL IS Vietnamese).
  if (choice) return choice === DEFAULT_LOCALE ? null : `/${choice}${path === "/index.html" ? "/" : path}`;
  const lang = deviceLanguage(acceptLanguage);
  if (!lang || lang === DEFAULT_LOCALE) return null;
  return `/${lang}${path === "/index.html" ? "/" : path}`;
}

function negotiateDeviceLanguage(req, res, next) {
  if (req.method !== "GET") return next();
  if (req.path.startsWith("/api") || req.path.startsWith("/admin")) return next();
  if (process.env.NODE_ENV === "test") return next();
  const target = languageRedirectFor(req.path, req.headers["accept-language"], req.headers["user-agent"], chosenLanguage(req.headers.cookie));
  if (!target) return next();
  const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  // 302, not the 308 the homepage redirect used: a device language can change,
  // and a permanent redirect would pin that browser to the old locale forever
  // (browsers cache 308 across sessions and ignore the new header). Vary keeps
  // any shared cache downstream from handing this answer to another device.
  res.set("Vary", "Accept-Language");
  res.set("Cache-Control", "no-store");
  return res.redirect(302, `${target}${qs}`);
}
// What the storefront and the public API are allowed to see of a product.
//
// The copy is filled on the way out, not on the way in, so a description that
// carries {{founder}} resolves to the owner named in configuration rather than to
// whatever spelling someone typed into the text field once. It is done here as well
// as on the rendered pages because the catalogue API feeds the product modal and the
// homepage grid, and a name that reads one way on the server and another way in the
// modal is the same defect in a smaller window.
const publicProduct = (product) => {
  if (!product) return null;
  const { fileKey, file_key, ...safe } = product;
  // Both naming conventions, because both are present: PostgREST hands back the
  // column names as they are, and fromProduct adds the camelCase spelling on top.
  // Filling only one of them left description_en coming out of the API with the
  // placeholder still in it while descriptionEn came out filled — the same field,
  // two answers, which is the defect this function exists to prevent.
  const copy = ["name", "shortDescription", "short_description", "description", "descriptionEn", "description_en", "shortDescriptionEn", "short_description_en", "seoTitle", "seo_title", "seoDescription", "seo_description", "seoTitleEn", "seo_title_en", "seoDescriptionEn", "seo_description_en"];
  const filled = { ...safe };
  for (const field of copy) if (typeof filled[field] === "string") filled[field] = fillCopy(filled[field]);
  for (const field of ["features", "featuresEn", "features_en"]) if (Array.isArray(filled[field])) filled[field] = filled[field].map(fillCopy);
  return filled;
};
const publicOrder = (order) => { if (!order) return null; const { accessTokenHash, access_token_hash, idempotencyKey, idempotency_key, notifications, ...safe } = order; return { ...safe, items: (safe.items || []).map(({ fileKey, file_key, ...item }) => item) }; };
// The three kinds of refund, and the amount each one is allowed to move.
//
// A defect or a duplicate is the shop's fault and returns everything. The third is
// the one the policy exists for — a buyer who has the file and has changed their
// mind — and it moves only the part the owner types in. The bounds are the whole
// point: an amount of zero would sell the software for nothing, an amount equal to
// the payment would refund in full against a policy that says not to, and anything
// above the payment would refund money that was never taken.
const REFUND_CATEGORIES = ["defect", "duplicate", "changed_mind"];
const refundAmountFor = (category, order, partial) => {
  const paid = Number(order?.paidAmount || order?.amount || 0);
  if (category !== "changed_mind") return paid;
  const amount = Number(partial);
  if (!Number.isFinite(amount) || amount <= 0 || amount >= paid) return null;
  return amount;
};

// The USD figure a buyer is actually charged, attached in front of the public
// copy of a product so a storefront read in English quotes the same number
// PayPal takes.
//
// It is resolved through paypalChargeForProduct — the same function checkout
// uses — rather than by dividing the shelf price by the raw rate. The raw
// division is a number nobody pays: checkout adds the rate margin first, so a
// page showing the raw conversion quotes low and the buyer discovers the real
// amount at the payment step.
//
// When there is no rate and no fallback the product is returned untouched. A
// missing priceUsd makes every caller render the VND shelf price, which is
// wrong for the language but is never a sum the buyer is not charged.
async function withUsdPrice(product) {
  if (!product) return product;
  if (String(product.currency || "VND").toUpperCase() !== "VND") return product;
  try {
    const { charge } = await paypalChargeForProduct(product);
    return { ...product, priceUsd: charge.amount, priceUsdCurrency: charge.currency };
  } catch {
    return product;
  }
}
// A countdown is only correct if it is measured against the server's clock, so
// the deadline and the server's own time always travel together.
const deadlinePayload = (order) => {
  const at = isUnpaid(order) && !isClosed(order) ? paymentDeadline(order) : null;
  return { expiresAt: at ? new Date(at).toISOString() : null, serverTime: new Date().toISOString() };
};
const text = (value, max = 180) => String(value || "").trim().slice(0, max);
// The four SEO fields are read as a search result, not as machine data. A hard
// slice at the cap cut a word in half and the live Spark title shipped as
// "...ổ đ"; these fields cut at a word boundary and keep the ellipsis inside the
// cap. Everything else keeps the hard slice so stored identifiers stay exact.
const SEO_FIELDS = new Set(["seoTitle", "seoDescription", "seoTitleEn", "seoDescriptionEn"]);
const seoText = (value, max) => truncateAtWord(String(value || "").trim(), max);
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const adminEntryFor = (req) => {
  const supplied = req.get("x-admin-token") || (req.get("authorization") || "").replace(/^Bearer\s+/i, "");
  return matchAdminToken(supplied, adminEntries(env.adminToken));
};
// GET is allowed for viewer and admin; mutations (POST/PATCH/PUT/DELETE) require admin.
// The old single token has no role and defaults to admin, so current tests and callers remain valid.
const admin = async (req, res, next) => {
  if (await adminThrottled(req)) {
    return res.status(429).json(refuse("api.err.rateLimited", "Quá nhiều yêu cầu. Vui lòng thử lại sau.", 429));
  }
  const entry = adminEntryFor(req);
  if (!entry) return res.status(401).json(refuse("api.err.unauthorized", "Không có quyền.", 401));
  req.admin = { name: entry.name, role: entry.role };
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS" && entry.role !== "admin") {
    return res.status(403).json(refuse("api.err.forbidden", "Vai trò viewer chỉ được đọc.", 403));
  }
  next();
};

// The health probe, open to anybody and limited like any other public route.
//
// A monitor has no admin token and cannot be given one, so this cannot simply be
// an admin route. It sets req.owner rather than refusing, so the route can answer
// an anonymous caller with the liveness facts and the owner with the whole
// configuration. The limit itself lives in src/rate-limit.js with every other one.
const adminOrHealth = async (req, res, next) => {
  if (await healthThrottled(req)) {
    return res.status(429).json(refuse("api.err.rateLimited", "Quá nhiều yêu cầu. Vui lòng thử lại sau.", 429));
  }
  req.owner = Boolean(adminEntryFor(req));
  next();
};

// Order ids are short, so a lookup endpoint without a limit would let anyone
// walk the id space. Limit logic lives in src/rate-limit.js so every route
// shares one window and tests can reset it; the comment about CGNAT/email split
// below explains the policy this wiring implements.
//
// Keyed rather than counted by IP alone, on purpose. Vietnamese mobile carriers
// put a lot of unrelated buyers behind one public address, so a limit read only
// by IP starts refusing real orders to whoever happens to be the eleventh buyer on
// that address. Counting the email as well splits the two abuse cases apart: one
// script on one machine walks many emails, and many machines behind one address
// hammer the same one. Each has its own budget, so blocking one does not starve
// the other.

app.set("trust proxy", env.trustProxy);
app.disable("x-powered-by");

// Answer an unprefixed homepage or product URL in the device's default
// language (e.g. /product/x -> /fr/product/x for a French browser, -> /en/...
// for a device language the shop does not ship). Paths that already carry a
// valid locale prefix (/fr/product/...) are left alone, and bots never see
// this. The Cloudflare Worker runs the same negotiation at the edge; this is
// the origin-side copy for requests that reach a host directly.
app.use(negotiateDeviceLanguage);

// Registration order is part of this middleware's contract: it must stay above
// the page routes below. A route that answers directly never calls next(), so a
// middleware added after those routes never sees GET /, /en/* or any rendered
// page — no access log line, no X-Trace-Id, no OTLP span.
// One line per request, with an id that also comes back on the error.
//
// There was no request log at all: the only things the process ever said were the
// five lines at boot and whatever an unhandled error printed. So "a buyer says it
// did not work" could not be turned into a question the logs could answer, and the
// first place anyone looked was PayPal's dashboard — which knows about a payment
// and nothing about the eleven requests around it.
//
// The id is the point. A buyer can read it off a failed checkout if it is shown to
// them, and one grep finds every line that request produced, including the ones
// from a worker or a sweep that happened in the middle. The id is taken from
// X-Request-Id when something upstream already set one, so a proxy's id and ours
// stay the same line.
//
// One line per request, not one per event. A shop's whole traffic is a handful of
// humans and their crawlers, and the log is read by a person.
app.use((req, res, next) => {
  const startedAt = process.hrtime.bigint();
  // Wall-clock start in Unix ms for OTLP. `startedAt` is process-monotonic
  // hrtime (nanoseconds since an arbitrary origin, NOT Unix epoch); OTLP
  // startTimeUnixNano/endTimeUnixNano must be nanoseconds since 1970-01-01,
  // so timestamps are taken from Date.now(), while hrtime stays for duration.
  const startedWallMs = Date.now();
  // The header is client-controlled and it is about to be written into the access
  // log and sent back on the response, so it is trimmed to the characters an id
  // is made of. Slicing alone left a caller free to put spaces and punctuation in
  // the one field every log line is searched by.
  const supplied = String(req.headers["x-request-id"] || "").trim();
  const requestId = /^[A-Za-z0-9._:-]{1,64}$/.test(supplied) ? supplied : crypto.randomUUID();
  req.requestId = requestId;
  const traceparent = String(req.headers["traceparent"] || "").trim();
  const traceMatch = /^00-([0-9a-f]{32})-([0-9a-f]{16})-/.exec(traceparent);
  const traceId = traceMatch ? traceMatch[1] : crypto.randomUUID().replace(/-/g, "");
  req.traceId = traceId;
  res.setHeader("X-Request-Id", requestId);
  res.setHeader("X-Trace-Id", traceId);
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - startedAt) / 1e6;
    // The duration is already measured for the log line; keep a bounded sample
    // of it so a running instance can report a real p95 on /api/status. Monitor
    // probes are excluded inside recordLatency — they are the instrument, not
    // buyer traffic. This is a live, since-boot window and is reported as such,
    // separate from the certified 30-day SLO evidence.
    recordLatency(ms, { path: req.path });
    // Skipped for the crawlers' asset requests, which is most of them: a 404 on a
    // .png is still logged, because that is the thing worth seeing, but a hit on
    // every stylesheet is noise that buries the one line that mattered.
    const query = req.originalUrl.includes("?") ? `${req.originalUrl.split("?")[0]}?…` : req.originalUrl;
    console.log(`${requestId} trace=${traceId} ${res.statusCode} ${req.method} ${query} ${ms.toFixed(1)}ms`);
    if (otelEnabled()) {
      exportSpan({
        traceId,
        spanId: crypto.randomUUID().replace(/-/g, "").slice(0, 16),
        name: `${req.method} ${req.path}`,
        // OTLP requires Unix epoch nanoseconds, not process-monotonic hrtime.
        startTimeUnixNano: String(BigInt(startedWallMs) * 1_000_000n),
        endTimeUnixNano: String(BigInt(Date.now()) * 1_000_000n),
        attributes: [
          { key: "http.method", value: { stringValue: req.method } },
          { key: "http.target", value: { stringValue: req.path } },
          { key: "http.status_code", value: { intValue: res.statusCode } },
        ],
      }).catch(() => {});
    }
  });
  next();
});

// Where the site canonically lives, read from APP_URL instead of written out.
// The same file also serves localhost and the test suite, so a redirect bound to
// one hard-coded domain stops matching the moment APP_URL changes, and the www
// copy quietly keeps serving a duplicate of every page.
const canonicalOrigin = (() => {
  try { return new URL(env.appUrl).origin; } catch { return ""; }
})();
const canonicalHost = (() => {
  try { return new URL(env.appUrl).hostname; } catch { return ""; }
})();
// localhost and IP hosts have no meaningful www twin, so nothing is redirected.
const wwwHost = canonicalHost && !/^(localhost|127\.|0\.0\.0\.0|\[?::1|.*\.local)$/i.test(canonicalHost) ? `www.${canonicalHost}` : "";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const AUTH_EXEMPT_ORIGIN_PATHS = new Set(["/api/paypal/webhook"]);
// Defence in depth: a cross-origin page must not be able to drive a mutation,
// even if it somehow obtains a token. PayPal's server does not send an Origin
// header and the webhook is authenticated by signature, so it is exempt.
app.use((req, res, next) => {
  if (SAFE_METHODS.has(req.method) || AUTH_EXEMPT_ORIGIN_PATHS.has(req.path)) return next();
  const origin = String(req.get("origin") || "").trim();
  if (!origin) return next();
  try {
    if (canonicalOrigin && new URL(origin).origin === canonicalOrigin) return next();
  } catch { /* blocked below */ }
  return res.status(403).json(refuse("api.err.badOrigin"));
});

// The slug that answers the site-wide share card at /og/<slug>.svg.
//
// It used to be the literal "sonvudev", written into the route: renaming BRAND_NAME
// made /og/sonvudev.svg 404 while every other page on the site carried the new name,
// so the one image a link preview depended on was the only thing still wearing the
// old brand. Derived from configuration instead, so it follows the name.
const siteCardSlug = slugify(env.brand.name) || "shop";

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  // API responses carry order data and one-time tokens; shared caches must not keep them.
  if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
  // Disable every powerful device feature the app never uses. Do not add the
  // Privacy Sandbox ad/attribution features here: Chrome no longer recognises
  // `attribution-reporting`, `private-aggregation`, `join-ad-interest-group`,
  // `run-ad-auction` or `browsing-topics`, so it ignores them and logs one
  // "Unrecognized feature" warning per token in the Issues panel. They disabled
  // nothing and only drowned real findings in noise. Do not widen any feature
  // without a product decision, and verify Cloudflare/edge Transform Rules add
  // nothing. (docs/QUALITY-L4-L5-BACKLOG.md P2)
  res.setHeader(
    "Permissions-Policy",
    ["camera=()", "microphone=()", "geolocation=()"].join(", "),
  );
  // No third-party script host is allowed by default. Cloudflare Web Analytics
  // is gone (reasons in src/pages.js analyticsMeta); GA4 is OPT-IN via
  // GA4_MEASUREMENT_ID, and only then Google tag/analytics hosts are opened
  // (see the conditional pushes above). A host allowed but never used is a hole.
  // Cloudflare can inject an inline JavaScript Detection loader into HTML when
  // Bot Management's JavaScript Detections are on. JSD is off for this zone (see
  // PUBLIC_PAGE_CACHE), but the nonce stays as defence in depth: the loader's
  // hash embeds the ray id, so it changes every request and cannot be
  // allowlisted, and 'unsafe-inline' is not an option here. Cloudflare parses the
  // CSP *header* and stamps its nonce onto injected scripts, so a fresh nonce per
  // response keeps script-src strict without breaking the check. Our own scripts
  // stay external and load through 'self'.
  const cspNonce = crypto.randomBytes(16).toString("base64url");
  const scriptSrc = ["'self'", `'nonce-${cspNonce}'`];
  const connectSrc = ["'self'", "https://*.r2.cloudflarestorage.com"];
  const imgSrc = ["'self'", "data:", "https://img.vietqr.io"];
  const frameSrc = ["https://www.youtube-nocookie.com", "https://www.youtube.com"];
  // GA4 (opt-in): nothing third-party is allowed unless a measurement id is
  // configured. Then only Google's tag/analytics endpoints are opened - no ads.
  if (String(env.site.ga4MeasurementId || "").trim()) {
    scriptSrc.push("https://www.googletagmanager.com");
    connectSrc.push("https://www.googletagmanager.com", "https://www.google-analytics.com", "https://*.google-analytics.com", "https://analytics.google.com", "https://*.analytics.google.com");
    imgSrc.push("https://www.googletagmanager.com", "https://www.google-analytics.com");
  }
  // AdSense (ADR-0004, opt-in the same way): CSP opens to Google's ad hosts
  // only when a publisher id is configured. With it unset no ad script loads
  // anywhere and this header is byte-identical to the no-ads policy.
  if (/^ca-pub-\d+$/.test(String(env.site.adsenseClient || "").trim())) {
    // fundingchoicesmessages is Google's consent message (Privacy & messaging):
    // AdSense loads its script on pages with an ad unit, and without the host the
    // browser refused it (owner's DevTools, 18/12/2026) - the consent dialog could
    // not show and the ad script kept running anyway.
    scriptSrc.push("https://pagead2.googlesyndication.com", "https://fundingchoicesmessages.google.com");
    connectSrc.push("https://pagead2.googlesyndication.com", "https://www.google.com");
    imgSrc.push("https://pagead2.googlesyndication.com", "https://googleads.g.doubleclick.net");
    frameSrc.push("https://googleads.g.doubleclick.net", "https://tpc.googlesyndication.com", "https://fundingchoicesmessages.google.com");
  }
  // Monetag (ADR-0005, opt-in như AdSense): SDK chỉ được phép tải khi có zone
  // id hợp lệ. Khi env trống header này byte-identical với chính sách không ads.
  if (/^\d+$/.test(String(env.site.monetagZoneId || "").trim())) {
    scriptSrc.push("https://quge5.com", "https://3nbf4.com");
    connectSrc.push("https://quge5.com", "https://3nbf4.com");
    imgSrc.push("https://quge5.com");
  }
  // Google Customer Reviews opt-in (owner decision 2026-12-09, opt-in like
  // GA4/AdSense): only when a numeric merchant id is configured does CSP open
  // to the survey loader (apis.google.com) and its render frame
  // (www.google.com). Nothing loads until public/gcr-optin.js runs after a
  // paid confirmation, and with the env unset this header is byte-identical
  // to the no-third-party policy.
  if (/^\d+$/.test(String(env.site.googleReviewsMerchantId || "").trim())) {
    scriptSrc.push("https://apis.google.com");
    connectSrc.push("https://www.google.com");
    frameSrc.push("https://www.google.com");
  }
  // The blog guide-video facade (public/blog-video.js) swaps its thumbnail for
  // a youtube-nocookie iframe only after an explicit click; the served HTML
  // contains no third-party frame, and no-JS keeps the plain YouTube link.
  //
  // Multitag fetches its configuration from ROTATING hosts (6opo.com,
  // e2ertt.com, vaimucuvikuwu.net observed 14/12) before it can inject the
  // winning network's script/frame/image. A fixed host allowlist kills it at
  // the first fetch — headless Edge logged `connect-src ... 6opo.com ...
  // blocked`, which is why the tag sat in the HTML with no ad ever rendering.
  // Widen ONLY the response that actually carries the Monetag tag, using the
  // tag itself as the marker so this stays correct wherever the tag is added.
  // Built AFTER every env gate above, so AdSense/GCR hosts stay in the policy.
  // Paid product and checkout pages have no tag, so they keep the strict
  // policy byte-for-byte (ADR-0004/0005).
  //
  // The In-Page Push loader (nap5k.com) follows the same rule: its marker is
  // the external /monetag-ipp.js tag, and only a response carrying one of the
  // ad tags receives the widened policy.
  const monetagMarker = /^\d+$/.test(String(env.site.monetagZoneId || "").trim()) ? monetagMeta() : "";
  const ippMarker = /^\d+$/.test(String(env.site.monetagIppZoneId || "").trim()) ? monetagIppMeta() : "";
  const vignetteMarker = /^\d+$/.test(String(env.site.monetagVignetteZoneId || "").trim()) ? monetagVignetteMeta() : "";
  const adMarkers = [monetagMarker, ippMarker, vignetteMarker].filter(Boolean);
  const policy = (relaxed) => {
    const s = relaxed ? [...scriptSrc, "https:"] : scriptSrc;
    const c = relaxed ? [...connectSrc, "https:"] : connectSrc;
    const i = relaxed ? [...imgSrc, "https:"] : imgSrc;
    const f = relaxed ? [...frameSrc, "https:"] : frameSrc;
    return `default-src 'self'; script-src ${s.join(" ")}; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src ${i.join(" ")}; connect-src ${c.join(" ")}; frame-src ${f.join(" ")}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;
  };
  const strictCsp = policy(false);
  const adCsp = adMarkers.length ? policy(true) : "";
  res.setHeader("Content-Security-Policy", strictCsp);
  if (adCsp) {
    const send = res.send.bind(res);
    res.send = (body, ...rest) => {
      if (typeof body === "string" && adMarkers.some((marker) => body.includes(marker))) res.setHeader("Content-Security-Policy", adCsp);
      return send(body, ...rest);
    };
  }
  if (req.secure) res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  next();
});

// Trailing-slash normalization. Every page had two addresses, /x and /x/, both
// answering 200 with byte-identical content, which Google read as duplicate pages
// and reported as "trang trùng lặp". The canonical tag on the slash version already
// pointed at the non-slash one, but a canonical is a hint; a 308 is a fact.
// Locale roots are the exception: /en and /en/ are both registered routes and
// /en/ is the canonical, so neither form is redirected — the canonical tag
// consolidates them. Registered before the page routes so no route ever renders
// a slash variant a second time.
app.use((req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD") return next();
  const p = req.path;
  if (p === "/") return next();
  const qs = req.url.includes("?") ? req.url.slice(req.url.indexOf("?")) : "";
  const localeRoot = /^\/([a-z]{2}(?:-[A-Za-z]{2})?)\/?$/i.exec(p);
  if (localeRoot && LOCALE_CODES.some((c) => c.toLowerCase() === localeRoot[1].toLowerCase())) {
    return next();
  }
  if (p.endsWith("/")) {
    return res.redirect(308, `${p.slice(0, -1)}${qs}`);
  }
  next();
});

app.get("/robots.txt", (_req, res) => {
  // Built by src/robots.js, which is also what scripts/seo-check.mjs asserts the
  // live file against. The list used to be written here and there, and /paypal-return
  // had already been added to one and forgotten in the other.
  res.type("text/plain").send(renderRobotsTxt(env.appUrl));
});

// AdSense authorisation file (ADR-0004): Google crawls /ads.txt to confirm
// this domain may sell its inventory. Served from env so the publisher id is
// never hard-coded into the repo; before an account exists this is a 404 and
// no crawler is misled. The seller tail below is the exact string Google
// shows in the dashboard for this account (screenshot, 2026-12-07) — an
// older long-form tail from memory was wrong and would have failed
// verification, which is why this line is asserted byte-for-byte in tests.
// /app-ads.txt is the AdMob twin of /ads.txt (same Google publisher account):
// AdMob reads it from the root of the developer website named on the app store
// listing to authorise the app's inventory. Same line, same env, one handler.
app.get(["/ads.txt", "/app-ads.txt"], (_req, res) => {
  const client = String(env.site.adsenseClient || "").trim();
  if (!/^ca-pub-\d+$/.test(client)) return res.status(404).type("text").send("Not found\n");
  const publisher = client.replace(/^ca-pub-/, "pub-");
  return res.type("text/plain").set("Cache-Control", "public, max-age=3600")
    .send(`google.com, ${publisher}, DIRECT, f08c47fec0942fa0\n`);
});

app.get("/site.webmanifest", (_req, res) => {
  // Served rather than committed as a static file, for the same reason the canonical
  // URL and the verification tags are: the name in here is the brand, and a brand
  // written into a JSON file is a second place to forget to change it. A manifest is
  // also what makes the shop installable and what names its icon on an Android home
  // screen, which is a slot the logo otherwise never reaches.
  //
  // Cached for a day rather than an hour: the content is the brand name, tagline and
  // icons, which change on the order of months, and a 1 KiB file that costs 611 ms
  // to regenerate on every cold request is the "Network dependency tree" cost the
  // preload hint in iconLinkMarkup() was added to remove. stale-while-revalidate
  // lets a repeat visit paint from cache while the next copy is fetched.
  res.set("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800").type("application/manifest+json").send(JSON.stringify({
    name: env.brand.name,
    short_name: env.brand.name,
    description: env.brand.description,
    lang: "vi",
    start_url: "/",
    scope: "/",
    display: "standalone",
    // The tile background is the brand dark from styles.css, and the mark on it is
    // the same mark the apple-touch-icon composites onto that same colour.
    background_color: "#0f2a22",
    theme_color: "#0f2a22",
    icons: [
      { src: assetUrl("/icon-192.png"), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: assetUrl("/icon-512.png"), sizes: "512x512", type: "image/png", purpose: "any" },
      // maskable asks the launcher to crop the icon to its own shape, which needs
      // the mark inside the safe zone rather than edge to edge. The source has the
      // mark filling the frame, so this points at the padded tile instead.
      { src: assetUrl("/apple-touch-icon.png"), sizes: "180x180", type: "image/png", purpose: "maskable" },
    ],
    // The pictures the install dialog shows.
    //
    // Without them Chrome says so, in DevTools and in the install prompt:
    // "Richer PWA install UI won't be available on desktop. Add at least one
    // screenshot with the form_factor set to wide" and the same for mobile. The
    // richer dialog shows the app's own pages instead of a plain icon.
    //
    // One wide and one narrow, because that is what the warning asks for: a
    // desktop gets the desktop picture and a phone gets the phone picture. They
    // are real screenshots of the storefront, taken by
    // scripts/make-pwa-screenshots.mjs — a drawing of the shop would be a lie
    // about what is being installed.
    screenshots: [
      {
        src: "/screenshots/desktop-1280x800.png",
        sizes: "1280x800",
        type: "image/png",
        form_factor: "wide",
        label: "Cửa hàng SonVuDev trên máy tính",
      },
      {
        src: "/screenshots/mobile-390x844.png",
        sizes: "390x844",
        type: "image/png",
        form_factor: "narrow",
        label: "Cửa hàng SonVuDev trên điện thoại",
      },
    ],
  }, null, 2));
});

// Site ownership for the search engines that will actually crawl this thing.
//
// Google accepts a meta tag or an HTML file at the site root, and the two are
// derived from the same string, so whichever method the dashboard hands out
// works here without a code change. Only the exact configured name is answered:
// a catch-all that served every /google*.html would publish an unbounded set of
// files that exist for nobody, and would hand a wrong token a plausible-looking
// proof of ownership.
//
// Bing is served the same way, with two differences worth knowing. Its meta tag
// is the method Bing's own help documents as reliable, and its file method is
// BingSiteAuth.xml whose body Bing generates per site — so there is nothing here
// to serve for that without guessing at the token's format. The ms<token>.txt
// route below is the older Bing format, kept because it costs nothing and only
// answers the exact configured name.
app.get(/^\/(google[0-9a-z]+\.html|ms[0-9a-z]+\.txt)$/i, (req, res, next) => {
  const name = req.path.slice(1);
  const google = verificationFile("google", ".html", env.site.googleVerification);
  const bing = verificationFile("ms", ".txt", env.site.bingVerification);
  const file = [google, bing].find((item) => item && item.name.toLowerCase() === name.toLowerCase());
  // Anything else falls through, so a real file in public/ that happens to match
  // the pattern is still served from there.
  if (!file) return next();
  res.type("text/plain").send(file.body);
});
// IndexNow proves ownership the same way: Bing fetches /<key>.txt and compares
// the body with the key it issued.
app.get(/^\/[0-9a-z-]{8,128}\.txt$/i, (req, res, next) => {
  const key = req.path.slice(1, -4);
  if (!env.site.indexNowKey || key.toLowerCase() !== env.site.indexNowKey.toLowerCase()) return next();
  res.type("text/plain").send(key);
});

// The admin panel is an internal page opened rarely, so a cached copy of its
// script sits in a browser for weeks. When a fix finally lands, the owner keeps
// running the old one and the panel silently does the wrong thing with no error
// anywhere. Freshness beats caching for a page nobody but the owner visits.
//
// Only the page tokens are substituted, and deliberately so: the panel is served as a
// file rather than through renderPage, so nothing else could be filled in there
// without handing the admin page the ownership tags and the catalogue the other
// pages get. The one thing it still had hardcoded was the shop's name.
app.get(["/admin", "/admin.html", "/admin.js"], async (_req, res) => {
  res.set("Cache-Control", "no-store");
  if (_req.path === "/admin.js") return res.sendFile(path.join(publicDir, "admin.js"));
  try {
    const html = await fs.readFile(path.join(publicDir, "admin.html"), "utf8");
    // Inline the stylesheet here too. renderPage() does it for every page, but
    // the admin panel is served as a file, so it was the one page still loading
    // /styles.min.css as a render-blocking request — which is what Lighthouse
    // reports as a "Render-blocking resource" and the critical path on the
    // admin page.
    res.type("html").send(inlineStyles(fillPageTokens(html, pageTokenValues({ page: "admin.html" }))));
  } catch (error) {
    console.error(error);
    res.sendFile(path.join(publicDir, "admin.html"));
  }
});

// The pages a search engine is meant to index, and what the server has to decide
// about each one. Everything else in public/ is a static file served untouched.
//
// Three things are filled in at serve time because none of them should be
// committed to a file: the origin every canonical and Open Graph URL is built
// from, the search engine ownership tags, and — on the homepage — the catalogue.
// A crawler reads the bytes this sends, so what it gets has to be the real
// products rather than three grey placeholders.
const indexablePages = {
  "index.html": { catalog: true },
  "terms.html": {},
  "privacy.html": {},
  "refund.html": {},
  "about.html": {},
  "contact.html": {},
  // /free lists every free product the admin published, so it needs the same
  // live catalogue as the homepage. Adding a price-0 product is the only step.
  "free.html": { catalog: true },
};
// The pages a buyer reaches after paying. Not indexable, so no ownership tag and
// no catalogue, but they quote the support address and that has to come from
// config: the same value is in the outgoing email, in the terms, and on three
// static pages, and a change made in one place used to leave the others pointing
// at an address nobody reads.
const supportPages = ["order.html", "paypal-return.html", "status.html"];
// Rendered but reached by their own route rather than by a bare filename.
//
// lookup.html carries {{support}} and 404.html carries {{year}}. Neither was in
// the table below, so express.static answered both from the file on disk and the
// substitution never ran: /lookup printed the literal "{{support}}" as the support
// address — on the recovery page, the one a PayPal buyer reaches after losing
// their session — and the 404 footer printed "© {{year}}". Every other gate was
// green, because the token name itself was known and only the page's route was
// not.
//
// So being rendered and being routed are now separate questions, and a file that
// carries a token has to be in the first list. See renderPage and the audit's
// "token chua noi" check, which reads this list rather than guessing.
const renderedPages = { ...Object.fromEntries(supportPages.map((file) => [file, {}])) };
const extraRendered = { "lookup.html": {}, "404.html": {} };
const served = { ...indexablePages, ...renderedPages, ...extraRendered };
const pageCache = new Map();
// Single-flight for a cold page: when the 60s TTL expires and 50 requests arrive
// together, they all wait on one render instead of each querying Supabase and
// rebuilding the same HTML. The map is cleared with the cache on a catalogue edit.
const pageInflight = new Map();
// Short-lived on purpose. A price change in the admin panel has to reach the
// bytes a crawler reads: a search result that shows last week's price is worse
// than no price, and the storefront's own script only ever sees the fresh copy.
const PAGE_TTL_MS = 60000;

// Rendered HTML pages (product, blog) are byte-identical for every visitor and
// are rebuilt from Supabase on every request without this. The cache is
// process-local, short-lived, and single-flight: a cold page is rendered once,
// not once per concurrent request. invalidatePages() clears it on every admin
// product/review mutation, so a price edit is never more than one request away.
const htmlCache = new Map();
const htmlInflight = new Map();
const HTML_TTL_MS = 300000;
// The test suite mutates the store directly (archive, refund, delete) and then
// reads the page back. A production cache would serve the pre-mutation bytes and
// turn those assertions into false failures. The cache is a production
// optimisation; tests always render from the current store.
const CACHE_ENABLED = process.env.NODE_ENV !== "test";

// Every rendered page is derived from the catalogue, and the catalogue is
// editable from the panel. Caching without this meant a price edit took up to a
// minute to reach the homepage, an hour to reach a share card, and left
// /llms.txt and /feed.json describing products at prices that no longer existed.
const invalidatePages = () => {
  pageCache.clear();
  pageInflight.clear();
  textCache.clear();
  htmlCache.clear();
  htmlInflight.clear();
};

async function renderPage(file, lang = DEFAULT_LOCALE, freeProductSlug = "") {
  // The slug is part of the key: /free?product=<slug> renders a different hero,
  // and a key that ignored the query served one product's hero to the next
  // visitor (and could poison the generic /free for a minute).
  const cacheKey = `${file}::${lang}${freeProductSlug ? `::${freeProductSlug}` : ""}`;
  if (CACHE_ENABLED) {
    const cached = pageCache.get(cacheKey);
    if (cached && Date.now() - cached.at < PAGE_TTL_MS) return cached.html;
    if (pageInflight.has(cacheKey)) return pageInflight.get(cacheKey);
  }
  const pending = (async () => {
    const template = await fs.readFile(path.join(publicDir, file), "utf8");
  // Optional rather than assumed: a file missing from the table is rendered with
  // no catalogue and no verification tags instead of throwing on the first read.
  const products = served[file]?.catalog ? await listProducts() : [];
  // The page tokens come from pageTokenValues() in src/pages.js — one list, one
  // builder — so a token the renderer fills can never be unknown to the audit or
  // the byte-level tests again. What follows the tokens is structure, not values:
  // verification tags, the catalogue and the counts, each derived from the same
  // product list the tokens describe.
  //
  // The language travels the same path for every static page, so a localized
  // route serves a page whose chrome and metadata actually belong to its reader
  // rather than a Vietnamese skeleton with a language prefix.
  const values = pageTokenValues({ products, reviewLimits, page: file, lang, freeProductSlug });
  // Only the homepage has the blog grid; loading the posts for every static page
  // would be a disk read per render with nothing to put it in.
  const homeBlogCards = file === "index.html" ? renderHomeBlogCards(loadBlogPosts(), lang) : "";
  // Ads never go on the pages a buyer reaches after paying (order, PayPal
  // return, status) nor on the 404/lookup recovery pages: an overlay there
  // competes with the one thing the visitor needs (their download or their
  // order lookup). Everything else keeps the same placement as AdSense.
  // Monetag overlays (IPP/Vignette) only belong where a free-product link is
  // the reason the visitor is here: the /free funnel page. Product pages add
  // them through isFreeProduct(product) in renderProductPage; blog posts do so
  // for the free-product guides below. The homepage and legal/about/contact
  // pages carry no ad overlay (ADR-0004/0005 + owner decision 2026-12-16).
  // AdSense (Auto Ads enabled in the dashboard) must not load on legal,
  // transactional, recovery or storefront-grid pages: Google's "Low value
  // content" / "Ads on screens without publisher content" policy forbids
  // Google-served ads there (2026-12-29 review). Only the /free funnel keeps
  // the loader alongside its manual unit; Monetag placement is unchanged.
  const adsAllowedOnStatic = file === "free.html";
  const filled = fillPageTokens(template, values)
    .replace("</head>", `${tokenMeta(lang)}\n${verificationMeta()}\n${brandMeta()}\n${analyticsMeta()}${adsAllowedOnStatic ? adsenseMeta() : ""}${monetagMeta()}${adsAllowedOnStatic ? `${monetagIppMeta()}${monetagVignetteMeta()}` : ""}\n</head>`)
    .replace(/(<span[^>]*class="product-count"[^>]*id="product-count"[^>]*>)[\s\S]*?(<\/span>)/, `$1${esc(renderIndexCount(products, lang))}$2`)
    .replace(/<!--filters:start-->[\s\S]*?<!--filters:end-->/, `<!--filters:start-->${renderIndexFilters(products, lang)}<!--filters:end-->`)
    .replace(/(<section class="stats wrap" id="stats">)([\s\S]*?)(<\/section>)/, (_all, open, _body, close) => {
      // The three counts come from the catalogue, so they are never stale. With
      // nothing on sale the strip is removed rather than zeroed — see renderStats.
      const stats = renderStats(products);
      if (!stats) return "";
      return `${open}<div data-stat="products"><strong><span id="stat-products">${stats.products}</span></strong><small data-i18n="stats.1">Sản phẩm đang bán</small></div><div data-stat="platforms"><strong><span id="stat-platforms">${stats.platforms}</span></strong><small data-i18n="stats.2">Nền tảng được hỗ trợ</small></div><div data-stat="releases"><strong><span id="stat-releases">${stats.releases}</span></strong><small data-i18n="stats.3">Bản phát hành đã xuất bản</small></div><div class="stats-note"><span class="spark">✦</span><p data-i18n="stats.note">Mỗi sản phẩm đều được làm ra để giải quyết một vấn đề thật.</p></div>${close}`;
    })
    .replace(/<!--catalog:start-->[\s\S]*?<!--catalog:end-->/, `<!--catalog:start-->${renderIndexGrid(products, lang)}<!--catalog:end-->`)
    // Task finder + the guide index the search dropdown reads from the page
    // itself (no request per keystroke — see public/search.js).
    .replace(/<!--finder:start-->[\s\S]*?<!--finder:end-->/, `<!--finder:start-->${renderFinderSection(products, lang)}<!--finder:end-->`)
    .replace(/<!--guide-index:start-->[\s\S]*?<!--guide-index:end-->/, `<!--guide-index:start-->${file === "index.html" ? renderGuideIndexJson(lang) : "[]"}<!--guide-index:end-->`)
    // The owner's own child math app, promoted on the Vietnamese homepage. No
    // script and no third party: the promo is a phone-frame screenshot plus
    // product facts, so CSP and the paid-page ad ban are untouched.
    .replace(/<!--app-promo:start-->[\s\S]*?<!--app-promo:end-->/, `<!--app-promo:start-->${renderAppPromo(lang)}<!--app-promo:end-->`)
    // The homepage blog grid used to be empty until public/app.js fetched
    // /blog.json. A crawler and a reader without JavaScript saw the heading and
    // no guide links, including the USB guide this site wants to rank. Render
    // the same cards on the server; the client still replaces the container.
    .replace('<div class="blog-cards" id="blog-cards"></div>', `<div class="blog-cards" id="blog-cards">${homeBlogCards}</div>`)
    // The ad placeholder renders the AdSense unit (ADR-0004): /free is one
    // product's page, but the unit is the same manual slot everywhere now —
    // no per-product scoping left to leak. Unconfigured (no ADSENSE_CLIENT /
    // ADSENSE_SLOT) it renders nothing rather than fabricating an ad.
    .replace(/<!--sponsor:start-->[\s\S]*?<!--sponsor:end-->/, `<!--sponsor:start-->${renderAdSenseUnit()}<!--sponsor:end-->`);
  // The stats strip carries data-i18n keys of its own; the localisation pass
  // fills the same placeholders the dictionary already owns.
    const html = inlineStyles(localizeStaticHtml(filled, { file, lang, values }));
    if (CACHE_ENABLED) pageCache.set(cacheKey, { at: Date.now(), html });
    pageInflight.delete(cacheKey);
    return html;
  })().catch((error) => {
    pageInflight.delete(cacheKey);
    throw error;
  });
  if (CACHE_ENABLED) pageInflight.set(cacheKey, pending);
  return pending;
}

// Public HTML is safe for a shared cache: pages contain no per-visitor data
// (orders and account pages are /api/* and no-store). Owner decision 2026-12-23,
// superseding the 2026-11-18 one-day TTL: a deploy must reach every reader at
// once without asking them to hard-refresh, and customers must not be stuck on
// yesterday's page. Revised 2026-12-25 for scale: browsers get `max-age=0`
// (they revalidate every load; Express sends an ETag, so an unchanged page is
// a cheap 304), while SHARED caches may serve the response for `s-maxage=300`
// and refresh in the background (stale-while-revalidate), with stale-if-error
// preserving the failover from 18/11. `no-cache` was replaced by `max-age=0`
// because no-cache also forces EDGE revalidation on every request, defeating
// the shared-cache TTL (and Tiered Cache aggregation) under load. A verified
// deploy still purges the edge (checks.yml), so the 300s window does not pin
// a stale release after a deploy.
// Do NOT add `no-transform`. It stopped Cloudflare from injecting the JavaScript
// Detection loader (/cdn-cgi/challenge-platform/scripts/jsd/main.js), but it also
// stopped Brotli: the 116 KB page travelled uncompressed. Since 2026-11-20 JSD is
// disabled at the zone (bot_management.enable_js=false), so there is no loader to
// block and the edge compresses this HTML to ~27 KB. Check that zone setting
// before re-adding it: if JSD is ever turned back on, its deprecated Chrome APIs
// drop live Best Practices to 81 again (gate: 0.90), and `no-transform` is the
// fallback. Only HTML uses this constant; CSS/JS/images keep their own cache.
const PUBLIC_PAGE_CACHE = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400, stale-if-error=2592000";

const sendPage = (file, lang = DEFAULT_LOCALE) => async (req, res) => {
  try {
    // /free?product=<slug> renders that product's hero (see renderPage), so the
    // slug is a render input validated like the free-download API validates it,
    // never a client-only hint the cached HTML could ignore.
    const rawSlug = file === "free.html" ? String(req.query?.product || "") : "";
    const freeProductSlug = /^[a-z0-9][a-z0-9_-]{0,79}$/i.test(rawSlug) ? rawSlug : "";
    res.set("Cache-Control", PUBLIC_PAGE_CACHE).type("html").send(await renderPage(file, lang, freeProductSlug));
  } catch (error) {
    console.error(error);
    // A broken template must not take the storefront down with it.
    res.sendFile(path.join(publicDir, file));
  }
};

// The 404 page. Declared here, next to the routes that use it, because one of
// them does: /404.html is a real file in public/, so express.static answers it
// before the catch-all ever runs and hands back the raw template. The one URL
// where someone is already lost is not the place to show them "© {{year}}".
const notFound = async (_req, res) => {
  try {
    // A 404 for an arbitrary URL is a statement about this instant, not about
    // the URL forever: a file can ship in the next deploy. The one-day public
    // cache it used to carry pinned /monetag-ipp.js as missing at the edge for
    // a day after the deploy that added it, and the browser refused the loader
    // as text/html. Five minutes absorbs crawlers hammering a dead link
    // without outliving a release. The real /404.html page keeps the long
    // cache below: it exists on purpose and the edge failover depends on it.
    res.status(404).set("Cache-Control", "public, max-age=300").type("html").send(await renderPage("404.html"));
  } catch (error) {
    console.error(error);
    res.status(404).sendFile(path.join(publicDir, "404.html"));
  }
};
// /404.html is a real page a visitor or crawler can ask for on purpose; it
// keeps the long shared cache (stale-if-error) that the edge failover relies
// on. Only the 404 answer for an arbitrary unknown URL is short-lived.
const notFoundPage = async (_req, res) => {
  try {
    res.status(404).set("Cache-Control", PUBLIC_PAGE_CACHE).type("html").send(await renderPage("404.html"));
  } catch (error) {
    console.error(error);
    res.status(404).sendFile(path.join(publicDir, "404.html"));
  }
};
for (const file of Object.keys(served)) {
  // 404.html and lookup.html are registered below, at the URLs they should answer
  // on. Giving them the generic bare-name routes here would add a /404 that means
  // "found", and duplicate the one lookup already has.
  if (file in extraRendered) continue;
  // index.html answers on "/" and, deliberately, on its own name too. The bare
  // filename is a real file in public/, so express.static would otherwise answer
  // /index.html with the raw template — tokens, links and all — after the home
  // page had been rendering correctly for years. It was the one URL in the project
  // where a person could paste the address bar they were given and get a different
  // page from the one they were looking at.
  if (file === "index.html") {
    // Vietnamese homepage answers under the root, unprefixed.
    app.get(["/", "/index.html"], sendPage(file, "vi"));
    // One real homepage per supported locale, rendered by the server in that
    // language: html lang, title, description, canonical, hreflang and the
    // page's own words. /en/ exists too - the redirect sends English readers
    // to it, and a redirect to a 404 is a deindexed homepage.
    for (const lang of LOCALE_CODES.filter((code) => code !== "vi")) {
      app.get(`/${lang}/`, sendPage(file, lang));
      app.get(`/${lang}`, sendPage(file, lang));
    }
    continue;
  }
  app.get(`/${file}`, sendPage(file));
  app.get(`/${file.replace(/\.html$/, "")}`, sendPage(file));
  // The vi routes already answered above for every file in `served`. Only the
  // indexable legal pages also answer under their locale prefix; support pages
  // and the 404 stay unprefixed (they are vi/en runtime pages, and a localized
  // URL pointing at Vietnamese bytes is worse than no localized URL).
  if (["about.html", "terms.html", "privacy.html", "refund.html", "contact.html", "status.html", "free.html"].includes(file)) {
    for (const lang of LOCALE_CODES.filter((code) => code !== "vi")) {
      app.get(`/${lang}/${file}`, sendPage(file, lang));
      app.get(`/${lang}/${file.replace(/\.html$/, "")}`, sendPage(file, lang));
    }
  }
}
// The recovery form, served by the renderer rather than by express.static: it
// prints the support address, and the raw file leaves {{support}} in the markup
// for the dictionary to resolve to a literal. This is the page a PayPal buyer
// reaches after losing their session.
app.get(["/lookup", "/lookup.html"], sendPage("lookup.html"));
// Localized footers link to /<lang>/lookup; registering only the bare route
// turned that link into the 404 page a buyer sees after losing their session.
for (const lang of LOCALE_CODES.filter((code) => code !== "vi")) {
  app.get(`/${lang}/lookup`, sendPage("lookup.html", lang));
  app.get(`/${lang}/lookup.html`, sendPage("lookup.html", lang));
}
app.get("/404.html", notFoundPage);
// The order page is reached as /order/<id> — the lookup form and the PayPal
// return both link that shape. Registering only /order and /order.html left the
// page a buyer actually lands on being served as a raw file, with the template
// tokens still in it and the substituted values never applied.
app.get("/order/:id", sendPage("order.html"));

// Machine-readable entry points.
//
// Both are one route over the live catalogue and nothing else. An answer engine
// asked what this shop sells would otherwise have to read three product pages to
// answer it; here it is one fetch. Neither is a substitute for the pages — they
// exist so a crawler that wants structure can get it without parsing a hero
// image and a testimonial.
//
// The shared TTL exists so a price edit in the panel cannot leave these quoting
// numbers the shop no longer honours. invalidatePages() clears both.
const textCache = new Map();
const TEXT_TTL_MS = 60000;
const cachedText = async (key, build) => {
  if (!CACHE_ENABLED) return build(await listProducts());
  const hit = textCache.get(key);
  // Cache hits must return the rendered value, not the wrapper object;
  // the first request returns a string/object, but a second request inside 60s
  // used to return the wrapper and double-encode /llms.txt and /feed.json.
  if (hit && Date.now() - hit.at < TEXT_TTL_MS) return hit.value;
  const value = build(await listProducts());
  textCache.set(key, { at: Date.now(), value });
  return value;
};

// The same idea for a whole rendered HTML page. `build` returns the HTML string,
// or null for a 404 (a null is never cached — a product that becomes sellable
// again must not stay a 404 because of a cold cache). A concurrent miss waits on
// the same promise instead of each rendering the page again.
const cachedHtml = async (key, build, ttl = HTML_TTL_MS) => {
  if (!CACHE_ENABLED) return build();
  const hit = htmlCache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  if (htmlInflight.has(key)) return htmlInflight.get(key);
  const promise = Promise.resolve()
    .then(build)
    .then((value) => {
      htmlInflight.delete(key);
      if (value == null) return value;
      htmlCache.set(key, { at: Date.now(), value });
      if (htmlCache.size > 200) {
        const oldest = htmlCache.keys().next().value;
        if (oldest !== undefined) htmlCache.delete(oldest);
      }
      return value;
    })
    .catch((error) => {
      htmlInflight.delete(key);
      throw error;
    });
  htmlInflight.set(key, promise);
  return promise;
};

app.get("/llms.txt", async (_req, res, next) => {
  try {
    res.set("Cache-Control", "public, max-age=3600").type("text/plain; charset=utf-8")
      .send(await cachedText("llms", renderLlmsTxt));
  } catch (error) { next(error); }
});

app.get("/feed.json", async (_req, res, next) => {
  try {
    res.set("Cache-Control", "public, max-age=3600").type("application/json")
      .send(await cachedText("feed", renderFeed));
  } catch (error) { next(error); }
});

app.get("/merchant-feed.tsv", async (_req, res, next) => {
  try {
    // Keep the feed in step with the catalogue: the server cache already
    // invalidates on a product edit (invalidatePages), and a short edge TTL
    // means Google Merchant Center's next fetch - and any manual re-fetch -
    // sees the new price instead of a value up to an hour old. A product
    // flipped to 0/free is removed from this GMC feed; discovery then moves to
    // `/free-products-feed.tsv` (not a GMC shopping feed).
    res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
      .type("text/plain; charset=utf-8")
      .send(await cachedText("merchant-feed", renderMerchantFeed));
  } catch (error) { next(error); }
});

app.get("/free-products-feed.tsv", async (_req, res, next) => {
  try {
    // Separate discovery feed for free/lead-magnet products. This is NOT a
    // Google Merchant Center shopping feed: GMC `/merchant-feed.tsv` excludes
    // these because it requires a positive price.
    res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
      .type("text/plain; charset=utf-8")
      .send(await cachedText("free-products-feed", renderFreeProductsFeed));
  } catch (error) { next(error); }
});

app.get("/blog.json", async (_req, res, next) => {
  try {
    const posts = loadBlogPosts();
    // The homepage reads locale extension fields from this feed. A cached copy
    // from before a translation was added made every non-vi reader see English
    // cards until someone purged the edge by hand.
    res.set("Cache-Control", "no-store").type("application/json")
      .send(renderBlogFeed(posts));
  } catch (error) { next(error); }
});

// Popularity for the "other products" strip. There is no view counter, so the
// honest proxy is paid orders: every paid order is a download. Cached briefly
// because the strip only needs a rough ranking and each product page would
// otherwise rescan the order history.
let popularityCache = { at: 0, byFamily: {} };
async function productPopularity(products) {
  if (Date.now() - popularityCache.at < 10 * 60 * 1000) return popularityCache.byFamily;
  const familyOf = new Map((products || []).map((item) => [String(item.id),
    String(item.itemGroupId || item.item_group_id || item.slug || item.id)]));
  const byFamily = {};
  try {
    for (const order of await listOrdersForRevenue()) {
      const paid = Number(order.paidCount || order.paid_count || 0) > 0
        || ["paid", "delivered"].includes(String(order.status || ""));
      if (!paid) continue;
      for (const line of order.items || []) {
        const family = familyOf.get(String(line.productId || line.id || ""));
        if (family) byFamily[family] = (byFamily[family] || 0) + 1;
      }
    }
  } catch (error) {
    // No popularity data is not an error for the strip: it just goes uniform.
    console.warn(`[related] popularity unavailable: ${error.message}`);
  }
  popularityCache = { at: Date.now(), byFamily };
  return byFamily;
}

/**
 * The product page, in whichever language the URL asks for.
 *
 * The English copy has been in the database since the columns were added, and the
 * browser has used it since the storefront got a language switch — but the server
 * rendered Vietnamese only. So an assistant asked in English could find the page
 * and still had nothing quotable on it. One renderer, two languages, one source
 * of truth for the wording.
 */
const productPage = (lang) => async (req, res) => {
  try {
    const html = await cachedHtml(`product:${lang}:${req.params.slug}`, async () => {
      const product = await getProductBySlug(req.params.slug);
      // A draft, or one with no file behind it, must read as a 404 rather than as a
      // noindex page: the second is a page Google has already been told about, and
      // leaving it reachable invites the URL being kept and re-submitted.
      //
      // Rendered through the same 404 handler as every other missing page. This
      // used to sendFile the raw template, so /product/<anything> answered with
      // the literal {{brandWordmark}} and {{year}} while every other 404 was
      // substituted — a leak no file-based check could see, because the file on
      // disk is meant to carry those tokens.
      if (!isSellable(product)) return null;
      const reviews = await listReviewsForProduct(product.id);
      const products = await listProducts();
      // "Sản phẩm khác": one card per OTHER family, a few of them, weighted by
      // measured sales so a popular family appears more often without pinning
      // the same strip forever (owner 23/12).
      const related = pickRelatedProducts(products, product, { limit: 4, popularity: await productPopularity(products) });
      // The family page is the product page itself: one edition lists its siblings.
      const family = groupProductsByFamily(products || []).find((group) => group.family === String(product.itemGroupId || product.item_group_id || product.slug));
      return renderProductPage(product, lang, reviews, related, family?.members || []);
    });
    if (html == null) return notFound(req, res);
    res.set("Cache-Control", PUBLIC_PAGE_CACHE).type("html").send(html);
  } catch (error) {
    console.error(error);
    try {
      res.status(500).type("html").send(await renderPage("404.html"));
    } catch {
      res.status(500).sendFile(path.join(publicDir, "404.html"));
    }
  }
};
app.get("/product/:slug", productPage("vi"));
app.get("/en/product/:slug", productPage("en"));
// Product pages for all supported locales. Non-vi/en locales get the
// per-locale asset overlaid on the English columns inside renderProductPage,
// so a reader sees the translations that exist rather than English text under
// a translated heading.
for (const lang of EXTRA_BLOG_LOCALES) app.get(`/${lang}/product/:slug`, productPage(lang));

// Blog routes — dynamic, served from src/blog-posts/*.json (shipped content).
// A missing post is treated as 404 so a typo in the slug never publishes
// an empty page to crawlers.
const blogPage = (lang) => async (req, res) => {
  try {
    const post = getBlogPostBySlug(req.params.slug);
    if (!post) return notFound(req, res);
    // A stub locale (title present but only a truncated English fallback body)
    // would publish a thin duplicate page with ads. Hreflang/sitemap already
    // exclude it via blogLocaleCodesForPost; the route must agree and funnel
    // the visitor to the real English article instead (AdSense low-value fix).
    if (lang !== "vi" && !blogLocaleCodesForPost(post).includes(lang)) {
      return res.redirect(308, `${canonicalOrigin}/en/blog/${encodeURIComponent(post.slug)}`);
    }
    const html = await cachedHtml(`blog:${lang}:${req.params.slug}`, async () => {
      // The catalogue feeds the in-article ProductCalloutBox (no network call
      // inside the renderer).
      return renderBlogPost(post, lang, await listProducts());
    }, 300000);
    if (html == null) return notFound(req, res);
    res.set("Cache-Control", PUBLIC_PAGE_CACHE).type("html").send(html);
  } catch (error) {
    console.error(error);
    res.status(500).sendFile(path.join(publicDir, "404.html"));
  }
};
const blogIndexPage = (lang) => async (_req, res) => {
  try {
    const html = await cachedHtml(`blog-index:${lang}`, () => renderBlogIndex(loadBlogPosts(), lang), 300000);
    return res.set("Cache-Control", PUBLIC_PAGE_CACHE).type("html").send(html);
  } catch (error) {
    console.error(error);
    return res.status(500).sendFile(path.join(publicDir, "404.html"));
  }
};

app.get("/blog", blogIndexPage("vi"));
app.get("/en/blog", blogIndexPage("en"));
for (const lang of EXTRA_BLOG_LOCALES) app.get(`/${lang}/blog`, blogIndexPage(lang));

app.get("/blog/:slug", blogPage("vi"));
app.get("/en/blog/:slug", blogPage("en"));
// Non-Vietnamese locales share English blog content; the static pages translate
// client-side, but the blog is server-rendered and only authored in vi/en.
for (const lang of EXTRA_BLOG_LOCALES) app.get(`/${lang}/blog/:slug`, blogPage(lang));

app.get("/og/:slug.svg", async (req, res, next) => {
  try {
  // A clean site-wide card, so a link shared without a product still previews.
  // The price used to be written into this line as "Từ 99.000₫" and the platform
  // and version as literals, so a shop that changed either kept publishing the
  // old numbers. There is no price here at all: a card that invents a number is
  // worse than a card that states none. The platform, version and price
  // fallbacks live in the generator, so this call no longer repeats them.
  //
  // The language is an optional query parameter rather than a second route: the
  // card renders in the language it is asked for, and an English page that
  // hands this URL to a crawler can say so.
  if (req.params.slug === siteCardSlug) {
    return res.set("Cache-Control", "public, max-age=3600").type("image/svg+xml").send(renderOgImage({ name: env.brand.name }, req.query.lang === "en" ? "en" : "vi"));
  }
  const product = await getProductBySlug(req.params.slug);
  // isSellable rather than a second copy of its rule. The rule — active, has a
  // file, storage configured — was written out inline here and once more in
  // renderProductPage's caller, and a third time with a different order of the
  // same three conditions further down. Three spellings of one rule means a change
  // to it has to find all three, and the one nobody found is a product page that
  // renders for something with no file behind it.
  if (!isSellable(product)) return res.status(404).type("text/plain").send("Not found");
  res.set("Cache-Control", "public, max-age=3600");
  res.type("image/svg+xml").send(renderOgImage(product, req.query.lang === "en" ? "en" : "vi"));
  } catch (error) { next(error); }
});

app.get("/sitemap.xml", async (_req, res, next) => {
  try {
  const base = env.appUrl.replace(/\/$/, "");
  // Sitemap review 2026-12-23 (owner): submit the pages that earn a search
  // entry, not a mirror of every route. Legal/about/contact stay reachable
  // through the footer for people and crawlers, but they are not submitted.
  // changefreq/priority are gone: Google ignores both. lastmod is emitted
  // only where a real per-URL modification date exists (blog posts).
  const staticPages = [
    { path: "" },
    // The free magnet is a keyword-rich landing page (its own h1 says
    // "kiểm tra dung lượng thật"), so it is submitted.
    { path: "/free" },
  ];
  const urlFor = (slug, code) => `${base}${code === "vi" ? "" : `/${code}`}${slug || "/"}`;
  const staticAlternates = (slug) => LOCALE_CODES
    .map((code) => `<xhtml:link rel="alternate" hreflang="${code}" href="${urlFor(slug, code)}"/>`)
    .join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${urlFor(slug, "vi")}"/>`;
  const urls = [];
  for (const entry of staticPages) {
    for (const code of LOCALE_CODES) {
      urls.push(`<url><loc>${urlFor(entry.path, code)}</loc>${staticAlternates(entry.path)}</url>`);
    }
  }
  // A product that is not on the sitemap cannot be found, so this is built from
  // the live catalogue rather than from a list someone has to remember to edit.
  // The filter is the storefront's own (isSellable), so a page nobody can buy
  // can never be submitted to Google.
  //
  // Every supported locale contributes its own URL with hreflang pointing at
  // all siblings. A sitemap that lists only the Vietnamese page tells a crawler
  // the six other copies are duplicates to be dropped, which is the opposite of
  // what the multi-language setup is for. The English copy is only indexed when
  // the product actually has English text, so an English URL that serves
  // Vietnamese prose is never offered as a translation.
  const localeUrl = (slug, code) => `${base}${code === "vi" ? "" : `/${code}`}/product/${encodeURIComponent(slug)}`;
  // hreflang is emitted for exactly the URLs this sitemap lists - declaring a
  // sibling that is not submitted (or serves another language) is the
  // "conflicting declarations" the review found. Per-locale copy comes from the
  // locale assets themselves (store owns that read).
  const localeCopies = await listProductsWithLocaleCopy();
  // No product <lastmod>: every catalogue sync rewrites updated_at for every
  // row, so the tag would say "all products changed today" after each push and
  // Google learns to ignore it. Omitted beats wrong.
  for (const product of (await listProducts()).filter(isSellable)) {
    const codes = ["vi"];
    const hasEnglish = String(product.descriptionEn || "").trim() || String(product.shortDescriptionEn || "").trim() || (Array.isArray(product.featuresEn) && product.featuresEn.length);
    if (hasEnglish) codes.push("en");
    for (const lang of EXTRA_BLOG_LOCALES) {
      if (localeCopies.get(product.slug)?.has(lang)) codes.push(lang);
    }
    const alternates = codes
      .map((code) => `<xhtml:link rel="alternate" hreflang="${code}" href="${localeUrl(product.slug, code)}"/>`)
      .join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${localeUrl(product.slug, "vi")}"/>`;
    for (const code of codes) urls.push(`<url><loc>${localeUrl(product.slug, code)}</loc>${alternates}</url>`);
  }
  for (const post of loadBlogPosts()) {
    const updated = post.modified || post.published;
    const lastmod = updated ? `<lastmod>${new Date(updated).toISOString().slice(0, 10)}</lastmod>` : "";
    // One <url> per really-translated locale: every post ships title AND content
    // in all seven languages (reviewed 23/12), so all seven stay. A post with a
    // missing translation is gated out by blogLocaleCodesForPost.
    const codes = blogLocaleCodesForPost(post);
    const blogLoc = (code) => `${base}${code === "vi" ? "" : `/${code}`}/blog/${encodeURIComponent(post.slug)}`;
    const alternates = codes
      .map((code) => `<xhtml:link rel="alternate" hreflang="${code}" href="${blogLoc(code)}"/>`)
      .join("") + `<xhtml:link rel="alternate" hreflang="x-default" href="${blogLoc("vi")}"/>`;
    for (const code of codes) {
      urls.push(`<url><loc>${blogLoc(code)}</loc>${lastmod}${alternates}</url>`);
    }
  }
  // A crawler re-reads the sitemap on its own schedule; a short shared cache
  // keeps a burst of fetches (and a Googlebot retry storm) off the origin.
  res.set("Cache-Control", "public, max-age=600");
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join("")}</urlset>`);
  } catch (error) { next(error); }
});

// Canary routing. A deterministic slice of traffic is tagged as canary and, from
// the next request on, Caddy routes that visitor to a second instance running the
// candidate build (deploy/Caddyfile.canary). The cookie is the contract between
// this middleware and the proxy; the percentage is read through src/canary.js so
// deploy/canary.sh can widen or roll back a rollout without a restart.
//
// This middleware must stay registered once, at startup. It used to sit inside
// the request logger above - every request appended another copy to the Express
// stack, so the router grew for as long as the process lived.
const deploymentChannel = process.env.DEPLOY_CHANNEL === "canary" ? "canary" : "stable";
app.use((req, res, next) => {
  const assignment = canaryAssignment(req);
  res.setHeader("X-Deployment-Channel", deploymentChannel);
  res.setHeader("X-Canary-Assignment", assignment.assignment);
  if (assignment.assign) res.append("Set-Cookie", canaryCookie());
  else if (assignment.clear) res.append("Set-Cookie", canaryClearCookie());
  req.deploymentChannel = deploymentChannel;
  req.canaryAssignment = assignment.assignment;
  next();
});

app.use((req, res, next) => {
  if (wwwHost && req.hostname === wwwHost) return res.redirect(308, `${canonicalOrigin}${req.originalUrl}`);
  next();
});
// Short link for buyers, e.g. /order/SVD-XXXX. The page reads the token from
// sessionStorage, so it is a viewer rather than an entry point. It goes through
// the renderer like every other page, because this is the shape the lookup form
// and the PayPal return both link to: serving the raw file here left the real
// order page carrying template tokens that nothing would ever replace.
// Static assets only: css, js, images, fonts, the og card.
//
// `extensions: ["html"]` used to be here, which quietly added a second,
// unrendered way to reach every page. With it on, /index.html and /index answered
// from disk while / answered from renderPage — so the homepage had two addresses
// and one of them returned the raw template, links pointing at {{site}} and a
// footer reading {{year}}. No route was registered for it, so every check that
// read the route list saw a clean page.
//
// Every multi-shape URL the shop wants is registered above, explicitly. Anything
// not registered now falls through to the 404 page, which is rendered — so a URL
// that does not exist cannot hand a visitor a page with its own variables still
// inside it.
// Five minutes, not an hour.
//
// A stylesheet fix that takes an hour to reach a browser is indistinguishable from
// a fix that did not work: the deploy lands, every gate is green, and the person
// who just shipped it is told the page is still wrong. That cost was paid twice
// here before the cause turned out to be this header rather than the CSS — and the
// second time it was this line of reasoning that found it.
//
// express still sends ETag and Last-Modified, so a revalidation is a 304 with no
// body. Static assets (CSS, JS, images, fonts) are fingerprinted by their content
// through the build, so they can be cached for a year — repeat visits reuse them
// from the browser cache and LCP/render-blocking metrics improve. A deploy ships
// new file names through the build, so stale assets are never served.
//
// The fingerprinted URL carries its version as a query string (?v=<content
// hash>), so the file on disk keeps its name and the query is what busts the
// cache. A request that carries such a version is immutable by definition: the
// bytes behind that URL can never change again, because a change to the file
// changes the hash and therefore the URL. An unversioned request keeps the
// ordinary one-year policy, because nothing guarantees it will not change.
// The browser's locale list is published from the same registry that owns the
// routes (src/i18n-registry.mjs), never typed into a second file. It is a real
// same-origin script — CSP forbids inline scripts — and versioned by the hash of
// its own bytes so a locale change busts the cache exactly like any other asset.
app.get("/locale-registry.js", (_req, res) => {
  const body = `window.SVD_LOCALES=${JSON.stringify(LOCALE_CODES)};`;
  const version = crypto.createHash("sha256").update(body).digest("hex").slice(0, 12);
  res.set("Cache-Control", "public, max-age=31536000, immutable").type("application/javascript");
  res.send(`/* v=${version} */\n${body}`);
});

const textError = (error) => String(error?.message || error || "").slice(0, 300);

// One-click Cloudflare token rotation. The emailed link is HMAC-signed and bound
// to one token id. A GET only renders a POST form: mail clients and link scanners
// follow links but do not submit forms, so a preview cannot rotate a credential.
app.get("/api/rotation/confirm", async (req, res) => {
  const config = rotationConfig();
  const verdict = verifyRotationPayload(config.signingKey, {
    action: typeof req.query.action === "string" ? req.query.action : "",
    tokenId: typeof req.query.tokenId === "string" ? req.query.tokenId : "",
    exp: typeof req.query.exp === "string" ? req.query.exp : "",
    sig: typeof req.query.sig === "string" ? req.query.sig : "",
  });
  res.set("Cache-Control", "no-store");
  if (!verdict.ok) return res.status(400).type("html").send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Link không hợp lệ</title><link rel="stylesheet" href="/styles.min.css"></head><body class="wrap"><main><h1>Link xoay không hợp lệ</h1><p>${esc(verdict.reason)}</p><p><a href="/">Quay lại trang chủ</a></p></main></body></html>`);
  const { tokenId } = verdict;
  const exp = String(req.query.exp);
  const sig = String(req.query.sig);
  res.type("html").send(confirmationPage({ tokenId, exp, sig, expiresOn: nextExpiry() }));
});

app.post("/api/rotation/execute", json, async (req, res) => {
  if (await tooManyAttempts(req)) return res.status(429).json(refuse("api.err.rateLimitedCreate"));
  const config = rotationConfig();
  const verdict = verifyRotationPayload(config.signingKey, {
    action: typeof req.body?.action === "string" ? req.body.action : "",
    tokenId: typeof req.body?.tokenId === "string" ? req.body.tokenId : "",
    exp: typeof req.body?.exp === "string" || typeof req.body?.exp === "number" ? String(req.body.exp) : "",
    sig: typeof req.body?.sig === "string" ? req.body.sig : "",
  });
  if (!verdict.ok) return res.status(400).json(refuse("api.err.forbidden", verdict.reason, 400));
  try {
    const summary = await rotateCloudflareToken(config, { tokenId: verdict.tokenId });
    console.log(`[rotation] ${summary.oldId} -> ${summary.newId} revoked=${summary.revoked}`);
    res.json({ ok: true, ...summary });
  } catch (error) {
    console.error("[rotation] failed:", error);
    res.status(502).json(refuse("api.err.internal", textError(error), 502));
  }
});

app.use(express.static(publicDir, {
  maxAge: "1y",
  index: false,
  setHeaders: (res) => {
    if (isVersionedRequest(res.req?.originalUrl)) {
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    }
  },
}));

// Reports which configuration is active and whether the three things an order
// depends on are usable. Used by the deploy script and by anyone checking a
// running server without a browser.
//
// The report used to answer 200 unconditionally. It read configuration flags —
// which is a report, not a probe — and never touched the database or the data
// directory, so it said OK for a server that could not reach Supabase, could not
// write a single order, or was pointing at a bucket that no longer existed.
// Anything monitoring this URL saw green while orders were failing, which is worse
// than having no probe at all: it is a probe that reports on the wrong thing.
//
// So the answer now comes from touching the two things an order needs, each with
// its own short timeout so a slow dependency cannot make the probe hang, and the
// status code is 503 when either fails — which is the entire purpose of a probe,
// since whatever watches it acts on the code and not on the words in the body.
//
// The configuration flags stay, because they are genuinely useful when something
// has gone wrong: "paypal: off" alongside a failed checkout explains the failure in
// a way a stack trace never will.
//
// The probes are the cheapest honest ones. Nothing here writes an order, confirms a
// payment, or sends a mail.
//
// Four things this endpoint used to do that it had no business doing, all of them
// paid for by whoever calls it:
//
//  - it had no rate limit, while probing the database and the FX rate on every
//    request. An unauthenticated GET that reaches Supabase is a free amplifier, and
//    /api/health is a name every scanner already knows;
//  - the storage probe called fs.mkdir on every request, so an unauthenticated GET
//    wrote to the filesystem;
//  - it printed the absolute path of the data directory, and the raw text of a
//    PostgREST error, to anybody who asked;
//  - it printed the PayPal webhook id, on the grounds that it is not a secret.
//    It is not, but it is also not needed by anything except the owner, who already
//    has the dashboard.
//
// The detail is still here for the owner; it now has to say who it is.
// First-party sponsor click counter. Every sponsor href on the site points
// here (/go?u=<configured url>&s=<slug>); the route redirects ONLY to a URL
// that is in the current sponsor configuration — anything else is 404, so
// this can never become an open redirect — and appends one JSON line per
// click to data/sponsor-clicks.jsonl (best-effort: a read-only host loses
// the count, never the sale, and the access log still records the request).
// No IP or user-agent is stored. Disallowed in robots.txt so crawlers do not
// pollute the count. The destination still receives the click, so affiliate
// attribution (Shopee CPS) is unchanged; the count is what makes a future
// direct per-click deal billable at all.
app.get("/go", async (req, res) => {
  let target = null;
  try {
    const wanted = new URL(String(req.query?.u || "")).toString();
    const configured = [...(env.sponsors || []).map((slot) => slot?.url), env.sponsor?.url].filter(Boolean);
    for (const raw of configured) {
      try {
        if (new URL(String(raw).trim()).toString() === wanted) { target = wanted; break; }
      } catch { /* a malformed configured URL simply never matches */ }
    }
  } catch { /* unparseable ?u= — falls through to 404 */ }
  if (!target) return res.status(404).type("text").send("Not found");
  const rawSlug = String(req.query?.s || "");
  const slug = /^[a-z0-9][a-z0-9-]{0,79}$/i.test(rawSlug) ? rawSlug : "";
  let ref = "";
  try {
    const referer = new URL(String(req.headers.referer || ""));
    ref = referer.pathname;
    const product = referer.searchParams.get("product") || "";
    if (/^[a-z0-9][a-z0-9_-]{0,79}$/i.test(product)) ref += `?product=${product}`;
  } catch { /* no referer: the click still counts, unattributed */ }
  await appendSponsorClick(path.join(dataDir, "sponsor-clicks.jsonl"), {
    t: new Date().toISOString(),
    u: target,
    ...(slug ? { s: slug } : {}),
    ...(ref ? { ref } : {}),
  });
  res.set("Cache-Control", "no-store");
  return res.redirect(302, target);
});

app.get("/api/health", adminOrHealth, async (req, res) => {
  const checks = {};
  const startedAt = process.hrtime.bigint();
  // One row, no columns: enough to prove the network path, the service key and the
  // database all work, and it cannot be slow because of the size of the result.
  if (isConfigured.supabase) checks.database = await probe(async () => { await supabaseRequest("products?select=id&limit=1"); return "ok"; }, "supabase");
  else checks.database = `skipped (${persistenceMode})`;
  // The storage probe only means something when this host is the datastore. With
  // Supabase configured, a read-only filesystem is the expected state — the
  // deployment is a bundle, not a checkout — and probing it produced a 503 on
  // every request from every platform that does not hand out a writable disk.
  //
  // It is a worse failure than a false alarm, because a monitor reading ok:false
  // here concludes the database is unreachable when the database probe above it
  // says "ok". The two lines sit next to each other in the same JSON object and
  // disagree.
  //
  // mkdir is out, and so is asking only about permissions: a health check that
  // creates what it inspects is a write on every poll, and a path that is not a
  // directory at all is writable in the access(2) sense while being useless as a
  // place to keep orders. Both are checked, neither is created — and a directory
  // that does not exist is reported as the failure it is, because ensureSeed()
  // makes it at boot and nothing after that removes it.
  if (isConfigured.supabase) checks.storage = "skipped (supabase)";
  else checks.storage = await probe(async () => {
    await fs.access(dataDir, fs.constants.W_OK);
    if (!(await fs.stat(dataDir)).isDirectory()) throw new Error("not a directory");
    return "ok";
  }, "data directory not writable");
  const rate = await vndPerUsd().catch(() => null);
  const ok = !Object.values(checks).some((value) => typeof value !== "string" || value.startsWith("!"));
  // What an anonymous caller gets. Enough to answer "is it up", which is what a
  // load balancer or a public uptime page needs, and nothing else.
  // These booleans are configuration, not secrets - see the test that named that
  // trade: a dashboard or a probe can see at a glance whether the site is claimed
  // with the search engines. The actual verification tokens never travel.
  const searchState = {
    google: Boolean(env.site.googleVerification),
    bing: Boolean(env.site.bingVerification),
    indexNow: Boolean(env.site.indexNowKey),
  };
  const publicView = {
    ok, requestId: req.requestId, checks,
    elapsedMs: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6),
    uptime: Math.round(process.uptime()),
    persistence: persistenceMode,
    r2: isConfigured.r2, paypal: isConfigured.paypal, bank: isConfigured.bank, email: notifyMode(),
    orderWindowHours: env.orders?.paymentWindowHours ?? null,
    sweeper: sweeperRunning(),
    search: searchState,
    // Which commit is answering. The deploy gate refuses to certify a deploy it cannot identify.
    commit: DEPLOYED_COMMIT || null,
    launchedAt: env.site.launchedAt || null,
  };
  if (!req.owner) return res.status(ok ? 200 : 503).json(publicView);
  res.status(ok ? 200 : 503).json({
    ...publicView,
    appUrl: env.appUrl,
    r2: isConfigured.r2, paypal: isConfigured.paypal, paypalWebhook: isConfigured.paypalWebhook,
    // Which PayPal this host is actually talking to, and whether that was decided or
    // assumed. A host that has never been told falls back to sandbox, and sandbox
    // credentials authenticate perfectly against the sandbox API — so every other
    // signal says healthy while real payments cannot be captured. Naming it here is
    // what makes the question answerable against the running server.
    paypalEnvironment: paypalEnvironmentIsSet ? env.paypal.environment : "unset (treated as sandbox)",
    // The configured webhook id, so a mismatch is visible.
    //
    // `paypalWebhook` above only says the variable is not empty, and it is true
    // whether or not the id belongs to a webhook on this account. Verification
    // passes the id to PayPal, which compares it against the webhook that actually
    // delivered the event and rejects the delivery when they differ — so a
    // stale id after a webhook is re-created produces a checkout where the
    // buyer is charged, every webhook returns 400, and the order never becomes
    // paid. The id is not a secret: it is printed in the PayPal developer
    // dashboard next to the webhook URL, to anyone with access to the app.
    paypalWebhookId: env.paypal.webhookId || null,
    bank: isConfigured.bank, momo: Boolean(env.bank.momo), zalopay: Boolean(env.bank.zalopay), admin: isConfigured.admin,
    // "outbox" means there is no mail provider yet: order mail is being written
    // to data/outbox instead of being delivered.
    email: notifyMode(), orderWindowHours: env.orders.paymentWindowHours,
    // The real timer, not a restatement of the flag that would have disabled it.
    // See sweeperRunning() in src/orders.js: this used to read ORDER_SWEEP_DISABLED
    // directly, which nothing but two test files ever set and which startSweeper()
    // never consulted — so the monitor's only view of the sweeper was fiction.
    sweeper: sweeperRunning(),
    // Whether the domain has been claimed with the search engines that crawl it.
    // A store can be perfectly healthy and still invisible, and this is the one
    // fact about that which is not visible anywhere else.
    search: { google: Boolean(env.site.googleVerification), bing: Boolean(env.site.bingVerification), indexNow: isIndexNowConfigured() },
    vndPerUsd: rate ? { rate: Math.round(rate.rate * 100) / 100, source: rate.source, live: env.paypal.vndToUsdRate === "live" } : null,
    // Collector health surfaces dropped spans and the last failure, without ever
    // putting the span payloads in a health answer.
    otel: otelEnabled() ? otelStats() : null,
  });
});

// The public status page reads this. It reports three things, all measured:
// the live result of a lightweight shallow probe (labelled as exactly that),
// the committed SLO evidence the metrics job refreshes every 24h, and the
// recorded postmortems. Nothing here is claimed that was not measured; a
// missing file yields nulls and the page says so, it does not invent a "100%".
const evidenceCache = new Map();
const readEvidence = async (file, ttlMs = 60000) => {
  const cached = evidenceCache.get(file);
  if (cached && Date.now() - cached.at < ttlMs) return cached.value;
  try {
    const value = JSON.parse(await fs.readFile(path.join(publicDir, "..", file), "utf8"));
    evidenceCache.set(file, { at: Date.now(), value });
    return value;
  } catch {
    evidenceCache.set(file, { at: Date.now(), value: null });
    return null;
  }
};
const sloMeasurement = (m) => m ? {
  id: m.id,
  target: m.target,
  value: m.value ?? null,
  unit: m.unit,
  status: m.status ?? "unknown",
  breached: Boolean(m.breached),
  sampleSize: m.sampleSize ?? null,
  coverageDays: m.coverageDays ?? null,
  windowDays: m.windowDays ?? null,
  partialWindow: m.partialWindow ?? null,
  measuredAt: m.measuredAt ?? null,
  source: m.source ?? null,
} : null;
app.get("/api/status", async (req, res) => {
  const startedAt = process.hrtime.bigint();
  // The page fetches this once; caching it for 60s keeps a surge of curious
  // reads from re-parsing the evidence on every hit. The live probe is
  // labelled as what it is: one database round trip, 3s timeout.
  const shallow = isConfigured.supabase
    ? await probe(async () => { await supabaseRequest("products?select=id&limit=1"); return "up"; }, "database")
    : "skipped";
  const slo = await readEvidence("metrics-slo.json");
  const postmortems = await readEvidence("metrics-postmortem.json");
  res.set("Cache-Control", "no-store");
  res.json({
    checkedAt: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
    commit: DEPLOYED_COMMIT || null,
    probe: { check: "database", state: typeof shallow === "string" && shallow.startsWith("!") ? "down" : shallow },
    elapsedMs: Math.round(Number(process.hrtime.bigint() - startedAt) / 1e6),
    slo: slo ? {
      windowDays: 30,
      measuredAt: slo.generatedAt ?? null,
      availability: sloMeasurement(slo.measurements?.availability),
      errorRate: sloMeasurement(slo.measurements?.errorRate),
      latencyP95: sloMeasurement(slo.measurements?.latencyP95),
    } : null,
    // A separate, live measurement: real durations of requests THIS instance
    // has finished since it started, with monitor probes excluded. Kept apart
    // from `slo.latencyP95` so a short since-boot window is never mistaken for
    // a certified 30-day objective. Null when the instance has served no buyer
    // requests — never a fabricated number.
    liveLatency: latencyStats(),
    incidents: postmortems ? {
      recordedPostmortems: postmortems.totalPostmortems ?? null,
      openIncidents: postmortems.openIncidents ?? null,
      resolvedWithoutRootCause: postmortems.resolvedWithoutRootCause ?? null,
    } : null,
  });
});

// One dependency check, one short timeout, and the reason it failed rather than a
// bare "false". A probe that only says "not ok" sends whoever is on call looking
// for what failed; one without a timeout takes the monitoring down with it.
async function probe(check, label) {
  try {
    return await Promise.race([check(), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 3000))]);
  } catch (error) {
    return `!${label}: ${error.message}`;
  }
}
app.get("/api/products", async (_req, res) => {
  try {
    const products = (await listProducts()).filter(isSellable).map(publicProduct);
    // The one cacheable API route: the public catalogue is what the
    // storefront grid loads, and a sleeping origin must not blank it. The
    // origin balancer caches this exact GET for 60s (plus its stale
    // fallback); every other /api/ route keeps the blanket no-store above.
    res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    res.json({ products: await Promise.all(products.map(withUsdPrice)) });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.catalogLoad", "Không thể tải danh mục", 500)); }
});
// Free lead magnet: no order, no payment, no catalogue mutation. The only thing
// returned is a short-lived R2 URL for a release that already exists. Consent is
// explicit and the lead source is reported, never invented.
app.post("/api/free-download", json, async (req, res) => {
  if (!env.freeDownload.enabled) return res.status(404).json(refuse("api.err.productUnavailable", "Sản phẩm không khả dụng", 404));
  const request = validFreeRequest(req.body);
  if (!request) return res.status(400).json(refuse("api.err.invalidEmail", "Email không hợp lệ", 400));
  try {
    if (await freeDownloadThrottled(req, request.email)) {
      return res.status(429).json(refuse("api.err.rateLimited", "Quá nhiều yêu cầu. Vui lòng thử lại sau.", 429));
    }
    // The form carries the slug chosen on /free. Only a catalogue product that
    // is actually free can be downloaded; a paid or invented slug is refused.
    const productSlug = request.productSlug || FREE_MAGNET.productSlug;
    const product = await getProductBySlug(productSlug);
    if (!product || !product.fileKey || !isFreeProduct(product)) {
      return res.status(503).json(refuse("api.err.productNotSellable", "Sản phẩm chưa sẵn sàng để nhận thanh toán", 503));
    }
    // A trial is granted once per email: after it has been downloaded the
    // customer buys a license to keep using it. Only "-trial" products are
    // affected, so every other free tool stays re-downloadable.
    if (/-trial$/i.test(productSlug) && await trialAlreadyClaimed(request.email, productSlug)) {
      return res.status(403).json(refuse("api.err.trialClaimed", "Email này đã nhận bản dùng thử. Mua license để tiếp tục sử dụng.", 403));
    }
    const lead = await recordFreeLead(request);
    const url = await createDownloadUrl(product.fileKey, product.name);
    // Mail is a courtesy; a provider outage must never hold the download.
    void notifyFreeLead(request.email, productSlug, request.lang).catch(() => {});
    return res.set("Cache-Control", "no-store").json({
      ok: true,
      url,
      fileName: product.name,
      leadVia: lead.via,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json(refuse("api.err.internal", "Lỗi máy chủ", 500));
  }
});

// GET /api/products/:id used to sit here.
//
// Nothing called it. The storefront reads the whole catalogue from /api/products, the
// product page is rendered on the server, and no script, test or document in this
// repository ever asked for a single product by id. It was public and unauthenticated,
// disclosing the same fields the list endpoint already publishes (including the USD
// figure) and scripts/metrics.mjs then pinned it as a route that must never go down,
// so a dead endpoint became the one thing on this server a regression gate defended.
//
// The collection endpoint already answers "give me this product" for any consumer that
// needs it. If a single-product endpoint is ever genuinely wanted, it belongs behind
// the admin token like every other per-record read.

// Tells the storefront where the visitor is, so checkout can put the sensible
// rail first. It is advisory only: the client renders whatever comes back and
// the /api/checkout endpoint still accepts any configured method, so a blocked
// or wrong guess can never stop someone from paying.
app.get("/api/checkout/options", async (req, res) => {
  try {
    const country = await resolveCountry(req);
    res.set("Cache-Control", "private, max-age=3600");
    res.json({
      country: country || null,
      inVietnam: !country || country === "VN",
      // The checkout form promises this window, so it comes from the same place
      // the sweeper enforces it rather than being written into the markup twice.
      paymentWindowHours: env.orders.paymentWindowHours,
      options: paymentOptions(country, {
        bank: isConfigured.bank,
        momo: Boolean(env.bank.momo),
        zalopay: Boolean(env.bank.zalopay),
        paypal: isConfigured.paypal,
      }),
    });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.methodsLoad", "Không tải được phương thức thanh toán", 500)); }
});

// Quality monitoring beacon from the client (CWV/INP/CLS/TTFB + JS errors).
// Same origin, no CSP change needed. Stores nothing identifiable — only metric
// numbers, pathname and error type+filename (never error messages, which can
// contain PII). Returns 204 so the sendBeacon caller never waits on a body.
app.post("/api/quality", json, async (_req, res) => {
  try {
    const body = _req.body || {};
    // Log a one-line summary for the owner; never store the raw payload.
    // Only metric names/numeric values, pathname and error type+filename —
    // never error messages, which can contain PII.
    console.log("[quality]", JSON.stringify({
      url: typeof body.url === "string" ? body.url : "",
      lcp: typeof body.lcp === "number" ? body.lcp : null,
      cls: typeof body.cls === "number" ? body.cls : null,
      ttfb: typeof body.ttfb === "number" ? body.ttfb : null,
      fid: typeof body.fid === "number" ? body.fid : null,
      inp: typeof body.inp === "number" ? body.inp : null,
      errorCount: Array.isArray(body.errors) ? body.errors.length : 0,
    }));
    res.status(204).end();
  } catch (error) {
    console.error(error);
    res.status(500).json(refuse("api.err.internal"));
  }
});

// Search-demand beacon (docs/CHANGE-PLAN-2026-12-10-SEARCH-DEMAND.md): the
// client fires once per distinct term per session and never reads the body,
// so recorded, invalid and store-failed all answer 204 — only the throttle
// answers 429.
app.post("/api/search-query", json, async (req, res) => {
  try {
    if (await searchQueryThrottled(req)) {
      return res.status(429).json(refuse("api.err.rateLimited", "Quá nhiều yêu cầu. Vui lòng thử lại sau.", 429));
    }
    await recordSearchQuery(req.body || {});
    return res.status(204).end();
  } catch (error) {
    console.error(error);
    return res.status(204).end();
  }
});

// Re-issues the access token for an order the buyer already started. Without
// this, a lost response to /api/checkout leaves the buyer with an order they
// can never open, and retrying creates a second order for one purchase.
async function resumeOrder(order) {
  const accessToken = newToken();
  const now = new Date().toISOString();
  let current = await updateOrder(order.id, { accessTokenHash: hashToken(accessToken), updatedAt: now });
  const item = (current.items || [])[0];
  if (current.paymentProvider === "paypal" && current.status !== "paid" && item?.paypalAmount) {
    const product = await getProduct(item.productId);
    if (product) {
      // PayPal keys the request on the order id, so this returns the same
      // approval the buyer already has. The old one is simply left uncaptured.
      const paypal = await createPayPalOrder({ orderId: current.id, product, customerEmail: current.customerEmail, returnUrl: `${env.appUrl}/paypal-return.html`, cancelUrl: `${env.appUrl}/?paypal=cancelled`, amount: item.paypalAmount, currency: item.paypalCurrency });
      current = await updateOrder(order.id, { providerOrderId: paypal.id, updatedAt: now });
      const approvalUrl = (paypal.links || []).find((link) => link.rel === "payer-action" || link.rel === "approve")?.href;
      return { order: publicOrder(current), accessToken, approvalUrl, ...deadlinePayload(current) };
    }
  }
  return { order: publicOrder(current), accessToken, payment: current.paymentProvider === "bank_transfer" ? paymentInstructions(current) : null, ...deadlinePayload(current) };
}

// Checkout is the one public endpoint that writes a row and calls a paid API, so
// it needs a guard of its own. The address gets a generous budget because one
// carrier address legitimately serves many buyers; each email gets a tighter one,
// because nobody opens six real orders in fifteen minutes.
//
// The check sits after the duplicate lookup and the availability checks, not on
// the route. It counts orders created rather than requests received, which is the
// only thing worth bounding: a buyer on a bad connection who taps Mua lần thứ hai
// sends the same idempotency key, gets their original order handed back, and is
// never near a limit. Charging them for the retry would lose the sale and fix
// nothing. The IP budget stays generous for the same CGNAT reason as the lookup
// form: one public address can legitimately be many different buyers.
// Implemented in src/rate-limit.js; kept here only as documentation of position.

app.post("/api/checkout", json, async (req, res) => {
  try {
    const email = text(req.body.email, 160).toLowerCase();
    const productId = text(req.body.productId, 80);
    const platform = text(req.body.platform, 20); // selected platform for platform-split products
    const method = req.body.paymentMethod === "paypal" ? "paypal" : "bank_transfer";
    const idempotencyKey = text(req.body.idempotencyKey, 64);
    if (!isEmail(email)) return res.status(400).json(refuse("api.err.invalidEmail", "Email không hợp lệ", 400));
    // A buyer whose connection dropped mid-request may already have an order.
    // Handing it back beats silently opening a second one — and it must not be
    // asked to consent a second time, so the consent check sits after this.
    const repeated = idempotencyKey ? await findOrderByIdempotencyKey(idempotencyKey) : null;
    if (repeated) return res.json(await resumeOrder(repeated));
    // The one thing a refund dispute turns on. A policy nobody ticked is a policy
    // nobody agreed to, so the checkout refuses to take money without the box, and
    // what was ticked is written onto the order beside the version of the policy it
    // pointed at and the address it came from. Split three ways because the browser
    // sends "on" for a checkbox, JSON for anything else, and both must be accepted.
    if (req.body.acceptPolicy !== true && req.body.acceptPolicy !== "on" && req.body.acceptPolicy !== "true") {
      return res.status(400).json(refuse("api.err.policyNotAccepted", "Bạn cần đồng ý với điều khoản và chính sách hoàn tiền trước khi thanh toán", 400));
    }
    const product = await getProduct(productId);
    if (!product || product.status !== "active") return res.status(404).json(refuse("api.err.productUnavailable", "Sản phẩm không khả dụng", 404));
    // For platform-split products, select the correct fileKey from the per-platform map.
    // The map was added to data/products.json when platform ZIPs were published to R2
    // (timestamps differ from the legacy all-platforms key, so simple string-replace is
    // incorrect — must read the explicit key). Fall back to legacy replace only when the
    // map entry is absent (e.g. older product rows that have not been updated yet).
    let effectiveFileKey = product.fileKey || "";
    if (platform && product.platforms && product.platforms[platform]) {
      effectiveFileKey = product.platforms[platform].fileKey || product.fileKey || "";
    } else if (platform && product.files && product.files.length > 1) {
      // Legacy fallback: derive from the all-platforms key via -all-platforms → -<platform>
      const baseKey = product.fileKey || "";
      if (baseKey.includes("-all-platforms")) {
        const platformKey = baseKey.replace(/-all-platforms/, `-${platform}`);
        effectiveFileKey = platformKey;
      }
    }
    if (!effectiveFileKey || !isConfigured.r2) return res.status(503).json(refuse("api.err.productNotSellable", "Sản phẩm chưa sẵn sàng để nhận thanh toán", 503));
    if (method === "bank_transfer" && !isConfigured.bank) return res.status(503).json(refuse("api.err.transferUnconfigured", "Phương thức chuyển khoản chưa được cấu hình", 503));
    if (method === "paypal" && !isConfigured.paypal) return res.status(503).json(refuse("api.err.paypalUnconfigured", "PayPal chưa được cấu hình. Hãy chọn chuyển khoản hoặc cấu hình PayPal trên server.", 503));
    // Placed here, after everything above has already proved this request is a
    // genuinely new order. See checkoutThrottled for why the position matters.
    if (await checkoutThrottled(req, email)) return res.status(429).json(refuse("api.err.rateLimitedCreate", "Bạn đã tạo quá nhiều đơn hàng. Vui lòng thử lại sau 15 phút.", 429));
    const accessToken = newToken();
    const id = newOrderId();
    const now = new Date().toISOString();
    const paypalQuote = method === "paypal" ? await paypalChargeForProduct(product) : null;
    const paypalCharge = paypalQuote?.charge ?? null;
    const order = {
      id, orderNumber: id, accessTokenHash: hashToken(accessToken), customerEmail: email,
      customerName: text(req.body.customerName, 100), lang: text(req.body.lang, 10), status: "pending", paymentProvider: method,
      providerOrderId: null, amount: Number(product.price), currency: product.currency || "VND",
      // The deadline the buyer is shown on the form is written down here, so the
      // countdown they read and the moment the sweep acts on cannot drift apart.
      expiresAt: new Date(Date.now() + env.orders.paymentWindowHours * 60 * 60 * 1000).toISOString(),
      idempotencyKey: idempotencyKey || null, notifications: {},
      // What the buyer agreed to, when, from where, and which version of the
      // policy they were shown. Four separate facts because a dispute argues about
      // all four separately: that they consented, that it was before the money
      // moved, that it was this person, and that the text is the one still quoted.
      policyAcceptedAt: now, policyAcceptedIp: clientIp(req) || null, policyAcceptedVersion: REFUND_POLICY_UPDATED,
      items: [{ productId: product.id, name: product.name, version: product.version, price: product.price, currency: product.currency, fileKey: effectiveFileKey || "", paypalAmount: paypalCharge?.amount ?? null, paypalCurrency: paypalCharge?.currency ?? null, paypalRate: paypalQuote?.rate?.vndPerUsd ?? null, platform: platform || product.platform || "" }],
      createdAt: now, updatedAt: now,
    };
    await createOrder(order);
    // The mail carries the deadline and the order id, which is what makes the
    // order recoverable after a lost browser session.
    await notifyOrder(order, "created");
    if (method === "bank_transfer") {
      const saved = await updateOrder(order.id, { status: "pending_transfer", updatedAt: now });
      return res.json({ order: publicOrder(saved), accessToken, payment: paymentInstructions(saved), ...deadlinePayload(saved) });
    }
    const paypal = await createPayPalOrder({ orderId: order.id, product, customerEmail: email, returnUrl: `${env.appUrl}/paypal-return.html`, cancelUrl: `${env.appUrl}/?paypal=cancelled`, amount: paypalCharge.amount, currency: paypalCharge.currency });
    const approvalUrl = (paypal.links || []).find((link) => link.rel === "payer-action" || link.rel === "approve")?.href;
    const saved = await updateOrder(order.id, { providerOrderId: paypal.id, updatedAt: now });
    res.json({ order: publicOrder(saved), accessToken, approvalUrl, ...deadlinePayload(saved) });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderCreate", "Không thể tạo đơn hàng", 500)); }
});

function validOrderToken(req) {
  // A token in a query string leaks into browser history, server logs and any
  // link copied out of the address bar. The client already sends the token in a
  // header everywhere it is required, so URL tokens are not accepted.
  return req.get("x-order-token") || null;
}
async function requireOrder(req, res) {
  const order = await getOrder(req.params.id);
  const token = validOrderToken(req);
  // isOrderOwner hashes and compares in constant time. The inline comparison this
  // replaced was a plain === on a hash, which leaks how many leading characters
  // matched, and it was the fourth copy of this check in the codebase.
  if (!isOrderOwner(order, token)) { res.status(404).json(refuse("api.err.orderNotFound", "Không tìm thấy đơn hàng", 404)); return null; }
  return order;
}
app.get("/api/orders/:id", async (req, res) => {
  try { const order = await requireOrder(req, res); if (order) res.json({ order: publicOrder(order), payment: order.paymentProvider === "bank_transfer" ? paymentInstructions(order) : null, ...deadlinePayload(order) }); }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderLoad", "Không thể tải đơn hàng", 500)); }
});
app.get("/api/orders/:id/download", async (req, res) => {
  try {
    if (await downloadThrottled(req)) return res.status(429).json(refuse("api.err.rateLimited", "Quá nhiều yêu cầu. Vui lòng thử lại sau.", 429));
    const order = await requireOrder(req, res);
    if (!order) return;
    // The only gate that matters is here. The button state in the browser is a
    // convenience; this is what actually decides whether bytes leave R2.
    if (order.status !== "paid") return res.status(409).json(isClosed(order)
      ? refuse("api.err.orderAlreadyDelivered", "Đơn hàng đã được giao, không thể tải lại", 409)
      : refuse("api.err.orderUnpaid", "Đơn hàng chưa được thanh toán", 409));
    const item = order.items?.[0];
    if (!item?.fileKey) return res.status(409).json(refuse("api.err.noReleaseFile", "Sản phẩm chưa có file phát hành", 409));
    if (!isConfigured.r2) return res.status(503).json(refuse("api.err.r2Unconfigured", "R2 chưa được cấu hình", 503));
    // Every download is counted on the order. This is the only evidence the shop
    // has that a file ever left, and a refund argument turns on it: "tải ba lần rồi
    // đòi hoàn" is a different conversation from "chưa tải lần nào". Writing it
    // here, where the link is issued, means it cannot be skipped by a browser that
    // never calls the endpoint that reports the transfer finished.
    await updateOrder(order.id, { downloads: Number(order.downloads || 0) + 1, updatedAt: new Date().toISOString() });
    res.json({ url: await createDownloadUrl(item.fileKey, `${item.name}-${item.version}.zip`), expiresIn: env.r2.downloadTtl });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.downloadLink", "Không thể tạo link tải", 500)); }
});
// Called once the browser has actually started the transfer. The server cannot
// observe the file arriving, so the client is what tells it the release is out.
app.post("/api/orders/:id/delivered", json, async (req, res) => {
  try {
    const order = await requireOrder(req, res);
    if (!order) return;
    const updated = await markOrderDelivered(order);
    res.json({ order: publicOrder(updated), ...deadlinePayload(updated) });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderUpdate", "Không thể cập nhật đơn hàng", 500)); }
});

app.post("/api/orders/lookup", json, async (req, res) => {
  try {
    if (await tooManyAttempts(req)) return res.status(429).json(refuse("api.err.rateLimitedLookup", "Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau 15 phút.", 429));
    const id = text(req.body.orderId, 80).toUpperCase();
    const email = text(req.body.email, 160).toLowerCase();
    if (!id || !isEmail(email)) return res.status(400).json(refuse("api.err.invalidOrderRef", "Mã đơn hoặc email không hợp lệ", 400));
    const order = await getOrder(id);
    // One message for "no such order" and "email does not match", so the
    // endpoint never reveals which order ids exist.
    const invalid = refuse("api.err.lookupMismatch", "Không tìm thấy đơn hàng với mã và email này", 404);
    if (!order || String(order.customerEmail || order.customer_email || "").toLowerCase() !== email) return res.status(404).json(invalid);
    // The original token only ever existed in the buyer's browser, so recovery
    // means issuing a new one and invalidating the old.
    const accessToken = newToken();
    await updateOrder(order.id, { accessTokenHash: hashToken(accessToken), updatedAt: new Date().toISOString() });
    res.json({ order: publicOrder(await getOrder(order.id)), accessToken, ...deadlinePayload(await getOrder(order.id)) });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.lookupFailed", "Không thể tra cứu đơn hàng", 500)); }
});

/**
 * A review, from someone who paid and was given the file.
 *
 * The access token is the whole authorisation: it is what opens the order, and
 * buyers are only ever shown it after checkout. So the review can only ever be
 * attached to a purchase whose download the caller could actually open, and there
 * is nothing to moderate beyond that.
 */
app.post("/api/reviews", json, async (req, res) => {
  try {
    const result = await createReview({
      orderId: text(req.body.orderId, 80).toUpperCase(),
      accessToken: text(req.body.accessToken, 200),
      productId: text(req.body.productId, 80),
      body: req.body.body,
      authorName: req.body.authorName,
    });
    if (result.error) return res.status(result.status || 400).json({ error: result.error, code: result.code || null });
    // Pass-through, and deliberately not wrapped in refuse(): src/reviews.js
    // already returns {code, error, status} and its key is spelled out at the
    // call site there. Re-wrapping it here would build the key a second time and
    // put the dictionary's connection to the server back out of the audit's
    // reach — the reason the whole key travels with the refusal.
    res.status(201).json({ review: result.review });
    // The words are now on the product page, which was already rendered and cached.
    invalidatePages();
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.reviewSave", "Không thể lưu đánh giá", 500)); }
});

app.post("/api/paypal/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  try {
    if (!(await verifyWebhook(req.body, req.headers))) return res.status(400).json(refuse("api.err.webhookSignature", "Chữ ký webhook không hợp lệ", 400));
    const event = JSON.parse(req.body.toString("utf8"));
    if (event.event_type === "PAYMENT.CAPTURE.COMPLETED") {
      const resource = event.resource || {};
      const customId = resource.purchase_units?.[0]?.custom_id || resource.custom_id;
      if (customId) {
        const order = await getOrder(customId);
        // A capture that lands after the expiry sweep still has to grant the
        // download: the money is in the account, so the order is not a lost sale.
        if (order && paymentMatchesOrder(resource, order) && order.status !== "paid") {
          const paid = resource.purchase_units?.[0]?.payments?.captures?.[0] || resource.payments?.captures?.[0] || resource;
          await markOrderPaid(order, { source: "webhook", providerAmount: Number(paid?.amount?.value || 0), providerCurrency: paid?.amount?.currency_code || null });
        }
      }
    }
    res.json({ received: true });
  } catch (error) { console.error(error); res.status(400).json(refuse("api.err.webhookRejected", "Webhook bị từ chối", 400)); }
});
app.post("/api/paypal/capture", json, async (req, res) => {
  try {
    const order = await requireOrder(req, res);
    if (!order) return;
    if (order.paymentProvider !== "paypal" || !order.providerOrderId) return res.status(400).json(refuse("api.err.notPaypalOrder", "Đơn hàng không dùng PayPal", 400));
    if (order.status === "paid") return res.json({ order: publicOrder(order) });
    let capture;
    try {
      capture = await captureOrder(order.providerOrderId);
    } catch (error) {
      // The capture may already have succeeded and the buyer simply never saw
      // the answer. Only PayPal can settle that, so ask it what really happened
      // before telling a paying buyer their payment failed.
      const remote = await readOrder(order.providerOrderId).catch(() => null);
      if (!remote || remote.status !== "COMPLETED" || !paymentMatchesOrder(remote, order)) throw error;
      console.warn(`[paypal] capture failed but the order is already COMPLETED; reconciling ${order.id}`);
      capture = remote;
    }
    if (capture.status !== "COMPLETED" || !paymentMatchesOrder(capture, order)) {
      return res.status(409).json(refuse("api.err.paypalMismatch", "PayPal chưa xác nhận đúng đơn hàng hoặc số tiền", 409));
    }
    const capture0 = capture.purchase_units?.[0]?.payments?.captures?.[0] || capture;
    const updated = await markOrderPaid(order, { source: "capture", providerAmount: Number(capture0.amount?.value || 0), providerCurrency: capture0.amount?.currency_code || null });
    res.json({ order: publicOrder(updated), ...deadlinePayload(updated) });
  } catch (error) { console.error(error); res.status(502).json(refuse("api.err.paypalConfirm", "Không thể xác nhận thanh toán PayPal", 502)); }
});
// Short-code activation: the 25-character code from the purchase email is
// exchanged once, online, for a signed license. The server is what ties a
// single-machine license to the machine and what enforces the paid period, so
// the short key the customer types is a lookup handle, not the entitlement.
app.post("/api/license/activate", json, async (req, res) => {
  try {
    if (await licenseThrottled(req)) return res.status(429).json(refuse("api.err.rateLimited", "Quá nhiều yêu cầu. Vui lòng thử lại sau.", 429));
    const code = normaliseLicenseCode(req.body?.code);
    const machine = String(req.body?.machine || "").trim().toLowerCase();
    if (!isLicenseCode(code)) return res.status(400).json(refuse("api.err.licenseInvalid", "Mã license không hợp lệ", 400));
    const order = await findOrderByLicenseCode(code);
    // The same answer for "no such code" and "never paid": anything else would
    // confirm which codes exist.
    if (!order || !hasPayment(order)) return res.status(404).json(refuse("api.err.licenseNotFound", "Không tìm thấy license cho mã này", 404));
    if (Number(order.refundedCount || 0) > 0 || order.status === "refunded")
      return res.status(403).json(refuse("api.err.licenseRevoked", "License đã bị thu hồi", 403));
    const line = gtestItem(order);
    if (!line) return res.status(404).json(refuse("api.err.licenseNotFound", "Không tìm thấy license cho mã này", 404));
    const plan = planFor(line);
    const expiresUtc = addMonths(order.paidAt || order.createdAt, PLANS[plan].months);
    if (new Date(expiresUtc) < new Date())
      return res.status(403).json(refuse("api.err.licenseExpired", "License đã hết hạn - vui lòng mua gia hạn", 403));
    const scope = scopeFor(line);
    if (scope === "single" && !/^[a-f0-9]{64}$/.test(machine))
      return res.status(400).json(refuse("api.err.machineRequired", "Bản cá nhân cần mã máy để kích hoạt", 400));
    const license = licenseForOrder(order, { machine });
    if (!license) return res.status(404).json(refuse("api.err.licenseNotFound", "Không tìm thấy license cho mã này", 404));
    return res.set("Cache-Control", "no-store").json({ license: license.key, plan, scope, features: license.features, expiresUtc });
  } catch (error) {
    console.error(error);
    res.status(500).json(refuse("api.err.internal", "Lỗi máy chủ", 500));
  }
});

  // --- Translation (DeepL Free + local cache) ---
  // Requires DEEPL_API_KEY set in the environment. Missing keys are translated
  // on demand and written into public/locales/<lang>.json so the next read is
  // served from cache without calling the API again.
  app.post("/api/translate", json, async (req, res) => {
    if (!tIsConfigured()) {
      return res.status(503).json(refuse("api.err.translateUnconfigured", "Dịch vụ dịch chưa được cấu hình (DEEPL_API_KEY)", 503));
    }
    const { text, target = "en", source = "vi" } = req.body || {};
    if (!text || !target) {
      return res.status(400).json(refuse("api.err.translateInputMissing", "Thiếu text hoặc target ngôn ngữ", 400));
    }
    try {
      const translated = await translateText(text, target, source);
      res.json({ translated });
    } catch (error) {
      console.error("[translate]", error.message);
      res.status(502).json(refuse("api.err.translateUnavailable", "Dịch vụ dịch không khả dụng", 502));
    }
  });

  // Translate every key still missing for a language and persist the cache.
  app.post("/api/translate/batch", json, async (req, res) => {
    if (!tIsConfigured()) {
      return res.status(503).json(refuse("api.err.translateUnconfigured", "Dịch vụ dịch chưa được cấu hình (DEEPL_API_KEY)", 503));
    }
    const { target } = req.body || {};
    if (!target) {
      return res.status(400).json(refuse("api.err.translateTargetMissing", "Thiếu target ngôn ngữ", 400));
    }
    try {
      const result = await translateMissingKeys(target);
      res.json(result);
    } catch (error) {
      console.error("[translate batch]", error.message);
      res.status(502).json(refuse("api.err.translateBatchFailed", "Dịch batch thất bại", 502));
    }
  });

// Poll target for the admin badge. It used to read the whole order table every
// few seconds just to work out how many were waiting: the cost grew with the shop
// while the answer did not. Now it asks for the newest row on its own and counts
// the open ones, and both answers come off the (status, expires_at) index.
app.get("/api/admin/orders/pending", admin, async (_req, res) => {
  try {
    const [newest, open] = await Promise.all([latestOrder(), listOpenOrders()]);
    const at = (order) => new Date(order?.createdAt || order?.created_at || 0).getTime();
    res.json({
      latest: newest ? at(newest) : 0,
      pending: open.filter((order) => order.status === "pending_transfer" && !isClosed(order)).length,
      // The newest order is echoed back so a new arrival can be named in the
      // alert without a second request.
      newest: newest ? { id: newest.id, status: newest.status, createdAt: newest.createdAt || newest.created_at || null } : null,
    });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderCheck", "Không kiểm tra được đơn hàng", 500)); }
});

// The history view, paged and filtered. Capping it matters for the same reason: an
// admin panel that silently stops showing older orders is a trap, so the total count
// travels with the page and the panel can say what it is not showing. Filtering
// narrows the count along with the page, or the two disagree about what exists.
app.get("/api/admin/orders", admin, async (req, res) => {
  try {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const offset = Math.max(0, Number(req.query.offset) || 0);
    // The same filter object goes to the page and to the count. A status that is
    // not one of the six reaches the store as "no filter" rather than as a query
    // that matches nothing, so a hand-edited URL shows the orders, not an empty
    // table that looks like an outage.
    const filter = { q: text(req.query.q, 80), status: ORDER_STATUSES.includes(text(req.query.status, 30)) ? text(req.query.status, 30) : "" };
    const [orders, open, total, refundedEmails] = await Promise.all([listOrders({ ...filter, limit, offset }), listOpenOrders(), countOrders(filter), listRefundedEmails()]);
    res.json({ orders: orders.map(publicOrder), live: open.length, limit, offset, hasMore: orders.length === limit, total, filter, refundedEmails });
  }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderLoad", "Không thể tải đơn hàng", 500)); }
});
// The product list, optionally narrowed the same way. `includeDrafts` stays on
// because this is the owner's own list: a draft and an archived product both have
// to be reachable from here or there is nowhere left to finish or restore them.
// Column names per table, so CI can compare the code's field contract with the
// live database without holding Supabase credentials of its own (the admin
// token it already reads from Render is enough). Schema metadata only - no rows.
app.get("/api/admin/db-schema", admin, async (_req, res) => {
  try {
    if (!isConfigured.supabase) return res.status(503).json(refuse("api.err.schemaUnavailable", "Chỉ đọc được schema khi cửa hàng dùng Supabase", 503));
    const doc = await supabaseRequest("");
    const tables = {};
    for (const name of ["orders", "products"]) {
      const props = doc?.definitions?.[name]?.properties;
      if (props) tables[name] = Object.keys(props).sort();
    }
    res.set("Cache-Control", "no-store").json({ tables });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.internal", "Lỗi máy chủ", 500)); }
});
app.get("/api/admin/products", admin, async (req, res) => {
  try { res.json({ products: await listProducts({ includeDrafts: true, q: text(req.query.q, 80), status: text(req.query.status, 30) }) }); }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.productLoad", "Không thể tải sản phẩm", 500)); }
});
app.post("/api/admin/products", admin, json, async (req, res) => {
  try {
    const name = text(req.body.name, 120); const price = Number(req.body.price);
    if (!name || !Number.isFinite(price) || price < 0) return res.status(400).json(refuse("api.err.invalidProductInput", "Tên hoặc giá sản phẩm không hợp lệ", 400));
    const slug = text(req.body.slug, 80) || slugify(name);
    // Checked here as well as by the unique index, so the panel gets a sentence it
    // can show rather than a 500. Postgres rejects the second row with a 23505
    // that used to reach the owner as "server error" with no way to tell which
    // field was the problem. The index stays the real guarantee; this is the
    // message.
    if (!slug) return res.status(400).json(refuse("api.err.slugRequired", "Tên sản phẩm không tạo được đường dẫn. Hãy nhập slug.", 400));
    if (await getProductBySlug(slug)) return res.status(409).json(refuse("api.err.slugTaken", "Đường dẫn này đã có sản phẩm khác dùng rồi.", 409));
    const item = await createProduct({
      slug, name,
      shortDescription: text(req.body.shortDescription, 180), description: text(req.body.description, 2000), category: text(req.body.category, 50) || "Khác", platform: text(req.body.platform, 50) || "Windows", version: text(req.body.version, 30) || "1.0.0", price, currency: text(req.body.currency, 8) || "VND", itemGroupId: text(req.body.itemGroupId, 60),
      features: Array.isArray(req.body.features) ? req.body.features.map((v) => text(v, 120)).filter(Boolean) : [], featuresEn: Array.isArray(req.body.featuresEn) ? req.body.featuresEn.map((v) => text(v, 200)).filter(Boolean) : [], shortDescriptionEn: text(req.body.shortDescriptionEn, 180), descriptionEn: text(req.body.descriptionEn, 4000), requirements: text(req.body.requirements, 240), requirementsEn: text(req.body.requirementsEn, 240), seoTitle: seoText(req.body.seoTitle, 70), seoDescription: seoText(req.body.seoDescription, 175), seoTitleEn: seoText(req.body.seoTitleEn, 70), seoDescriptionEn: seoText(req.body.seoDescriptionEn, 175), status: text(req.body.fileKey, 500) ? (req.body.status === "draft" ? "draft" : "active") : "draft", fileKey: text(req.body.fileKey, 500), fileName: text(req.body.fileName, 200), files: Array.isArray(req.body.files) ? req.body.files.map((v) => text(v, 200)).filter(Boolean) : [], badge: text(req.body.badge, 40) || null,
    });
    // Publishing a product is the one event a crawler cannot guess at: the
    // sitemap is only re-read on its own schedule, so without this a new page
    // can stay invisible for days. The ping is fire and forget, because a
    // search engine being slow must not fail a product save.
    await pingIndexNow(["/", `/product/${item.slug}`]);
    res.status(201).json({ product: item });
    // A new product changes what the homepage, /llms.txt and /feed.json say, and
    // all three were allowed to keep serving the previous catalogue for a minute.
    // Creating is rare; being wrong about a price is not.
    invalidatePages();
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.productCreate", "Không thể tạo sản phẩm", 500)); }
});
app.get("/api/admin/products/:id", admin, async (req, res) => {
  try { const product = await getProduct(req.params.id); if (!product) return res.status(404).json(refuse("api.err.productNotFound", "Không tìm thấy sản phẩm", 404)); res.json({ product }); }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.productLoad", "Không thể tải sản phẩm", 500)); }
});
app.patch("/api/admin/products/:id", admin, json, async (req, res) => {
  try {
    // The allow-list, because the body is not the editor's to trust.
    //
    // This spread the whole request body into the row. The claim above it — that
    // "the admin's SEO editor sends only these fields" — is a statement about the
    // client, and a client is not a boundary: a bug in the panel, a stale tab, or
    // anybody holding an admin token could write id, status, fileKey, price,
    // createdAt or any column the database happens to have. toProduct() sends the
    // keys it was given and drops nothing.
    //
    // So the server decides what may change, and the panel's form is free to send
    // whatever it likes: an unknown field is ignored rather than obeyed. The one
    // thing that needs care is slug — POST checks uniqueness and this route did not,
    // so two products could end up answering at the same address.
    const caps = {
      name: 120, slug: 80, shortDescription: 180, description: 2000, shortDescriptionEn: 180,
      descriptionEn: 4000, category: 50, platform: 50, version: 30, currency: 8,
      badge: 40, requirements: 240, requirementsEn: 240, fileKey: 500, fileSize: 20, fileName: 200,
      itemGroupId: 60,
      seoTitle: 70, seoDescription: 175, seoTitleEn: 70, seoDescriptionEn: 175,
    };
    const patch = {};
    for (const [field, cap] of Object.entries(caps)) {
      if (req.body[field] !== undefined) patch[field] = SEO_FIELDS.has(field) ? seoText(req.body[field], cap) : text(req.body[field], cap);
    }
    for (const field of ["features", "featuresEn", "files"]) {
      if (req.body[field] !== undefined) {
        patch[field] = Array.isArray(req.body[field])
          ? req.body[field].map((v) => text(v, field === "features" ? 120 : 200)).filter(Boolean) : [];
      }
    }
    if (req.body.price !== undefined) {
      const price = Number(req.body.price);
      if (!Number.isFinite(price) || price < 0) return res.status(400).json(refuse("api.err.invalidPrice", "Giá không hợp lệ", 400));
      patch.price = price;
    }
    if (req.body.status !== undefined) patch.status = req.body.status === "archived" ? "archived" : (req.body.status === "draft" ? "draft" : "active");
    // A partial edit must not blank a field the caller never mentioned, which is
    // why every key above is guarded on `!== undefined` rather than defaulted.
    if (req.body.slug !== undefined && patch.slug) {
      const clash = await getProductBySlug(patch.slug);
      if (clash && clash.id !== req.params.id) return res.status(409).json(refuse("api.err.slugTaken", "Đường dẫn này đã có sản phẩm khác dùng rồi.", 409));
    }
    patch.updatedAt = new Date().toISOString();
    const item = await updateProduct(req.params.id, patch);
    if (!item) return res.status(404).json(refuse("api.err.productNotFound", "Không tìm thấy sản phẩm", 404));
    // Price and description are what a search result shows, so an edit here is
    // exactly as indexable as a new page.
    await pingIndexNow(["/", `/product/${item.slug}`]);
    res.json({ product: item });
    invalidatePages();
  }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.productUpdate", "Không thể cập nhật sản phẩm", 500)); }
});
// Removing a product from the catalogue.
//
// Two ways to take a product off sale, and the difference is the buyer who already
// has one. An archived product simply stops being sold and keeps its page, its
// reviews and its history. A deleted one is gone from the owner's records too —
// which nothing on the buyer's side notices, because their order carries its own
// copy of the item and the download reads that copy rather than this row.
//
// What deleting *does* erase is the link between those orders and a name and a
// price, so a product with orders behind it cannot be deleted: the owner is told
// how many there are and to archive instead, rather than finding out the next time
// the revenue report reads short.
app.delete("/api/admin/products/:id", admin, async (req, res) => {
  try {
    const item = await getProduct(req.params.id);
    if (!item) return res.status(404).json(refuse("api.err.productNotFound", "Không tìm thấy sản phẩm", 404));
    const sold = await countOrdersForProduct(item.id);
    if (sold > 0) return res.status(409).json(refuse("api.err.productHasOrders", `Sản phẩm này đã có ${sold} đơn hàng. Hãy lưu trữ thay vì xoá để giữ lịch sử bán hàng.`, 409));
    const removed = await deleteProduct(item.id);
    if (!removed) return res.status(404).json(refuse("api.err.productNotFound", "Không tìm thấy sản phẩm", 404));
    // The sitemap served the deleted page, and only IndexNow is told it is gone;
    // the homepage, /llms.txt and /feed.json cached the catalogue that no longer
    // has it. Same treatment a new product gets.
    await pingIndexNow(["/"]);
    res.json({ ok: true, id: removed.id });
    invalidatePages();
  }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.productDelete", "Không thể xoá sản phẩm", 500)); }
});
// Permanent order removal for the archive job only. The caller must have already
// published the rows to a GitHub Release; this route has no way to check that, so
// the ordering is enforced by archive-orders.yml and by the archive test that
// reads that workflow. admin (not adminOrHealth) is deliberate — a viewer can read
// history but must never be able to erase it.
app.delete("/api/admin/orders/:id", admin, async (req, res) => {
  try {
    const id = text(req.params.id, 80);
    const removed = await deleteOrder(id);
    if (!removed) return res.status(404).json(refuse("api.err.orderNotFound", "Không tìm thấy đơn hàng", 404));
    // An audit line, not a silent mutation: an accidental archive has to be
    // attributable to an operator and an id without reading the database again.
    console.warn(`[archive] admin=${req.admin?.name || "?"} deleted order=${id}`);
    res.json({ ok: true, id: removed.id });
  }
  catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderDelete", "Không thể xoá đơn hàng", 500)); }
});
app.post("/api/admin/uploads/presign", admin, json, async (req, res) => {
  try {
    const productRef = text(req.body.productRef ?? req.body.productId, 80); const version = text(req.body.version, 30); const fileName = text(req.body.fileName, 140);
    if (!productRef || !version || !fileName) return res.status(400).json(refuse("api.err.missingFileRef", "Thiếu productRef, version hoặc fileName", 400));
    // The release formats, in one place. This gate used to name three extensions
    // while the shop sells Windows software, which is the whole catalogue: there
    // is no Apple or Linux build, and pretending otherwise in the uploader would
    // only produce a file the product page then misdescribes.
    if (!/\.(zip|exe|msi|7z)$/i.test(fileName)) return res.status(400).json(refuse("api.err.unsupportedFileType", "Chỉ hỗ trợ file .zip, .exe, .msi hoặc .7z", 400));
    if (!isConfigured.r2) return res.status(503).json(refuse("api.err.r2Unconfigured", "R2 chưa được cấu hình", 503));
    res.json(await createUploadUrl({ productRef, version, fileName, contentType: text(req.body.contentType, 120) }));
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.uploadLink", "Không thể tạo link upload", 500)); }
});
/**
 * Sums revenue per product, in the currency the buyer actually paid in.
 *
 * The order amount is the shelf price, so for a PayPal order the number that
 * matters is the captured USD minus nothing else yet. Reporting the VND list
 * price as "revenue" would hide both the currency conversion and the ~3-4%
 * PayPal fee, and a store owner reconciling against a PayPal statement needs
 * the figure that lands in the account.
 *
 * Delivered orders are counted, not just ones still sitting in "paid": closing
 * an order after delivery resets its status but keeps paidAmount, so a report
 * that filtered on status would shrink the day a customer downloads.
 */
app.get("/api/admin/revenue", admin, async (_req, res) => {
  try {
    const orders = await listOrdersForRevenue();
    const products = new Map();
    let gross = { VND: 0, USD: 0 };
    let moneyBack = { VND: 0, USD: 0 };
    let paidOrders = 0;
    let refundedOrders = 0;
    // Outstanding is bucketed per currency for the same reason net is: an unpaid
    // order is not necessarily a VND one. A PayPal order inside its payment
    // window is unpaid, and its amount is in PAYPAL_CURRENCY — so summing it into
    // a single number and labelling the total "VND" reported a live dollar amount
    // as if it were dong, on the one panel the owner reconciles against a bank
    // statement with.
    const waiting = {};
    for (const order of orders) {
      const item = order.items?.[0] || {};
      // paidCount is what makes a delivered order still count as revenue.
      const count = Number(order.paidCount || 0);
      const back = Number(order.refundedCount || 0);
      if (count <= 0 && back <= 0) {
        if (isUnpaid(order) && !isClosed(order) && paymentDeadline(order) && paymentDeadline(order) > Date.now()) {
          const pendingCurrency = order.currency || "VND";
          waiting[pendingCurrency] = (waiting[pendingCurrency] || 0) + Number(order.amount || 0);
        }
        continue;
      }
      paidOrders += count;
      refundedOrders += back;
      const collected = Number(order.paidAmount || 0) || Number(order.amount || 0);
      const returned = Number(order.refundedAmount || 0);
      const providerCollected = Number(order.paidProviderAmount || 0);
      const providerReturned = Number(order.refundedProviderAmount || 0);
      const key = item.productId || item.name || "unknown";
      const entry = products.get(key) || { productId: key, name: item.name || key, version: item.version || "", price: Number(order.amount || 0), currency: order.currency || "VND", units: 0, revenue: 0, refunds: 0, provider: 0, orders: 0 };
      entry.units += count;
      entry.orders += 1;
      entry.revenue += collected;
      entry.refunds += returned;
      if (providerCollected > 0) entry.provider += providerCollected;
      products.set(key, entry);
      // The currency bucket is decided per order, never per product. Two buyers
      // can pay the same product in different currencies, and reading the bucket
      // off the shared product row would drop one of the two totals on the
      // floor the moment the second kind of order arrived.
      //
      // A PayPal order counts as USD only. Adding its VND shelf price as well
      // would book one sale twice in two currencies and quietly inflate the
      // report by the price of every foreign order.
      if (order.paidProviderCurrency && providerCollected > 0) {
        gross[order.paidProviderCurrency] = (gross[order.paidProviderCurrency] || 0) + providerCollected;
        moneyBack[order.paidProviderCurrency] = (moneyBack[order.paidProviderCurrency] || 0) + providerReturned;
      } else {
        const currency = order.currency || "VND";
        gross[currency] = (gross[currency] || 0) + collected;
        moneyBack[currency] = (moneyBack[currency] || 0) + returned;
      }
    }
    // A mixed list of VND and USD cannot be summed honestly, so each is kept
    // separate and the UI shows them side by side rather than inventing a total.
    const rows = [...products.values()].sort((a, b) => b.units - a.units);
    for (const row of rows) {
      row.avg = row.units ? Math.round(row.revenue / row.units) : 0;
      row.net = row.revenue - row.refunds;
    }
    const net = {};
    for (const currency of new Set([...Object.keys(gross), ...Object.keys(moneyBack)])) {
      net[currency] = (gross[currency] || 0) - (moneyBack[currency] || 0);
    }
    res.json({ currency: env.paypal.currency, gross, refunds: moneyBack, net, outstanding: waiting, paidOrders, refundedOrders, products: rows, generatedAt: new Date().toISOString() });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.revenue", "Không tổng hợp được doanh thu", 500)); }
});

app.patch("/api/admin/orders/:id", admin, json, async (req, res) => {
  // Every change a person makes to an order is written down with the id of the
  // request that caused it.
  //
  // The order row remembers *what* happened — it moved to refunded, with a reason
  // — and nothing recorded *who* or *when it was asked for*, so the shop had no way
  // to answer "was this refunded, and was it a mistake", which is exactly the
  // question that arrives when a buyer says they never got the money back. The
  // order keeps the reason because the order is the durable record; this keeps the
  // provenance, because the log is the only place that has it.
  //
  // One line, on the same stream as the access log and tagged with the same
  // request id, so a refund is one grep away from the request that caused it.
  const acted = (action, extra = {}) => console.log(`${req.requestId} admin ${action} ${req.params.id} ${JSON.stringify(extra)}`);
  try {
    const status = req.body.status;
    const existing = await getOrder(req.params.id);
    if (!existing) return res.status(404).json(refuse("api.err.orderNotFound", "Không tìm thấy đơn hàng", 404));
    // Closes a paid order the same way the buyer's browser does, for the times
    // the download link was handed over by hand.
    if (req.body.delivered === true) { acted("deliver"); return res.json({ order: publicOrder(await markOrderDelivered(existing)) }); }
    // The mirror image. A download that dies halfway still counts as handed
    // over, because the server cannot see a file arrive, so the owner needs one
    // click to undo it when a customer says the file never made it.
    if (req.body.reopen === true) {
      if (!isClosed(existing)) return res.status(409).json(refuse("api.err.orderNotClosed", "Đơn này chưa đóng", 409));
      acted("reopen");
      const now = new Date().toISOString();
      return res.json({ order: publicOrder(await updateOrder(existing.id, { status: "paid", paidAt: existing.paidAt || now, deliveredAt: null, updatedAt: now })) });
    }
    // Money going back: a refund, a chargeback, or a confirmation made by
    // mistake. Recorded as its own figure rather than subtracted from the sale,
    // so the gross number still matches a bank statement.
    if (req.body.refund === true) {
      // hasPayment, not status === "paid": a delivered order is no longer "paid"
      // by design, and refusing those made the most common refund impossible.
      if (!hasPayment(existing)) return res.status(409).json(refuse("api.err.refundNotPaid", "Chỉ hoàn tiền được đơn đã nhận tiền", 409));
      const reason = typeof req.body.reason === "string" ? req.body.reason.trim() : "";
      if (!reason) return res.status(400).json(refuse("api.err.refundReasonRequired", "Cần ghi lý do hoàn tiền", 400));
      // Which of the three refunds this is. Picked from a list rather than typed,
      // because the category decides the amount and the category is the part that
      // has to be arguable later: a defect and a duplicate are the shop's fault and
      // refund everything; a buyer who already holds the file and wants their money
      // back is the case the policy is written for, and only moves the part the
      // owner types in — never zero, which would sell the product for nothing, and
      // never the whole payment, which would sell it for nothing on purpose.
      const category = REFUND_CATEGORIES.includes(req.body.category) ? req.body.category : "";
      if (!category) return res.status(400).json(refuse("api.err.refundCategoryRequired", "Cần chọn loại lý do hoàn tiền", 400));
      const amount = refundAmountFor(category, existing, req.body.partialAmount);
      if (amount === null) return res.status(400).json(refuse("api.err.refundPartialAmountRequired", "Hoàn kiểu “khách đổi ý” phải ghi số tiền lớn hơn 0 và nhỏ hơn số đã thu", 400));
      // The reason is in the order row; the request that carried it is here.
      acted("refund", { amount: existing.amount, currency: existing.currency, reason, category });
      const refunded = await voidPayment(existing, { reason, category, amount });
      // A refund removes the review from the product page. The page is cached for
      // up to 5 minutes; without this the buyer's review stays visible after the
      // money went back, which is exactly the stale-evidence failure the cache
      // invalidation exists to prevent.
      invalidatePages();
      return res.json({ order: publicOrder(refunded) });
    }
    if (!ORDER_STATUSES.includes(status)) return res.status(400).json(refuse("api.err.invalidStatus", "Trạng thái không hợp lệ", 400));
    if (status === "paid") {
      // An order that already recorded a payment is not receiving a second one. It
      // is an operator correcting the state — a refund issued by mistake, most
      // often. Recording a payment again would double the revenue figure and mail
      // the buyer a second confirmation for money that only arrived once, so this
      // path restores the state and leaves the money record exactly as it is.
      if (hasPayment(existing)) {
        acted("restore-paid");
        const restored = new Date().toISOString();
        return res.json({ order: publicOrder(await updateOrder(existing.id, {
          status: "paid", paidAt: existing.paidAt || restored, updatedAt: restored,
        })) });
      }
      // No payment on it yet: this is a confirmation, and it goes through the same
      // path a webhook takes so the buyer is emailed and paid_count reflects the
      // revenue that really arrived.
      acted("confirm-paid", { amount: existing.amount, currency: existing.currency });
      return res.json({ order: publicOrder(await markOrderPaid(existing, { source: "admin" })) });
    }
    acted("status", { to: status });
    const item = await updateOrder(req.params.id, { status, paidAt: null, updatedAt: new Date().toISOString() });
    res.json({ order: publicOrder(item) });
  } catch (error) { console.error(error); res.status(500).json(refuse("api.err.orderUpdate", "Không thể cập nhật đơn hàng", 500)); }
});

// Runtime metrics for operators. Admin-gated and read-only: no secrets, no
// mutation, only process-level facts that help diagnose a running host.
// Exposed only when FEATURE_RUNTIME_METRICS is on, so a host can disable the
// endpoint without a redeploy.
if (isEnabled("runtime_metrics", true)) {
  app.get("/api/metrics", admin, (_req, res) => {
    res.json({
      uptime: Math.round(process.uptime()),
      memory: process.memoryUsage(),
      pid: process.pid,
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      persistence: persistenceMode,
      timestamp: new Date().toISOString(),
    });
  });
}

// Anything that fell through is the 404 page, not Express's bare error. It is
// declared noindex, so broken links a crawler discovers do not become thin
// duplicate pages competing with the products. Rendered rather than sendFile, so
// the footer carries the year instead of the template token; the handler itself is
// defined with the other page routes.
app.use((req, res) => {
    if (req.path.startsWith("/api/")) return res.status(404).json(refuse("api.err.notFound", "Không tìm thấy", 404));
  return notFound(req, res);
});

// The one place an error becomes a response.
//
// Three things it did not do, all of which turn a diagnosable failure into an
// undiagnosable one:
//
//  - it never checked headersSent, so an error raised after a response had begun
//    made this handler throw ERR_HTTP_HEADERS_SENT on top of the real error;
//  - it logged the error with no request id, which is the one field that ties a
//    line in the log to the buyer who reported it — the access line carries the
//    id and this line did not, so the two halves of one request never met;
//  - it answered every route with JSON, so a person whose page failed to render
//    was shown {"code":"api.err.internal"} where a page should have been.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error(`[error] ${req.requestId || "-"} ${req.method} ${req.path}:`, error);
  const wantsHtml = !req.path.startsWith("/api/") && String(req.accepts(["html", "json"]) || "").startsWith("html");
  if (wantsHtml && !res.statusCode) {
    // The rendered 404 is the page that already exists for "this did not work",
    // and it still carries the shop's own navigation. A JSON body in a browser
    // tab is not a recovery path; it is a dead end with a status code on it.
    return notFound(req, res);
  }
  res.status(res.statusCode || 500).json(refuse("api.err.internal", "Lỗi máy chủ", 500));
});
export async function createApp() { await ensureSeed(); return app; }
export default app;


