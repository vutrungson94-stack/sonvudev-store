# Change plan — Google Customer Reviews opt-in (env-gated)

rev: 1

task: "Show Google's post-purchase review survey on the PayPal confirmation
page so the shop earns a Merchant Center store rating, without loading any
Google scriptocks until the owner configures the merchant id."

scope:
  - file: src/config.js + .env.example
    region: "GOOGLE_REVIEWS_MERCHANT_ID (public numeric id, empty = off)"
  - file: src/app.js
    region: "CSP: apis.google.com script + www.google.com frame/connect only
    when the merchant id is configured (same pattern as GA4/AdSense)"
  - file: src/pages.js
    region: "PAGE_TOKENS + pageTokenValues gcrOptInScript (script tag with
    data-merchant-id, empty when unconfigured)"
  - file: public/gcr-optin.js (new), public/paypal-return.html,
    public/paypal-return.js
    region: "loads platform.js lazily on first paid confirmation, renders
    surveyoptin with merchant_id/order_id/email/delivery_country/
    estimated_delivery_date; delivery_country from /api/checkout/options
    (buyer geo at that moment — no order-schema change); fires once via the
    existing purchaseTracked guard in trackPurchase()"
  - file: public/privacy.html + public/i18n.js (+ locales)
    region: "legal.privacy.v8 disclosure item (Google Customer Reviews)"
  - file: scripts/audit-web.mjs, WORKFLOW.md
    region: "third-party host allowlist + CSP invariant note for the opt-in
    Google hosts"
  - file: test/google-reviews.test.js (new)

why: |
  Owner decision 2026-12-09 ("Tích hợp ngay") after Merchant Center showed
  the Customer Reviews program not set up (screenshot: "Chương trình Đánh
  giá của khách hàng qua Google chưa thu thập đủ dữ liệu từ trang web của
  bạn" with the opt-in snippet for merchant 5890598971). The program is
  optional for selling; it earns the store rating shown in Shopping ads.
  Trade-off accepted by the owner: one third-party script host
  (apis.google.com) + survey frame, only after a paid PayPal confirmation
  and only when GOOGLE_REVIEWS_MERCHANT_ID is set. Activation after deploy:
  set the env var on Render (source of truth; env-sync spreads to Fly/GCP)
  with the id from the owner's GMC integration screen — not transcribed
  from a screenshot into code.

invariants_checked:
  csp: "no host opened by default; byte-identical strict policy while the
    env var is unset (GA4/AdSense pattern); no inline script added (the
    snippet is an external first-party file)"
  payload: "only the fields Google's program requires (order id, buyer
    email, delivery country, estimated delivery date = paid date for an
    instant download); nothing renders — and platform.js never loads — for
    unpaid, missing-country or duplicate-confirmation states"
  routing: "paypal-return is noindex; no URLs change"

tests:
  existing: "paypal-return flows covered by storefront-i18n/order-page/
    support-address tests (script order and token filling)"
  added: "test/google-reviews.test.js — vm harness for gcr-optin.js
    (validates fields, lazy-loads platform.js once, renders with the
    merchant id from the tag), token gating, CSP gating, paypal-return
    hook presence"
  baseline: "npm test 973/973 at 7fa4ad21"
