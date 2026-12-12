# Owner checklist — SonVuDev (sonvudev.com)

Owner actions only; no code change is needed for any of them. Analytics is
intentionally same-origin (`public/quality.js` → `/api/quality`) — the shop loads
no third-party analytics tag, so there is no GA4 property to create or link.

## 1. Google Search Console (GSC)

- [x] Property added and verified (URL prefix `https://sonvudev.com`, plus domain property if preferred). — confirmed in use 2026-12-10 (Performance reports).
- [x] Sitemap submitted: `https://sonvudev.com/sitemap.xml` (server-rendered).
- [ ] Indexing requested 2026-12-10 for the key URLs (MouseWheel EN/VI, SolidWorks EN, PC Cleanup, RAM pillar VI/DE) — re-check Coverage weekly; Google takes days.
- [ ] Pages report → "alternate page with proper canonical": click **Validate fix** after Google recrawls (blog hreflang/sitemap completed 2026-12-10).
- [ ] Monthly: export Performance → Queries CSV and run `node scripts/seo-queries-report.mjs --gsc <file>` (or read the `seo-demand` workflow artifact) before touching titles/meta.
- [ ] Merchant Center listing enhancements checked — `Product`/`Offer` with `hasMerchantReturnPolicy` + `shippingDetails` already rendered on product pages; no `AggregateRating`/`reviewCount` (self-collected stars are forbidden).
- [ ] Review queries/CTR after 2–4 weeks; adjust page titles/meta/headings based on real query data (do not guess keywords).

## 2. Bing Webmaster Tools

- [ ] Site submitted and verified (same ownership as GSC).
- [ ] Sitemap submitted: `https://sonvudev.com/sitemap.xml`.

## 3. Google Merchant Center (GMC)

- [ ] Feed connected (already handled in P0; keep `Product`/`Offer` return/shipping fields intact).
- [ ] Delete stale FREE items in GMC (e.g. MouseWheel for VBA — "missing price", a pre-free-flip leftover): the feed excludes free products by design, so these items serve nobody; delete them in the UI when they appear. Never add a price to free items in the feed (price must match the landing page).
- [ ] "Local requirements" notices: **Disagree clicked for all flagged products 2026-12-10, but the owner reports the issue still showing on 2026-12-12** (screenshot: all paid products, low impact). Next check in GMC: open the issue detail to see WHICH country is named — if Russia, click Disagree again for every flagged product (feed recrawl can re-flag; exclusion stays Russia-only and harmless since feed/schema target VN/AU/CA/GB/US only). If a target country or business-info is named instead, complete Merchant Center → Settings (Business info must match `/contact` exactly; Shipping mirrors the feed's 5 countries) and request review. Repo-side evidence 12/12: `/contact` shows real phone/address/legal name; feed + schema `SERVED_COUNTRIES` = VN/AU/CA/GB/US, no RU anywhere. Step-by-step: `docs/MERCHANT-CENTER-MISREPRESENTATION-REMEDIATION.md` §1 mục 5.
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

## Status snapshot — 2026-12-10 (evening handoff: `docs/HANDOFF-2026-12-10.md`)

Known state as of the 2026-12-10 evening handoff; anything not listed here is
still open exactly as written above.

- **GMC returns policy: verified 2026-12-08** (30 days / free / via email) on the
  "Chuẩn cho Việt Nam" policy. **Open owner action: bấm Fetch now** trên nguồn
  feed để GMC nạp lại các item trả phí sau đợt sửa category/copy 2026-12-10.
- **AdSense: live** — khóa env đã có trên Render, unit quảng cáo thủ công hiển
  thị trên `/free` và guide; trạng thái duyệt site kiểm tra trong dashboard
  AdSense (Auto ads là tuỳ chọn trong dashboard sau khi duyệt). Tuyệt đối không
  bấm vào quảng cáo của chính mình.
- **Google Customer Reviews: live** — merchant ID đã có trên Render; loader chỉ
  nạp sau khi thanh toán PayPal thành công (`public/gcr-optin.js`).
- **Email (Resend): đã cấu hình đủ ba origin** — `/api/health` báo
  `"email": "resend"`. Không cần sửa DNS.
- **Stripe: đã gỡ hoàn toàn 2026-12-10** (quyết định chủ shop) — checkout chỉ
  còn PayPal + chuyển khoản/QR. Việt Nam không nằm trong danh sách hỗ trợ của
  Stripe; chỉ quay lại khi có pháp nhân ở nước được hỗ trợ (Atlas) hoặc qua
  Merchant-of-Record.
- **Gemini (báo cáo SEO tháng): khóa đã đặt trên Render 2026-12-10**, model
  `gemini-flash-latest` (alias luôn mới nhất) với fallback `gemini-3.5-flash`
  khi quá tải. Workflow `seo-demand` đã chạy thử thành công kèm mục AI.
- **Search-demand collection: live** — chỉ lưu truy vấn thuộc từ vựng sản phẩm
  vào Supabase `site_search_queries` (migration chủ shop đã áp dụng 2026-12-10)
  và mirror MongoDB hằng đêm.
- **GMC Russia notices: đã bấm Disagree cho tất cả sản phẩm bị gắn cờ
  2026-12-10** (feed chỉ nhắm VN/AU/CA/GB/US).
- **Chi phí duy trì 0đ**: cả ba origin chạy free tier; không bật Google Ads
  billing cho tới khi sản phẩm có lợi nhuận (quyết định 2026-12-07).
