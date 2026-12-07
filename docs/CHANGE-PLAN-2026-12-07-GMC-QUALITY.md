# Change plan — 2026-12-07 — cải thiện điểm chất lượng GMC (shipping + ảnh độ phân giải cao)

rev: 1

task: "Cải thiện các mục điểm chất lượng Merchant Center đang 'Chưa hoàn tất' mà code chạm được: khai shipping cost 0 cho sản phẩm số trong feed và ảnh bìa vuông 1200x1200 cho sản phẩm trả phí. Phần cấu hình tài khoản GMC (shipping service, returns) lập checklist cho chủ sở hữu — không bịa đặt phương thức thanh toán hay đánh giá."

base: 7f05ddbf (sau sync wave metrics; targeted baseline: merchant-feed + purchase-link-contract 10/10 PASS; artifact:budget shipped 4689,3/5000 KiB — còn ~311 KiB trống; nhóm releaseTracked đã over từ baseline local, không thuộc wave)

scope:
  - file: scripts/make-product-images.mjs
    region: "drawCard tham số hoá (W,H) giữ nguyên layout 1200x630 cho /og/; thêm cover vuông 1200x1200 cho sản phẩm TRẢ PHÍ (price>0) vào public/img/products/<slug>.png"
  - file: public/img/products/*.png
    region: "6 ảnh mới do generator sinh (pc-cleanup, ramcleaner-personal, ramcleaner-earlybird, ramcleaner-business, dotnet-sdk-portable-updater, excel-trusted-locations-setup)"
  - file: src/pages.js
    region: "productSquareCovers() như productCovers(); helper productFeedImages() (screenshot > cover vuông > /og/); merchantProductSchema image = [primary, additional?]; renderMerchantFeed thêm cột shipping(country:price:min_handling_time:max_handling_time:min_transit_time:max_transit_time) = VN/AU 0.00 VND:0:0:0:0 và additional_image_link = cover /og/"
  - file: test/merchant-feed.test.js
    region: "bỏ assertion cấm toàn bộ 'shipping' trong header (cấm nhầm cả thuộc tính giá shipping — lệnh cấm gốc nhắm vào shipping_weight/dimensions khiến GMC coi là hàng vật lý); thay bằng assertion chính xác: có shipping giá 0 đúng format, không có shipping_weight/length/width/height, additional_image_link là /og/"
  - file: config/capacity.json + scripts/lib/capacity.mjs
    region: "shippedAssetsKB 5000 -> 5250 (ghi lý do ở đây và trong GMC doc): 6 cover vuông ~68KB/ảnh vượt/headroom cũ chỉ ~311KB; budget là số tự đặt cho free tier từ 01/12, nay Google công bố chuẩn ảnh >=500x500 từ 31/01/2027 và điểm chất lượng trừ ảnh 1200x630 — đây là re-baseline có chủ đích như metrics baseline, không âm thầm"
  - file: docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md
    region: "MỚI — checklist cấu hình tài khoản GMC cho chủ sở hữu (shipping service, returns 14 ngày/miễn phí khớp schema + refund.html, target country AU, payments/promotions/đánh giá cửa hàng: chỉ bật khi thật)"
  - file: AGENTS.md
    region: "mục merchant listing: ghi invariant feed shipping giá 0 (VN+AU) + cấm shipping_weight/dimensions + ảnh vuông/additional"

why: |
  Ảnh chụp GMC 2026-12-07: Điểm chất lượng tổng thể 'Trung bình'. Các mục
  'Chưa hoàn tất': Phí vận chuyển (thiết lập dịch vụ vận chuyển), Thời hạn trả
  lại hàng + Chi phí trả lại hàng (thiết lập dịch vụ trả hàng), Hình ảnh có độ
  phân giải cao (0%), Hình ảnh cho mỗi mặt hàng (1 ảnh).
  - Shipping: đặc tả chính thức của Google (answer/12471847) nói rõ software/
    download phải khai shipping cost = 0 qua thuộc tính shipping hoặc account
    shipping settings, và shipping cost là BẮT BUỘC cho free listings/Shopping
    ads tại Úc (quốc gia benchmark trong ảnh). Feed hiện tại không có thuộc
    tính shipping giá nào — quyết định cũ chỉ cấm đúng shipping_weight/
    dimensions (khiến GMC hiểu là hàng vật lý), test cấm 'shipping' trong
    header đã cấm cả thuộc tính giá hợp lệ.
  - Ảnh: feed rơi xuống /og/<slug>.png 1200x630 (0,76MP, cạnh ngắn 630) —
    Google công bố từ 31/01/2027 mọi ảnh sản phẩm tối thiểu 500x500 và điểm
    chất lượng chấm 'độ phân giải cao' riêng. Cover vuông 1200x1200 (1,44MP)
    là ảnh do cùng generator vẽ ở độ phân giải thật, không upscale.
  - Returns/payments/promotions/store-rating: schema đã có
    MerchantReturnPolicy đầy đủ (14 ngày, FreeReturn, ReturnByMail khớp
    /refund); phần còn thiếu là cấu hình tài khoản — code không làm thay được
    và không được bịa (Google Pay/Apple Pay khi checkout chưa hỗ trợ, sao đánh
    giá tự thu thập — ADR-0003 giữ nguyên).

invariants_checked:
  checkout: "không đổi luồng mua/giá/catalogue; feed chỉ thêm cột shipping giá 0 + additional_image_link, giữ nguyên mọi cột cũ và thứ tự cột cũ ở đầu (test startsWith ở ai-discovery không đổi)"
  merchant_policy: "shipping 0 VND khớp shippingDetails schema (0, delivery 0 ngày) và landing page (giao hàng số); không thêm rating/promotion giả"
  images: "cover vuông do generator vẽ tuyên bố thật (tên SP + platform + version, không giá/khuyến mãi như /og/); không upscale từ /og/"
  budget: "shippedAssetsKB nới 5000->5250 công khai tại đây + capacity.json default đồng bộ; artifact:budget phải PASS shipped sau thay đổi (release group over từ baseline local, ghi riêng)"
  i18n: "không đổi copy; shipping value là format máy"
  repo_live_parity: "feed là route động /merchant-feed.tsv nên deploy là có hiệu lực; không đổi data/products.json"

tests:
  existing: "targeted baseline trước đợt: merchant-feed + purchase-link-contract PASS 10/10"
  added/changed: "test/merchant-feed.test.js — assertion shipping/additional mới (viết trước, đỏ trước khi sửa)"
  red_first: "chạy targeted sau khi sửa test, trước khi sửa pages.js/generator"

risk:
  wrong_behavior: "format shipping sai khiến GMC disapprove toàn bộ item; ảnh vuông lỗi layout"
  detection: "format theo đúng ví dụ chính thức answer/12471847 (named sub-attributes, VN:0.00 VND:0:0:0:0, policies cách nhau bởi dấu phẩy như ví dụ offer-override); test khoá format; kiểm tra kích thước file bằng System.Drawing + artifact:budget; GMC chỉ ingest lại khi fetch feed — có thể rollback bằng git revert nếu GMC báo lỗi format"

# WHAT THIS WAVE DOES NOT CLAIM:
- Không tự động tăng điểm GMC: điểm tính trên cửa sổ 30 ngày và cần chủ sở hữu cấu hình shipping/returns ở cấp tài khoản (checklist kèm theo) + GMC crawl lại feed.
- Cover vuông là ảnh bìa do generator vẽ (như /og/ hiện tại được GMC chấp nhận cho software), không phải screenshot; screenshot thật (imageUrl) vẫn thắng khi có.
- Không bật Google Pay/Apple Pay/Amazon Pay, không thêm khuyến mãi, không thêm sao đánh giá.

verified:
  - cmd: "node --test test/merchant-feed.test.js (sau khi sửa test, trước khi sửa code)"
    result: "ĐỎ 3/7 đúng dự đoán: thiếu cột shipping, thiếu test shipping/ảnh, row 11 cột < 13."
  - cmd: "npm run assets:products"
    result: "8 cover /og/ + 6 cover vuông 1200x1200 (chỉ sản phẩm trả phí); kiểm tra System.Drawing: cả 6 file 1200x1200, 69-74 KiB. Hai file /og/ thay đổi byte khi regenerate (dữ liệu catalogue đã tiến hoá) đã restore — /og/ giữ nguyên bản đã được chấp nhận, wave chỉ thêm file mới."
  - cmd: "node --test test/merchant-feed.test.js test/purchase-link-contract.test.js test/capacity-config.test.js"
    result: "PASS 16/16. Feed mẫu: image_link=/img/products/pc-cleanup.png, shipping='VN:0.00 VND:0:0:0:0,AU:0.00 VND:0:0:0:0', additional_image_link=/og/pc-cleanup.png."
  - cmd: "npm test (full)"
    result: "Lần đầu đỏ: worker chết im lặng ở shard 1. Tách shard + chạy từng file tìm ra test/ai-discovery.test.js:428 khóa cứng 11 cột và cấm mọi chữ 'shipping' — cùng một lỗi cấm-nhầm như merchant-feed test. Cập nhật thành 13 cột + cấm shipping_weight thay vì shipping; file đó PASS 23/23 riêng lẻ. Chạy lại full: PASS 141 file, tất cả xanh."
  - cmd: "npm run lint / audit / case / workflow; npm run build"
    result: "PASS — lint 303; audit 36/0; case 475; workflow 13; build PASS 257 deploy files (kế thừa 251 + 6 cover vuông)."
  - cmd: "npm run artifact:budget"
    result: "shipped assets 5127,6 KiB < 5250 (PASS nhóm shipped). Nhóm releaseTrackedKB vẫn OVER (41591 > 3072) — baseline local có từ trước wave: thư mục release/ trên máy này có 36 file zip do build tích lũy, trong git chỉ có 3 file tracked; không thuộc wave này."
  - note: "Chưa deploy trong wave này — feed/ảnh có hiệu lực khi chủ sở hữu _Sync. Điểm GMC chỉ nhích sau khi (a) deploy, (b) chủ sở hữu cấu hình shipping service + returns ở cấp tài khoản theo docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md, (c) GMC fetch lại feed; điểm tính trên cửa sổ 30 ngày."
