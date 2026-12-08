# Owner checklist — SonVuDev (sonvudev.com)

Owner actions only; no code change is needed for any of them. Analytics is
intentionally same-origin (`public/quality.js` → `/api/quality`) — the shop loads
no third-party analytics tag, so there is no GA4 property to create or link.

## 1. Google Search Console (GSC)

- [ ] Property added and verified (URL prefix `https://sonvudev.com`, plus domain property if preferred).
- [ ] Sitemap submitted: `https://sonvudev.com/sitemap.xml` (server-rendered).
- [ ] Merchant Center listing enhancements checked — `Product`/`Offer` with `hasMerchantReturnPolicy` + `shippingDetails` already rendered on product pages; no `AggregateRating`/`reviewCount` (self-collected stars are forbidden).
- [ ] Review queries/CTR after 2–4 weeks; adjust page titles/meta/headings based on real query data (do not guess keywords).

## 2. Bing Webmaster Tools

- [ ] Site submitted and verified (same ownership as GSC).
- [ ] Sitemap submitted: `https://sonvudev.com/sitemap.xml`.

## 3. Google Merchant Center (GMC)

- [ ] Feed connected (already handled in P0; keep `Product`/`Offer` return/shipping fields intact).
- [ ] No fake urgency/scarcity or self-collected `AggregateRating` markup anywhere.

## 4. Uptime / alerting (free tier is enough)

- [ ] HTTP monitor for `https://sonvudev.com` (homepage returns 200).
- [ ] HTTP monitor for `https://sonvudev.com/api/health` (returns `{"commit": "<sha>"}`).
- [ ] Alert channel: email / Telegram / Slack, so you are told before buyers are.
- [ ] When a deploy lands, verify `/api/health` reports the new commit (CI already waits for this, but an independent monitor is safer).

## 5. Core Web Vitals / quality monitoring (P3)

- [ ] `public/quality.js` already sends LCP/CLS/TTFB/FID/INP + JS error count to `POST /api/quality` (same origin, no PII) on production-like hosts only.
- [ ] Read the beacon log with: `npm run quality:report` (prints count, avg/p75/max per metric and top paths).
- [ ] If Lighthouse on a real device still flags render-blocking or contrast, reopen a task — do not guess.

## 6. Do NOT do

- [ ] Do not add a GA4 or Cloudflare Web Analytics tag (`test/analytics-defer.test.js` fails on either).
- [ ] Do not add fake `AggregateRating` / star counts / review counts (explicitly forbidden; review test blocks it).
- [ ] Do not add urgency/scarcity copy ("only X left", countdown fabricated).
- [ ] Do not change `/?buy=<id>` purchase flow or make discovery links point to checkout (see `docs/PURCHASE-LINK-RULES.md`).
- [ ] Do not hard-code `sonvudev.com` or `localhost` into HTML/JS — use `{{site}}`, `process.env.APP_URL`, or the audit's own-host rule.

## How to read results

- GSC: Performance → queries, pages, CTR.
- Quality beacons: `npm run quality:report` against the server log containing `[quality]` lines.

## Status snapshot — 2026-12-08

Known state as of the 2026-12-08 handoff (`docs/HANDOFF-2026-12-08.md`); anything
not listed here is still open exactly as written above.

- **GMC returns policy: verified 2026-12-08** (30 days / free / via email) on the
  "Chuẩn cho Việt Nam" policy. **Open owner action: bấm Fetch now** trên nguồn
  feed để GMC nạp lại 5 item trả phí (`.NET SDK Portable Updater` đã miễn phí
  2026-12-08 và rời feed) rồi duyệt từng item.
- **AdSense: đã cấu hình slot trên cả ba origin**, yêu cầu xét duyệt đã gửi
  2026-12-07, đang chờ Google duyệt site (thư quảng cáo chỉ hiện sau khi duyệt).
  Tuyệt đối không bấm vào quảng cáo của chính mình.
- **Email (Resend): đã cấu hình đủ ba origin** — `/api/health` báo
  `"email": "resend"`, thư kiểm tra ngày 2026-12-08 vào Inbox chính. Không cần
  sửa DNS.
- **Stripe: chủ đích tắt** (`STRIPE_SECRET_KEY` trống trên mọi origin) cho tới
  khi có pháp nhân + tài khoản ngân hàng ở quốc gia được hỗ trợ; xem
  `docs/STRIPE-SETUP.md`.
- **Chi phí duy trì 0đ**: cả ba origin chạy free tier; không bật Google Ads
  billing cho tới khi sản phẩm có lợi nhuận (quyết định 2026-12-07).
