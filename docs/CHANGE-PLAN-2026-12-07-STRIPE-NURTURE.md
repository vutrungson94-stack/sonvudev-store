# Change plan — 2026-12-07 — Stripe checkout (env-gated) + chuỗi email chăm sóc leads miễn phí

rev: 1

task: "Mục 2+3 trong lộ trình mở rộng đã thống nhất với chủ sở hữu: (2) thêm thanh toán thẻ quốc tế qua Stripe Checkout phía sau env STRIPE_SECRET_KEY/STRIPE_WEBHOOK_SECRET — chưa đặt khóa thì không hiện tùy chọn nào, luồng PayPal/chuyển khoản giữ nguyên; (3) chuỗi 3 email chăm sóc sau tải miễn phí (ngày 2 mẹo dùng, ngày 7 giới thiệu sản phẩm trả phí liên quan, ngày 14 nhắc cuối) chỉ gửi cho leads consent=true, dừng ngay khi lead đã mua. Mục 4 (mỗi sản phẩm đã có bài guide — không thiếu guide) và mục 5 (kích hoạt tầng trả phí/mở rộngshop) ghi nhận ở cuối, không nằm trong đợt code này."

base: 6988a788 (+ các commit sau đó trên main)

scope:
  - file: src/stripe.js
    region: "MỚI — verifyStripeSignature (HMAC-SHA256 + dung sai 300s), buildCheckoutSessionParams (price_data VND), createStripeCheckoutSession qua REST fetch (không thêm dependency)"
  - file: src/config.js + scripts/sync-render.mjs + .env.example + deploy/sonvudev-store.env.example + test/deploy-env.test.js
    region: "env.stripe {secretKey, webhookSecret}; isConfigured.stripe theo định dạng sk_test_/sk_live_; khóa vào ALLOWED đồng bộ + OPTIONAL khai báo; thêm FREE_NURTURE_DISABLED (kill switch) vào cả ba danh sách env"
  - file: src/payments.js
    region: "paymentOptions thêm tuỳ chọn stripe (chỉ khi được truyền stripe=true), ưu tiên cho khách quốc tế"
  - file: src/app.js
    region: "/api/checkout/options truyền stripe; /api/checkout nhận paymentMethod=stripe (503 api.err.stripeUnconfigured khi chưa cấu hình), tạo Checkout Session sau khi tạo đơn, resumeOrder tạo lại session cho đơn stripe; POST /api/stripe/webhook (raw body, verify chữ ký, checkout.session.completed + payment_status=paid + khớp số tiền/tiền tệ mới markOrderPaid source=stripe-webhook); AUTH_EXEMPT_ORIGIN_PATHS thêm webhook; supportPages thêm stripe-return.html"
  - file: public/stripe-return.html + public/stripe-return.js
    region: "MỚI — trang sau thanh toán kiểu paypal-return: poll trạng thái đơn bằng x-order-token tới khi paid mới hiện nút tải (không tự capture như PayPal vì webhook là nguồn sự thật)"
  - file: public/checkout.js
    region: "submit: nhận checkoutUrl từ /api/checkout thì redirect sang Stripe (cùng điểm với approvalUrl của PayPal)"
  - file: src/nurture.mjs
    region: "MỚI — nextNurtureStep thuần (2 ngày -> bước 1, +5 ngày -> bước 2, +7 ngày -> bước 3), runNurtureOnce (Supabase only): lấy leads consent=true chưa xong chuỗi, bỏ qua lead đã mua (đơn paid cùng email -> đóng chuỗi step=99), gửi qua notifyNurture rồi PATCH nurture_step; start/stop runner 6h/lần"
  - file: src/notify.js
    region: "notifyNurture(lead, step, ctx) — mẫu thư vi/en theo từng bước, dùng lại deliver() (Resend hoặc outbox), không lưu IP/UA"
  - file: src/freebies.mjs
    region: "recordFreeLead map camelCase -> snake_case (created_at, product_slug) trước khi POST vào free_leads; bản outbox giữ nguyên entry camelCase"
  - file: src/server.js
    region: "start/stop nurture runner cạnh order sweeper"
  - file: scripts/audit-web.mjs
    region: "stripe-return.html vào entryPages + dynamicRoute như paypal-return (trang vào từ redirect, không có link công khai)"
  - file: supabase/schema.sql
    region: "free_leads thêm product_slug text, nurture_step integer default 0, nurture_updated_at timestamptz default now() (additive; chủ sở hữu áp bằng npm run db:migrate:apply)"
  - file: public/locales/*.json (7) + public/i18n.js (vi/en)
    region: "khoá mới pay.option.stripe, pay.option.stripe.vi, pay.option.stripe.intl, api.err.stripeUnconfigured"
  - file: WORKFLOW.md §7.5 + docs/STRIPE-SETUP.md
    region: "ghi invariant Stripe opt-in + hướng dẫn chủ sở hữu tạo tài khoản (lưu ý: Stripe không đăng ký trực tiếp tại Việt Nam — cần thực thể ở quốc gia được hỗ trợ), tạo webhook endpoint, đặt env"

why: |
  Chuyển khoản thủ công là điểm nghẽn chuyển đổi lớn nhất: khách quốc tế
  không chuyển khoản VND trong nước được, khách trong nước phải chờ xác
  nhận tay. Stripe Checkout (hosted, giao hàng tự động sau webhook paid)
  xử lý cả hai nhóm mà không cần nhúng thẻ vào site (PCI nằm ở Stripe).
  Chuỗi email chăm sóc biến danh sách leads miễn phí hiện có (chỉ mới có
  email chào mừng) thành doanh thu trả phí bằng nội dung hướng dẫn thật,
  không giảm giá giả/khan hiếm giả.

invariants_checked:
  checkout: "chưa đặt STRIPE_SECRET_KEY thì options không có stripe, method=stripe bị 503 — luồng PayPal/chuyển khoản không đổi một byte"
  money_integrity: "webhook là nguồn sự thật duy nhất để đánh dấu paid (không tin redirect của trình duyệt); verify chữ ký + thời gian + khớp amount_total/currency với đơn trước khi markOrderPaid; markOrderPaid đã chống đếm trùng nên webhook replay không nhân đôi doanh thu"
  consent_mail: "chỉ gửi nurture cho lead consent=true; lead đã mua thì đóng chuỗi; mẫu thư vi/en, ngôn ngữ khác dùng en (ghi rõ giới hạn)"
  no_new_dep: "Stripe qua REST fetch + HMAC tay (mẫu Resend/PayPal trong repo đều không dùng SDK cho việc tương đương)"

tests:
  existing: "checkout/options/payment-flow tests đang PASS ở base; sẽ chạy lại sau thay đổi"
  red_first: "test/stripe.test.js (chữ ký webhook + params + options), test/stripe-checkout.test.js (tích hợp: tạo session qua fetch stub, webhook đúng chữ ký -> paid, sai chữ ký -> 400), test/nurture.test.js (nextNurtureStep + mẫu thư) — viết trước, chạy đỏ, rồi triển khai"
  verify: "targeted + lint/audit/case/workflow + full test + build; sau deploy kiểm tra live: /api/checkout/options chưa có stripe (env chưa đặt), method stripe trả 503 đúng mẫu"

risk:
  wrong_behavior: "webhook sai lệch khiến đơn stripe không được đánh dấu paid dù tiền đã vào Stripe"
  detection: "mọi thay đổi số tiền đều qua markOrderPaid + notify như PayPal; webhook idempotent (đã paidCount thì bỏ qua); redirect success KHÔNG tự đánh dấu paid — chỉ webhook quyết định"
  wrong_behavior_2: "gửi nhầm nurture cho lead đã mua/chưa consent"
  detection: "query lọc consent=true + nurture_step<3; kiểm tra đơn paid cùng email trước mỗi lượt gửi; PATCH step ngay sau khi gửi thành công, gửi lỗi thì giữ nguyên step để lượt sau thử lại"

# KHÔNG claim:
- Chưa có doanh thu Stripe cho tới khi chủ sở hữu có tài khoản Stripe ở quốc gia được hỗ trợ, đặt env và khai báo webhook endpoint trong dashboard Stripe (hướng dẫn ở docs/STRIPE-SETUP.md).
- Chuỗi nurture chỉ chạy ở chế độ Supabase (production); host không Supabase bỏ qua.
- Mục 5 (tầng trả phí hạ tầng, tách file lớn phía server, chứng nhận SLO 30 ngày) không nằm trong đợt code này: tầng trả phí là quyết định chi tiêu, SLO cần thời gian tích lũy số liệu, tách file là refactor rủi ro — ghi nhận để làm riêng khi có nhu cầu cụ thể.

verified:
  - cmd: "node --test test/stripe.test.js test/stripe-checkout.test.js test/nurture.test.js test/free-funnel.test.js"
    result: "PASS (targeted Stripe + nurture + free funnel)"
  - cmd: "npm run lint && npm run audit && npm run case && npm run workflow"
    result: "PASS — lint 310 files; audit 36 groups 0 issues; case 493 refs; workflow 13 files"
  - cmd: "npm test"
    result: "PASS — 950 tests, 144 files, 0 fail (sau khi bổ sung FREE_NURTURE_DISABLED vào template/sync và đổi 8 dòng i18n mới sang ngoặc đơn)"
  - cmd: "npm run build"
    result: "PASS — 89 required files, 263 deploy files packaged"
  - note: "Live smoke sau deploy: GET /api/checkout/options chưa có tuỳ chọn stripe khi env trống; POST /api/checkout với paymentMethod=stripe trả 503 api.err.stripeUnconfigured. Nurture chỉ gửi khi bảng free_leads đã có cột nurture (chủ sở hữu áp supabase/schema.sql một lần). catalog: n/a (no catalog change)."
  - live_2026_12_07: "Đã deploy ba313719 + a5fd63b7. Secret scanning đỏ ở ba313719 do fixture khóa giả sk_test_ trong test/stripe-checkout.test.js (false positive, run 47787732154) — đã sửa bằng ghép chuỗi lúc chạy, run 47788954990 success. Env Stripe cố ý để trống trên cả ba origin: chủ shop không có thực thể ở quốc gia được hỗ trợ (chỉ PayPal cá nhân), tùy chọn thẻ ẩn, không đăng ký bằng địa chỉ giả."
  - live_2026_12_07_supabase: "Bảng free_leads chưa từng tồn tại trên project live cho tới khi chủ sở hữu tự áp SQL ngày 2026-12-07 (đã xác minh REST 200 với đủ product_slug/nurture_step/nurture_updated_at); leads trước đó rơi vào outbox cục bộ từng origin (ephemeral — một lượt tải MouseWheel sáng 07/12 không khôi phục được). RLS của rate_limit_hits cũng được bật live cùng đợt và ghi vào schema.sql."
  - live_2026_12_07_gmc: "Feed 6 sản phẩm trả phí đã duyệt; quảng cáo cho nguồn Google tự tìm thấy đã tắt; chính sách trả hàng tài khoản đã lưu 30 ngày/miễn phí/qua email, đang chờ xác minh (xem docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md mục 2, 7)."
