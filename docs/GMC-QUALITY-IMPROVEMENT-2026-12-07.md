# Cải thiện điểm chất lượng GMC — việc trong code và việc trên tài khoản

Ảnh chụp GMC ngày 2026-12-07: **Điểm chất lượng tổng thể: Trung bình** (dưới mức trung bình). Các mục "Chưa hoàn tất" trong ảnh, đối chiếu với hiện trạng:

| Mục trong ảnh | Hiện trạng | Xử lý |
|---|---|---|
| Phí vận chuyển — "Thiết lập dịch vụ vận chuyển" | Chưa có shipping service ở cấp tài khoản; feed chưa khai thuộc tính `shipping` giá | Code: feed đã khai `shipping` 0đ cho VN+AU (xem dưới). Chủ sở hữu: tạo shipping service ở cấp tài khoản (mục 1) |
| Thời gian giao hàng — "Tốt" (~2 ngày) | Đã có từ schema `deliveryTime` 0 ngày | Không cần làm gì thêm |
| Thời hạn trả lại hàng / Chi phí trả lại hàng — "Thiết lập dịch vụ trả hàng" | Schema đã có `MerchantReturnPolicy` (30 ngày, FreeReturn, ReturnByMail). Cấu hình returns ở cấp tài khoản đã lưu 2026-12-07, đang chờ xác minh | Mục 2 |
| Hình ảnh có độ phân giải cao — 0% | Feed dùng ảnh `/og/` 1200×630 (0,76 MP) | Code: cover vuông 1200×1200 làm `image_link` chính |
| Hình ảnh cho mỗi mặt hàng — 1 ảnh | Chỉ một ảnh `/og/` | Code: `additional_image_link` = cover `/og/`, schema `image` có 2 ảnh |
| Tỷ lệ từ chối chương trình khuyến mãi | Chưa tham gia chương trình khuyến mãi | Tuỳ chọn, mục 5 — chỉ khi có khuyến mãi thật |
| Ví điện tử (PayPal, Google Wallet, Apple Pay, Amazon Pay) — mới PayPal Bật | Checkout thật nhận PayPal (+ MoMo/ZaloPay chuyển khoản thủ công nội địa) | Mục 4 — chỉ bật khi checkout thật sự hỗ trợ |
| Điểm xếp hạng cửa hàng | Chưa tham gia chương trình đánh giá | Mục 6 — đăng ký ở tài khoản, không tự thêm sao |

## Đã làm bằng code (deploy là có hiệu lực sau khi GMC fetch lại feed)

- `/merchant-feed.tsv`: thêm cột `shipping(country:price:min_handling_time:max_handling_time:min_transit_time:max_transit_time)` với giá trị `VN:0.00 VND:0:0:0:0,AU:0.00 VND:0:0:0:0` — phí vận chuyển 0đ, xử lý/vận chuyển 0 ngày, khớp `shippingDetails` trong JSON-LD và bản chất giao hàng số. Google yêu cầu khai shipping cost (kể cả 0) cho free listings/Shopping ads tại Úc và các nước trong danh sách bắt buộc (answer/12471847: "Submit shipping cost as 0 ... when advertising an intangible product such as ... downloadable software"). Không khai `shipping_weight`/kích thước — đó là dấu hiệu hàng vật lý và đã gây lỗi currency trong quá khứ.
- Ảnh: `image_link` là cover vuông **1200×1200** (`/img/products/<slug>.png`, do `scripts/make-product-images.mjs` vẽ ở độ phân giải thật — không upscale từ `/og/`); `additional_image_link` là cover `/og/` 1200×630. JSON-LD `Product.image` cũng có hai ảnh theo thứ tự này. Sản phẩm có `imageUrl` (screenshot thật) vẫn thắng làm ảnh chính. Từ 31/01/2027 Google bắt buộc mọi ảnh sản phẩm ≥500×500 — cover vuông thỏa cả chuẩn đó.
- `shippedAssetsKB` trong `config/capacity.json`: 5000 → 5250 KiB, lý do ghi ở `docs/CHANGE-PLAN-2026-12-07-GMC-QUALITY.md`. Ngày 2026-12-08 tiếp tục re-baseline lên **5450 KiB** cho hai ảnh chụp terminal nhúng trong bài hướng dẫn cài .NET SDK (WebP 860px, 134 KiB sau khi nén từ 411 KiB GIF tĩnh một frame); lý do ghi ở `scripts/lib/capacity.mjs`.

## Chủ sở hữu cấu hình trong Merchant Center

### 1) Dịch vụ vận chuyển (mục "Phí vận chuyển: Thiết lập dịch vụ vận chuyển")

Vào **Cài đặt → Vận chuyển (Shipping settings)** và tạo một shipping service:

- Tên dịch vụ: `Giao hàng số — Miễn phí` (tên không hiển thị cho khách)
- Quốc gia giao hàng: **Việt Nam**. Thêm **Úc** nếu tài khoản vẫn nhắm bán sang Úc (xem mục 3)
- Phí vận chuyển: **cố định 0đ (VND)** cho mọi đơn
- Thời gian xử lý: tối thiểu 0 — tối đa 0 ngày; Thời gian vận chuyển: 0 — 0 ngày (khách tải xuống ngay sau thanh toán — đúng như website công bố)

Giá trị này phải khớp feed (`shipping` 0đ) và JSON-LD; lệch nhau là lỗi "thông tin không nhất quán" quen thuộc.

Trạng thái kiểm chứng 2026-12-07: tài khoản đã có một shipping policy (Miễn phí, thời gian giao hàng 0–7 ngày, áp cho tất cả sản phẩm) — khoảng này bao hàm khai báo 0 ngày trong feed/schema, không cần tạo thêm trừ khi GMC báo thiếu.

### 2) Dịch vụ trả hàng (mục "Trải nghiệm trả lại hàng")

Vào **Cài đặt → Vận chuyển và trả hàng → Chính sách trả hàng (Returns)**:

- Đã lưu 2026-12-07 trên chính sách "Chuẩn cho Việt Nam": **thời hạn 30 ngày**, **phí trả hàng miễn phí**, phương thức **qua email**, tình trạng sản phẩm "mới và đã sử dụng một chút", URL `https://sonvudev.com/refund`. **Đã xác minh** ngày 2026-12-08 — sau khi (a) giữ hạn 30 ngày thay vì 7 (7 lệch với `merchantReturnDays=30` trên schema và chữ "30 ngày" trên /refund) và (b) sửa dòng mở đầu /refund để dùng đúng cụm "trả lại hàng / khiếm khuyết / không khiếm khuyết" mà GMC đối chiếu (xem `docs/CHANGE-PLAN-2026-12-08-REFUND-GMC-WORDING.md`). Không dùng lựa chọn "chỉ khiếm khuyết" — wizard tự xóa hạn ngày thành "Không áp dụng", làm lệch schema.
- **Giới hạn của wizard GMC (đã kiểm chứng trực tiếp):** chọn "chỉ chấp nhận trả hàng với sản phẩm khiếm khuyết" thì hạn ngày tự bị xóa thành "Không áp dụng" — không giữ được đồng thời "chỉ khiếm khuyết" + "30 ngày". Cấu hình đã lưu chọn giữ **30 ngày** cho khớp schema/web (`merchantReturnDays=30`) và dùng lựa chọn chấp nhận cả trường hợp không khiếm khuyết.
- **Quan trọng — khai đúng chính sách thật:** trang /refund chỉ hoàn toàn tiền cho các trường hợp mục 1 (phần mềm không chạy được và không khắc phục trong 7 ngày; sản phẩm không đúng mô tả; tính tiền trùng/sai; đã trả tiền nhưng không nhận được mã tra cứu và không cấp lại được trong 7 ngày) và loại trừ đổi ý sau khi đã tải/sử dụng, mua nhầm phiên bản/sản phẩm. Cấu hình GMC hiện tại rộng hơn /refund ở điểm điều kiện (nhưng khớp về hạn 30 ngày và miễn phí) — Google đối chiếu khi xác minh; nếu bị bác, phương án dự phòng là về "chỉ khiếm khuyết" + "Không áp dụng" và sống với hạn bị xóa.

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

### 7) Quảng cáo Shopping (Google Ads) và item Google tự tìm thấy — trạng thái 2026-12-07

- Tài khoản Google Ads `sonvudev.com` (951-309-3982) đã liên kết với Merchant Center; chiến dịch Performance Max "Quảng bá sản phẩm" đã tạo (bật, ngân sách rất nhỏ 1đ/ngày, tất cả sản phẩm trong feed).
- **Thông tin thanh toán cố ý chưa thiết lập** (quyết định chủ shop 2026-12-07: chờ sản phẩm có lợi nhuận mới đầu tư; chi phí quảng cáo là tiền thật theo click, giới hạn bởi ngân sách ngày). Google Ads không nhận PayPal; khi bật sẽ dùng thẻ Visa/Mastercard hoặc MoMo e-wallet (hỗ trợ tại VN — lần đầu bị giữ tạm 200.000đ để xác minh, hoàn lại trong một tuần). Bật lại chỉ cần nhập phương thức thanh toán, không phải dựng campaign từ đầu. Xóa/tạm dừng campaign được bất cứ lúc nào.
- Nguồn "Do Google tìm thấy" (`sonvudev.com`, 16 item quét từ website gồm bản trùng theo ngôn ngữ và giá cũ 99.000đ của hai sản phẩm nay đã miễn phí): đã tắt quảng cáo cho nguồn này trong Cài đặt → Nguồn dữ liệu → ⋮ → "Không cho phép quảng cáo về các sản phẩm do Google tìm thấy". Quảng cáo chỉ chạy trên các item từ feed (`PRODUCTS SOURCE 2`). Cập nhật 2026-12-08: `.NET SDK Portable Updater` chuyển miễn phí (giá 0) nên rời khỏi feed — feed còn **5 item trả phí** (pc-cleanup, 3 biến thể RAMCleaner, excel-trusted-locations-setup); cần chủ sở hữu bấm **Fetch now** để GMC nạp lại feed và duyệt 5 item (bản 6 item đã Fetch và duyệt ngày 2026-12-07).

## Sau khi cấu hình xong: kiểm tra lại

1. Deploy code (feed mới có hiệu lực trên `/merchant-feed.tsv`).
2. Trong GMC: mở nguồn cấp dữ liệu của feed → **Fetch ngay (Fetch now)** → chờ fetch xong, mở từng sản phẩm kiểm tra không có lỗi mới ở `shipping`/hình ảnh.
3. Điểm chất lượng tính trên **30 ngày** dữ liệu: các mục vừa bổ sung sẽ tăng dần trong các tuần sau, không nhảy ngay.
4. Nếu GMC báo lỗi format ở thuộc tính `shipping`, chụp lỗi cụ thể gửi lại để sửa tiếp — đừng tự gỡ cột shipping khỏi feed.

### 8) Tín hiệu theo quốc gia — Úc / Canada / Vương quốc Anh / Mỹ báo "Thiếu tín hiệu" (09/12/2026)

Ảnh chụp GMC ngày 09/12/2026: thẻ "Chất lượng của hàng" báo **Úc, Canada, Vương quốc Anh** ở trạng thái "Thiếu tín hiệu" kèm nút "Khắc phục". Nguyên nhân đã kiểm chứng trong code trước đợt sửa này: feed chỉ khai shipping cho VN+AU (và AU bằng VND), JSON-LD chỉ nêu VN ở `shippingDestination`/`applicableCountry`, trong khi Google bắt buộc khai phí vận chuyển cho Úc, Canada, Anh, Mỹ (answer/12471847 — hàng số tải xuống khai 0 bằng tiền tệ của nước đích).

Quyết định chủ shop 09/12/2026: **bán cả AU, CA, GB, US** (giao số tức thì toàn cầu, PayPal quốc tế). Đã làm bằng code (deploy + GMC Fetch lại feed là có hiệu lực): ô `shipping` trong feed khai 0 cho VN/AU/CA/GB/US tại nguồn duy nhất `SERVED_COUNTRIES` trong `src/pages.js`; schema nêu cả 5 nước ở `shippingDestination` và `applicableCountry` của return policy 30 ngày/miễn phí.

**Đính chính cùng ngày 09/12 — một tiền tệ duy nhất cho mỗi sản phẩm:** bản đầu của đợt này khai mỗi nước bằng tiền tệ của nước đó (AUD/CAD/GBP/USD) và GMC đã **từ chối phê duyệt cả 5 sản phẩm** với lỗi "Đơn vị tiền tệ không nhất quán": GMC chỉ cho **một** đơn vị tiền tệ trên mỗi sản phẩm cho mọi thuộc tính liên quan đến giá (`price`, shipping…), kể cả khi mọi giá trị đều bằng 0. Đã sửa ngay trong ngày: mọi mục shipping đều bằng **VND** (đơn vị tiền của `price`). Hệ quả: tín hiệu quốc gia do nước đích (`country:`) đảm nhiệm, còn cấu hình shipping service ở cấp tài khoản trong GMC cũng phải dùng một tiền tệ duy nhất với giá bán — khai 0đ VND cho cả 5 nước là khớp cả feed lẫn tài khoản.

Chủ sở hữu cần làm trong Merchant Center để tín hiệu khớp hoàn toàn (code không bấm thay được):

1. **Cài đặt → Vận chuyển**: shipping service hiện có thêm quốc gia **Úc, Canada, Vương quốc Anh, Mỹ** — phí cố định **0** cho mọi đơn, xử lý 0–0 ngày, vận chuyển 0–0 ngày (giao số tức thì, khớp feed/schema/website).
2. **Cài đặt → Vận chuyển và trả hàng → Chính sách trả hàng**: áp chính sách 30 ngày / trả hàng miễn phí / qua email cho cả 5 nước VN, AU, CA, GB, US (hiện chỉ có VN) — khớp `applicableCountry` trên schema và trang /refund.
3. **Cài đặt tài khoản → Quốc gia mục tiêu**: giữ VN, AU, CA, GB, US (không bỏ nước nào — bỏ là mất thị trường, không phải sửa lỗi).
4. Mở nguồn cấp dữ liệu feed → **Fetch ngay (Fetch now)** → chờ fetch xong và mở từng sản phẩm kiểm tra thuộc tính `shipping` không báo lỗi.
5. Điểm chất lượng theo quốc gia tính trên dữ liệu lăn 30 ngày: các thẻ "Thiếu tín hiệu" chỉ chuyển trạng thái sau khi tín hiệu mới được nạp và có dữ liệu, không nhảy ngay.

Lưu ý thuế (quyết định 09/12/2026, theo dõi khi doanh thu tăng): bán dịch vụ số vào ANH/AU/CA/MỸ có ngưỡng đăng ký thuế riêng theo từng nước (VAT/GST/HST…) khi vượt ngưỡng doanh thu của nước đó; dưới ngưỡng phần lớn trường hợp chưa phát sinh nghĩa vụ đăng ký, nhưng GMC có thể hỏi cấu hình thuế khi thêm quốc gia — khai đúng tình trạng thật của shop ở wizard, không khai khống.
