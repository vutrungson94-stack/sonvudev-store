# Bật thanh toán thẻ quốc tế bằng Stripe — hướng dẫn cho chủ sở hữu

Code đã xong và chạy theo biến môi trường: chưa đặt khóa thì tùy chọn thẻ
không xuất hiện ở đâu cả, luồng PayPal/chuyển khoản giữ nguyên. Bạn chỉ cần
tạo tài khoản Stripe, lấy hai khóa rồi đặt vào env trên cả ba origin.

## Trạng thái tại 2026-12-07

Code đã deploy lên cả ba origin (`ba313719`, sửa false-positive quét secret ở
`a5fd63b7`) nhưng env **cố ý để trống**: chủ shop chưa có thực thể ở quốc gia
được hỗ trợ (chỉ có PayPal cá nhân tại Việt Nam) nên chưa đăng ký Stripe hợp lệ
được — và không đăng ký bằng địa chỉ giả/danh tính mượn vì rủi ro đóng băng tiền.
Hậu quả vận hành: tùy chọn thẻ ẩn hoàn toàn, `paymentMethod=stripe` trả 503
đúng mẫu, PayPal/chuyển khoản hoạt động như cũ. Khi có thực thể hợp lệ, làm các
bước dưới đây và đặt env — không cần sửa code.

## Điều kiện tiên quyết (đọc trước)

Stripe **không cho đăng ký tài khoản trực tiếp tại Việt Nam**. Bạn cần một
thực thể ở quốc gia được hỗ trợ (ví dụ công ty TNHH tại Singapore/Hoa Kỳ/Anh,
hoặc Stripe Atlas nếu bạn muốn lập công ty tại Mỹ). Nếu chưa có thực thể như
vậy, bước dưới đây chưa làm được — không có cách lách hợp lệ. Khi nào có tài
khoản ở quốc gia được hỗ trợ thì làm tiếp theo thứ tự dưới đây.

## Bước 1 — Tạo tài khoản và bật Checkout

1. Vào `https://dashboard.stripe.com/register` → đăng ký bằng email của bạn,
   quốc gia của thực thể bạn sở hữu, điền thông tin doanh nghiệp và tài khoản
   ngân hàng nhận tiền tại quốc gia đó.
2. Xác minh danh tính theo yêu cầu của Stripe (giấy tờ thực thể + người đại diện).

## Bước 2 — Lấy khóa API (test trước, live sau)

1. **Developers → API keys**: sao chép **Secret key** (`sk_test_...`). Code
   không cần publishable key vì Checkout là trang hosted của Stripe.
2. Chưa đặt env ở bước này: tùy chọn thẻ chỉ xuất hiện khi có **cả**
   `STRIPE_SECRET_KEY` lẫn `STRIPE_WEBHOOK_SECRET`, nên lấy webhook secret
   trước rồi đặt cả hai cùng lúc ở bước 3.

## Bước 3 — Khai báo webhook, rồi đặt env

1. **Developers → Webhooks → Add endpoint**:
   - URL: `https://sonvudev.com/api/stripe/webhook`
   - Events: `checkout.session.completed` và `checkout.session.async_payment_succeeded`
2. Sao chép **Signing secret** dạng `whsec_...`.
3. Đặt cả hai env trên Render: `STRIPE_SECRET_KEY=sk_test_...` và
   `STRIPE_WEBHOOK_SECRET=whsec_...` → chạy `npm run env:sync:auto` để đồng bộ
   sang Fly/GCP (cả hai khóa đã có trong danh sách đồng bộ).

## Bước 4 — Kiểm tra và lên live

1. Thanh toán thử bằng thẻ test `4242 4242 4242 4242` (hạn tương lai, CVC bất kỳ)
   trên một sản phẩm trả phí — kỳ vọng: đơn chuyển sang **paid**
   và email tải xuống được gửi (webhook xử lý async nên có thể chậm vài giây).
2. Kiểm tra thêm: thanh toán thẻ test bị từ chối (ví dụ `4000 0000 0000 0002`)
   phải quay về trang với đơn vẫn pending, không được đánh dấu đã trả.
3. Khi ổn định: bật **live mode** trong Stripe, thay `sk_test_...` bằng
   `sk_live_...` và tạo webhook endpoint thứ hai cho live mode, đặt
   `STRIPE_WEBHOOK_SECRET` của live endpoint. Test key và live key không dùng chung.

## Lưu ý vận hành

- Đơn Stripe chỉ được đánh dấu đã trả bởi **webhook có chữ ký hợp lệ** —
  tiền về Stripe mà webhook chưa tới thì đơn vẫn pending; xem log webhook
  trong dashboard Stripe khi hỗ trợ khách.
- Hoàn tiền vẫn xử lý như các phương thức khác: đánh dấu refunded trong
  trang quản trị của shop và hoàn tiền phía Stripe để khớp sổ.
- Phí Stripe (khoảng 2,9% + cố định theo quốc gia, trừ trước khi chuyển tiền)
  do tài khoản Stripe chịu — hệ thống không cộng thêm phí này vào giá khách trả.
