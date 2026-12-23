// Automatic GTest licenses, minted when an order is paid.
//
// The key is signed with the owner's ECDSA private key, which is a SERVER
// SECRET (Render env GTEST_LICENSE_PRIVATE_KEY) - the app shipped to customers
// embeds only the public half, so nothing here can be replayed from the binary.
// A license expires by calendar month/year: a subscription has to be renewed,
// and an expired key drops the app back to "no license".
//
// The payload is deterministic for one order (same order id, paid time, plan
// and buyer always serialise to the same bytes), so a retry or a second lookup
// produces an equivalent license instead of a different one per attempt.
import crypto from "node:crypto";
import { env } from "./config.js";

export const PRODUCT = "GTest";
// Subscription lengths the shop offers, keyed by the plan id that is signed
// into the license: 1/3/6/12 months.
export const PLANS = { "1m": { months: 1 }, "3m": { months: 3 }, "6m": { months: 6 }, "12m": { months: 12 } };

/** A GTest item is any order line whose slug or name starts with "GTest". */
export const isGTestItem = (line) => /^gtest\b/i.test(String(line?.slug || line?.name || "").trim());

export const gtestItem = (order) => (order?.items || []).find(isGTestItem) || null;

/**
 * Which subscription a line buys: a number of months when the name says one
 * ("3 tháng", "6 months"), 12 for a year word, and 12 as the default so a
 * mislabelled product can only mint the longer plan, never a shorter one.
 */
export function planFor(line) {
  const text = `${line?.slug || ""} ${line?.name || ""}`.toLowerCase();
  const months = text.match(/(\d+)\s*(?:th|tháng|month)/);
  if (months) {
    const n = Number(months[1]);
    // An unsupported count (7 tháng) mints the longest plan, never a shorter
    // one - the buyer paid for at least the number they saw.
    return PLANS[`${n}m`] ? `${n}m` : "12m";
  }
  if (/month|tháng/.test(text)) return "1m";
  return "12m";
}

/** Calendar-month arithmetic with day clamping (31/01 + 1 month = 28/02). */
export function addMonths(iso, months) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`invalid date '${iso}'`);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const lastDay = new Date(Date.UTC(y, m + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m + months, Math.min(day, lastDay), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds())).toISOString();
}

/**
 * Scope axis (2D licence matrix, owner decision 2026-12-23): "company" is NOT
 * bound to one machine (many machines in an organisation, no LAN/Admin check);
 * "single" is bound to one machine and travels with that machine anywhere.
 */
export const scopeFor = (line) =>
  /company|c[oô]ng ty|doanh nghi[eệ]p|enterprise|business|nhieu may/i.test(`${line?.slug || ""} ${line?.name || ""}`)
    ? "company" : "single";

/**
 * Feature axis, independent of scope: "core" unlocks the basic feature set,
 * "full" unlocks every feature. Defaults follow the 2D matrix so a company can
 * buy Core on many machines and an individual can buy Full on one machine.
 * Legacy orders without an explicit feature field keep their prior meaning
 * (Personal -> core, Company -> full).
 */
export const FEATURES = { core: "core", full: "full" };
export function featuresFor(line) {
  const explicit = String(line?.features || line?.licenseFeatures || "").toLowerCase();
  if (FEATURES[explicit]) return explicit;
  const slug = String(line?.slug || "").toLowerCase();
  const name = String(line?.name || "").toLowerCase();
  if (/personal-full|ca nhan full|full.*1 may|1 may.*full/.test(`${slug} ${name}`)) return "full";
  if (/business-core|doanh nghiep co ban|core.*nhieu may/.test(`${slug} ${name}`)) return "core";
  return scopeFor(line) === "company" ? "full" : "core";
}

/** The exact bytes that get signed. Field order is fixed, so it is reproducible. */
export function licensePayload({ orderId, customer = "", email = "", plan, issuedUtc, scope = "single", features = "", machine = "" }) {
  if (!orderId) throw new Error("orderId is required to mint a license");
  if (!PLANS[plan]) throw new Error(`unknown plan '${plan}'`);
  const featureSet = FEATURES[features] ? features : (scope === "company" ? "full" : "core");
  if (!FEATURES[featureSet]) throw new Error(`unknown features '${features}'`);
  return JSON.stringify({
    product: PRODUCT,
    edition: plan,
    customer: String(customer || ""),
    email: String(email || ""),
    orderId: String(orderId),
    plan,
    scope,
    features: featureSet,
    machine: String(machine || ""),
    issuedUtc,
    expiresUtc: addMonths(issuedUtc, PLANS[plan].months),
  });
}

/**
 * Accepts the private key the way an operator actually pastes it: full PEM,
 * PEM with escaped "\n", or just the base64 body (which is what the Render
 * dashboard ended up storing on 22/12). Empty stays empty so the issuer still
 * fails closed.
 */
export function normalizePrivateKeyPem(value) {
  const text = String(value || "").replace(/\\n/g, "\n").trim();
  if (!text) return "";
  if (text.includes("-----BEGIN")) return text;
  const body = text.replace(/\s+/g, "");
  return `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----`;
}

export function mintLicense(payloadJson, privateKeyPem = undefined) {
  const pem = normalizePrivateKeyPem(privateKeyPem ?? env.license.gtestPrivateKey);
  if (!pem) throw new Error("GTEST_LICENSE_PRIVATE_KEY is not set - refusing to mint an unsigned license");
  const signer = crypto.createSign("SHA256");
  signer.update(payloadJson, "utf8");
  signer.end();
  const signature = signer.sign(crypto.createPrivateKey(pem));
  return `GTEST1 ${Buffer.from(payloadJson, "utf8").toString("base64")} ${signature.toString("base64")}`;
}

/** Same check the GTest app performs offline; used by tests and support tooling. */
export function verifyLicense(line, publicKeyPem) {  const parts = String(line || "").trim().split(/\s+/);
  if (parts.length !== 3 || parts[0] !== "GTEST1") return { valid: false, reason: "license-malformed" };
  let payloadBytes;
  let signature;
  try {
    payloadBytes = Buffer.from(parts[1], "base64");
    signature = Buffer.from(parts[2], "base64");
  } catch { return { valid: false, reason: "license-malformed" }; }
  try {
    const verifier = crypto.createVerify("SHA256");
    verifier.update(payloadBytes);
    verifier.end();
    if (!verifier.verify(crypto.createPublicKey(publicKeyPem), signature)) return { valid: false, reason: "license-bad-signature" };
    return { valid: true, payload: JSON.parse(payloadBytes.toString("utf8")) };
  } catch { return { valid: false, reason: "license-bad-signature" }; }
}

// Short human key: 25 characters, grouped 5x5, from an alphabet without the
// look-alike letters (I, L, O, U are folded or absent) - a key read off a
// screen or dictated over the phone must not be mistyped.
export const CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_FOLD = { I: "1", L: "1", O: "0", U: "V" };

export function normaliseLicenseCode(value) {
  const text = String(value || "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/[ILOU]/g, (c) => CODE_FOLD[c]);
  return text.match(/.{1,5}/g)?.join("-") || "";
}

export function isLicenseCode(value) {
  const raw = normaliseLicenseCode(value).replace(/-/g, "");
  return raw.length === 25 && [...raw].every((c) => CODE_ALPHABET.includes(c));
}

/** A fresh code per purchase; 32 divides 256, so `byte % 32` has no modulo bias. */
export function newLicenseCode(randomBytes = crypto.randomBytes) {
  const bytes = randomBytes(25);
  return normaliseLicenseCode([...bytes].map((b) => CODE_ALPHABET[b % 32]).join(""));
}

/**
 * The signed license an order is entitled to, or null when it is not a GTest
 * order. Reconciliation lives in the payload: order id, buyer name and email
 * are signed together, so a key can always be matched back to the sale it came
 * from. Minted at activation time (the short code identifies the order).
 */
export function licenseForOrder(order, { machine = "", privateKeyPem } = {}) {
  const line = gtestItem(order);
  if (!line) return null;
  const plan = planFor(line);
  const scope = scopeFor(line);
  const features = featuresFor(line);
  const issuedUtc = order.paidAt || order.createdAt || new Date().toISOString();
  const payloadJson = licensePayload({
    orderId: order.id,
    customer: order.customerName || "",
    email: order.customerEmail || "",
    plan,
    issuedUtc,
    scope,
    features,
    machine: scope === "single" ? String(machine || "") : "",
  });
  const payload = JSON.parse(payloadJson);
  return { licenseId: order.id, plan, scope, features, customer: payload.customer, expiresUtc: payload.expiresUtc, key: mintLicense(payloadJson, privateKeyPem) };
}
