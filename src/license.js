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
export const PLANS = { monthly: { months: 1 }, yearly: { months: 12 } };

/** A GTest item is any order line whose slug or name starts with "GTest". */
export const isGTestItem = (line) => /^gtest\b/i.test(String(line?.slug || line?.name || "").trim());

export const gtestItem = (order) => (order?.items || []).find(isGTestItem) || null;

/**
 * Which subscription a line buys. The live products are expected to be named
 * "GTest" with a month/year word (slug or name); a bare "GTest" defaults to the
 * yearly plan so a mislabelled product can never mint a shorter license than
 * intended by accident... it can only mint the longer one, which is the safer
 * direction for the buyer.
 */
export function planFor(line) {
  const text = `${line?.slug || ""} ${line?.name || ""}`.toLowerCase();
  // "tháng" is the Vietnamese word for month; anything else defaults to yearly.
  if (/month|tháng|thang/.test(text)) return "monthly";
  return "yearly";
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
 * Company licenses are not bound to one machine: a company installs the same
 * key across its LAN. Anything else is a single-machine license.
 */
export const scopeFor = (line) =>
  /company|c[oô]ng ty|doanh nghi[eệ]p|enterprise/i.test(`${line?.slug || ""} ${line?.name || ""}`) ? "company" : "single";

/** The exact bytes that get signed. Field order is fixed, so it is reproducible. */
export function licensePayload({ orderId, customer = "", email = "", plan, issuedUtc, scope = "single", machine = "" }) {
  if (!orderId) throw new Error("orderId is required to mint a license");
  if (!PLANS[plan]) throw new Error(`unknown plan '${plan}'`);
  return JSON.stringify({
    product: PRODUCT,
    edition: plan,
    customer: String(customer || ""),
    email: String(email || ""),
    orderId: String(orderId),
    plan,
    scope,
    machine: String(machine || ""),
    issuedUtc,
    expiresUtc: addMonths(issuedUtc, PLANS[plan].months),
  });
}

export function mintLicense(payloadJson, privateKeyPem = env.license.gtestPrivateKey) {
  if (!privateKeyPem) throw new Error("GTEST_LICENSE_PRIVATE_KEY is not set - refusing to mint an unsigned license");
  const signer = crypto.createSign("SHA256");
  signer.update(payloadJson, "utf8");
  signer.end();
  const signature = signer.sign(crypto.createPrivateKey(privateKeyPem));
  return `GTEST1 ${Buffer.from(payloadJson, "utf8").toString("base64")} ${signature.toString("base64")}`;
}

/** Same check the GTest app performs offline; used by tests and support tooling. */
export function verifyLicense(line, publicKeyPem) {
  const parts = String(line || "").trim().split(/\s+/);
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

/**
 * The license an order is entitled to, or null when it is not a GTest order.
 * Reconciliation lives in the payload: order id, buyer name and email are
 * signed together, so a key can always be matched back to the sale it came from.
 */
export function issueForOrder(order, { privateKeyPem } = {}) {
  if (!order) return null;
  const line = gtestItem(order);
  if (!line) return null;
  const plan = planFor(line);
  const issuedUtc = order.paidAt || new Date().toISOString();
  const payloadJson = licensePayload({
    orderId: order.id,
    customer: order.customerName || "",
    email: order.customerEmail || "",
    plan,
    issuedUtc,
    scope: scopeFor(line),
    machine: order.licenseMachine || "",
  });
  const payload = JSON.parse(payloadJson);
  return { licenseId: order.id, plan, scope: payload.scope, customer: payload.customer, expiresUtc: payload.expiresUtc, key: mintLicense(payloadJson, privateKeyPem) };
}
