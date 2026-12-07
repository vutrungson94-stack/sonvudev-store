// Stripe Checkout over plain REST (no SDK dependency, same posture as the
// Resend mailer): the hosted Checkout page takes the card, and the webhook
// is the only thing allowed to mark an order paid. Nothing in here trusts
// the browser: the success redirect is decoration, the signed webhook is
// the receipt.
import crypto from "node:crypto";
import { env } from "./config.js";

const SIGNATURE_TOLERANCE_SECONDS = 300;
const API_BASE = "https://api.stripe.com/v1";

/**
 * Verifies a Stripe webhook signature header against the raw request body.
 * Mirrors Stripe's own scheme: HMAC-SHA256 over "<timestamp>.<raw body>"
 * with the webhook signing secret, compared in constant time, and the
 * timestamp must be inside the tolerance window so a captured header
 * cannot be replayed next month.
 */
export function verifyStripeSignature(rawBody, signatureHeader, secret, { toleranceSeconds = SIGNATURE_TOLERANCE_SECONDS, nowSeconds = Math.floor(Date.now() / 1000) } = {}) {
  const bodyText = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody ?? "");
  const signingSecret = String(secret || "").trim();
  if (!bodyText || !signingSecret) return false;
  let timestamp = "";
  const signatures = [];
  for (const part of String(signatureHeader || "").split(",")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq);
    const value = trimmed.slice(eq + 1);
    if (key === "t") timestamp = value;
    else if (key === "v1") signatures.push(value);
  }
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || !signatures.length) return false;
  if (Math.abs(nowSeconds - ts) > toleranceSeconds) return false;
  const expected = Buffer.from(
    crypto.createHmac("sha256", signingSecret).update(`${timestamp}.${bodyText}`).digest("hex"),
    "utf8",
  );
  return signatures.some((signature) => {
    const candidate = Buffer.from(signature, "utf8");
    return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
  });
}

/**
 * The form-encoded Checkout Session parameters for one order. Amount is the
 * order's VND shelf price: VND is a zero-decimal currency, so unit_amount
 * is the đồng figure itself, never multiplied or converted (the same rule
 * as the GMC feed price).
 */
export function buildCheckoutSessionParams({ orderId, product, customerEmail, successUrl, cancelUrl }) {
  const params = new URLSearchParams();
  params.set("mode", "payment");
  params.set("success_url", successUrl);
  params.set("cancel_url", cancelUrl);
  if (customerEmail) params.set("customer_email", customerEmail);
  params.set("client_reference_id", String(orderId));
  params.set("metadata[order_id]", String(orderId));
  params.set("payment_method_types[]", "card");
  params.set("line_items[0][quantity]", "1");
  params.set("line_items[0][price_data][currency]", String(product.currency || "vnd").toLowerCase());
  params.set("line_items[0][price_data][unit_amount]", String(Math.max(0, Math.round(Number(product.price) || 0))));
  params.set("line_items[0][price_data][product_data][name]", `${product.name}${product.version ? ` v${product.version}` : ""}`.slice(0, 250));
  return params;
}

/** Creates a hosted Checkout Session and returns { id, url }. Throws on any Stripe-side rejection. */
export async function createStripeCheckoutSession(args) {
  const secretKey = String(env.stripe?.secretKey || "").trim();
  if (!/^sk_(test|live)_/.test(secretKey)) {
    throw new Error("Stripe is not configured (STRIPE_SECRET_KEY missing or malformed)");
  }
  const response = await fetch(`${API_BASE}/checkout/sessions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: buildCheckoutSessionParams(args).toString(),
    signal: AbortSignal.timeout(15000),
  });
  const textBody = await response.text();
  let data = null;
  try { data = JSON.parse(textBody); } catch { /* handled below */ }
  if (!response.ok || !data?.id || !data?.url) {
    const detail = data?.error?.message || textBody.slice(0, 200);
    throw new Error(`Stripe checkout session failed (${response.status}): ${detail}`);
  }
  return data;
}
