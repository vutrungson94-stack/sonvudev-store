# Cải thiện điểm chất lượng GMC — việc trong code và việc trên tài khoản

Ảnh chụp GMC ngày 2026-12-07: **Điểm chất lượng tổng thể: Trung bình** (dưới mức trung bình). Các mục "Chưa hoàn tất" trong ảnh, đối chiếu với hiện trạng:

| Mục trong ảnh | Hiện trạng | Xử lý |
|---|---|---|
| Phí vận chuyển — "Thiết lập dịch vụ vận chuyển" | Chưa có shipping service ở cấp tài khoản; feed chưa khai thuộc tính `shipping` giá | Code: feed đã khai `shipping` 0đ cho VN+AU (xem dưới). Chủ sở hữu: tạo shipping service ở cấp tài khoản (mục 1) |
| Thời gian giao hàng — "Tốt" (~2 ngày) | Đã có từ schema `deliveryTime` 0 ngày | Không cần làm gì thêm |
| Thời hạn trả lại hàng / Chi phí trả lại hàng — "Thiết lập dịch vụ trả hàng" | Schema đã có `MerchantReturnPolicy` (14 ngày, FreeReturn, ReturnByMail). Thiếu cấu hình returns ở cấp tài khoản | Chủ sở hữu: mục 2 |
| Hình ảnh có độ phân giải cao — 0% | Feed dùng ảnh `/og/` 1200×630 (0,76 MP) | Code: cover vuông 1200×1200 làm `image_link` chính |
| Hình ảnh cho mỗi mặt hàng — 1 ảnh | Chỉ một ảnh `/og/` | Code: `additional_image_link` = cover `/og/`, schema `image` có 2 ảnh |
| Tỷ lệ từ chối chương trình khuyến mãi | Chưa tham gia chương trình khuyến mãi | Tuỳ chọn, mục 5 — chỉ khi có khuyến mãi thật |
| Ví điện tử (PayPal, Google Wallet, Apple Pay, Amazon Pay) — mới PayPal Bật | Checkout thật nhận PayPal (+ MoMo/ZaloPay chuyển khoản thủ công nội địa) | Mục 4 — chỉ bật khi checkout thật sự hỗ trợ |
| Điểm xếp hạng cửa hàng | Chưa tham gia chương trình đánh giá | Mục 6 — đăng ký ở tài khoản, không tự thêm sao |

## Đã làm bằng code (deploy là có hiệu lực sau khi GMC fetch lại feed)

- `/merchant-feed.tsv`: thêm cột `shipping(country:price:min_handling_time:max_handling_time:min_transit_time:max_transit_time)` với giá trị `VN:0.00 VND:0:0:0:0,AU:0.00 VND:0:0:0:0` — phí vận chuyển 0đ, xử lý/vận chuyển 0 ngày, khớp `shippingDetails` trong JSON-LD và bản chất giao hàng số. Google yêu cầu khai shipping cost (kể cả 0) cho free listings/Shopping ads tại Úc và các nước trong danh sách bắt buộc (answer/12471847: "Submit shipping cost as 0 ... when advertising an intangible product such as ... downloadable software"). Không khai `shipping_weight`/kích thước — đó là dấu hiệu hàng vật lý và đã gây lỗi currency trong quá khứ.
- Ảnh: `image_link` là cover vuông **1200×1200** (`/img/products/<slug>.png`, do `scripts/make-product-images.mjs` vẽ ở độ phân giải thật — không upscale từ `/og/`); `additional_image_link` là cover `/og/` 1200×630. JSON-LD `Product.image` cũng có hai ảnh theo thứ tự này. Sản phẩm có `imageUrl` (screenshot thật) vẫn thắng làm ảnh chính. Từ 31/01/2027 Google bắt buộc mọi ảnh sản phẩm ≥500×500 — cover vuông thỏa cả chuẩn đó.
- `shippedAssetsKB` trong `config/capacity.json`: 5000 → 5250 KiB, lý do ghi ở `docs/CHANGE-PLAN-2026-12-07-GMC-QUALITY.md`.

## Chủ sở hữu cấu hình trong Merchant Center

### 1) Dịch vụ vận chuyển (mục "Phí vận chuyển: Thiết lập dịch vụ vận chuyển")

Vào **Cài đặt → Vận chuyển (Shipping settings)** và tạo một shipping service:

- Tên dịch vụ: `Giao hàng số — Miễn phí` (tên không hiển thị cho khách)
- Quốc gia giao hàng: **Việt Nam**. Thêm **Úc** nếu tài khoản vẫn nhắm bán sang Úc (xem mục 3)
- Phí vận chuyển: **cố định 0đ (VND)** cho mọi đơn
- Thời gian xử lý: tối thiểu 0 — tối đa 0 ngày; Thời gian vận chuyển: 0 — 0 ngày (khách tải xuống ngay sau thanh toán — đúng như website công bố)

Giá trị này phải khớp feed (`shipping` 0đ) và JSON-LD; lệch nhau là lỗi "thông tin không nhất quán" quen thuộc.

### 2) Dịch vụ trả hàng (mục "Trải nghiệm trả lại hàng")

Vào **Cài đặt → Vận chuyển và trả hàng → Chính sách trả hàng (Returns)**:

- Bật trả hàng; **thời hạn 14 ngày** kể từ ngày thanh toán
- **Phí trả hàng: miễn phí** (bên bán chịu) — khớp `FreeReturn` trong schema
- Phương thức: qua thư/email (By mail) — hướng dẫn khách gửi yêu cầu tới email hỗ trợ đang công bố ở [/refund](https://sonvudev.com/refund), kèm mã đơn hàng
- Nếu GMC hỏi URL chính sách trả hàng: `https://sonvudev.com/refund`
- **Quan trọng — khai đúng chính sách thật:** trang /refund chỉ hoàn toàn tiền cho các trường hợp mục 1 (phần mềm không chạy được và không khắc phục trong 7 ngày; sản phẩm không đúng mô tả; tính tiền trùng/sai; đã trả tiền nhưng không nhận được mã tra cứu và không cấp lại được trong 7 ngày) và loại trừ đổi ý sau khi đã tải/sử dụng, mua nhầm phiên bản/sản phẩm. Nếu phần cấu hình trả hàng của GMC cho phép mô tả ngoại lệ/điều kiện, ghi theo đúng /refund — không khai "hoàn tiền mọi trường hợp" vì website không hứa thế (khai sai là "trình bày sai").

### 3) Quốc gia mục tiêu (benchmark trong ảnh là Úc)

Ảnh chấm điểm so sánh với "các doanh nghiệp khác ở Úc". Vào **Cài đặt tài khoản → Quốc gia mục tiêu**:

- Nếu cửa hàng thực tế không bán cho khách Úc: bỏ Úc khỏi quốc gia mục tiêu — phần so sánh điểm sẽ chuyển sang thị trường thật.
- Nếu vẫn bán cho Úc (PayPal quốc tế, tải số toàn cầu): giữ Úc và đảm bảo shipping service ở mục 1 bao phủ Úc (feed đã khai AU 0đ).

### 4) Phương thức thanh toán (mục "Ví điện tử")

PayPal đã **Bật** — để nguyên. Google Pay / Apple Pay / Amazon Pay: **chỉ bật khi checkout thật sự nhận**. Checkout hiện tại chỉ có PayPal (và chuyển khoản MoMo/ZaloPay thủ công cho khách nội địa — không thuộc danh mục ví mà Google đếm). Muốn có thêm ví, phải tích hợp cổng thanh toán hỗ trợ chúng (ví dụ Stripe) trước rồi mới bật trong GMC. Bật khống một phương thức không nhận được là lỗi trình bày sai.

### 5) Chương trình khuyến mãi (tuỳ chọn)

Mục "Tỷ lệ từ chối chương trình khuyến mãi" chỉ liên quan khi tham gia chương trình khuyến mãi của Google. Chỉ tham gia khi có chương trình khuyến mãi thật; không cần chạy khuyến mãi chỉ để lấy điểm.

### 6) Điểm xếp hạng cửa hàng

Đăng ký **Chương trình đánh giá khách hàng** trong tài khoản Merchant Center để Google thu thập đánh giá thật của người mua. Không tự thêm sao/điểm đánh giá vào website hay JSON-LD (xem `docs/ADR/0003-merchant-schema-without-ratings.md`).

## Sau khi cấu hình xong: kiểm tra lại

1. Deploy code (feed mới có hiệu lực trên `/merchant-feed.tsv`).
2. Trong GMC: mở nguồn cấp dữ liệu của feed → **Fetch ngay (Fetch now)** → chờ fetch xong, mở từng sản phẩm kiểm tra không có lỗi mới ở `shipping`/hình ảnh.
3. Điểm chất lượng tính trên **30 ngày** dữ liệu: các mục vừa bổ sung sẽ tăng dần trong các tuần sau, không nhảy ngay.
4. Nếu GMC báo lỗi format ở thuộc tính `shipping`, chụp lỗi cụ thể gửi lại để sửa tiếp — đừng tự gỡ cột shipping khỏi feed.
