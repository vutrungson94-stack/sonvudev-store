# Change plan — 2026-12-07 — sponsor slot scoped theo sản phẩm trên mọi bề mặt

rev: 1

task: "Chặn slot quảng cáo scoped theo slug (USB cho Spark, chuột cho MouseWheel) xuất hiện trên bề mặt không thuộc sản phẩm đó — đặc biệt /free?product=mousewheel-vba đang hiện quảng cáo USB. Bề mặt scoped theo sản phẩm phải truyền slug; bề mặt chung chỉ quay vòng slot không scoped (cộng legacy single-slot như trước)."

base: 489da0cb

scope:
  - file: src/pages.js
    region: "sponsorSlot(slug?): chỉ quay vòng slot đủ điều kiện theo slug (không slug => chỉ slot không scoped, cộng legacy env.sponsor như cũ; có slug => slot không scoped + slot đúng slug đó)"
  - file: src/app.js
    region: "placeholder sponsor trong renderPage dùng sponsorSlotForContext('official', freeProductSlug || undefined) thay vì sponsorSlot() không slug; import tương ứng"
  - file: test/sponsor-context.test.js
    region: "thêm test hồi quy: sponsorSlot() không bao giờ trả slot scoped; sponsorSlot('mousewheel-vba') không bao giờ trả slot Spark (quét theo ngày qua sponsorForDay với now giả lập qua env.sponsors tạm)"

why: |
  Báo cáo chủ sở hữu 2026-12-07: trang MouseWheel hiện quảng cáo USB. Kiểm tra
  live cùng ngày: trang sản phẩm + bài guide MouseWheel ĐÚNG (link chuột),
  nhưng /free?product=mousewheel-vba hiện "USB Philips 3.2..." — một pick
  slot scoped cho Spark. Nguyên nhân: src/app.js:699 thay placeholder sponsor
  bằng sponsorSlot() = sponsorForDay(env.sponsors) xoay trên MỌI slot kể cả
  scoped, bất chấp freeProductSlug đã có trong renderPage. Cùng lỗ hổng ở
  các bề mặt chung khác dùng sponsorSlot(): blog index (blog.js:617) và bài
  không phải guide (blog.js:485) — hôm nay blog index cũng đang hiện USB
  Philips nhờ rotation chung. Tài liệu trong sponsors.mjs đã ghi "a slot with
  a slug only ever renders for that product" nhưng sponsorSlot() không thực
  thi điều đó.

invariants_checked:
  sponsor_rules: "không thêm mạng quảng cáo/script/pixel; slot scoped chỉ render đúng sản phẩm; slot legacy SPONSOR_* giữ nguyên vai trò fallback cho bề mặt chung/official của Spark như sponsorSlotForContext đã quy định"
  checkout: "không đổi luồng mua; /free vẫn là trang tải miễn phí, chỉ sponsor card đổi đúng sản phẩm"
  behavior_general_surfaces: "trang chung (home/blog index/bài thường) từ nay không quay slot scoped — với cấu hình hiện tại (mọi slot đều scoped) các bề mặt này không hiện quảng cáo trừ khi cấu hình thêm slot không scoped hoặc legacy SPONSOR_* còn đặt. Đây là hệ quả đúng của scoping, ghi rõ trong verified"

tests:
  existing: "sponsor-context/sponsor-rotation/sponsor-ad đang PASS ở base (chưa có test nào chạm sponsorSlot())"
  added: "test hồi quy sponsorSlot() trong sponsor-context.test.js (viết trước, đỏ trước khi sửa)"
  verify: "targeted sponsor tests + full suite + build; sau deploy kiểm tra lại live /free?product=mousewheel-vba bằng script fetch như lúc điều tra"

risk:
  wrong_behavior: "lọc quá tay khiến bề mặt chung trống quảng cáo dù chủ sở hữu muốn hiện"
  detection: "slot không scoped và legacy vẫn quay như cũ ở bề mặt chung; chủ sở hữu thêm slot không scoped vào SPONSORS_JSON nếu muốn quảng cáo ở trang chung"

verified:
  - cmd: "node --test sponsor-context/sponsor-rotation/sponsor-ad (trước khi sửa)"
    result: "19/19 PASS ở base — chưa test nào chạm sponsorSlot(), đúng lỗ hổng."
  - cmd: "thêm test hồi quy sponsorSlot() rồi chạy trước khi sửa"
    result: "ĐỎ: 'general surface must never render a scoped slot (day 0: Mouse scoped)' — tái hiện đúng lỗi live."
  - cmd: "fetch live trước khi sửa + node --test free-context/sponsor sau sửa; npm test + build"
    result: "Live trước sửa: product/guide MouseWheel đúng (link chuột), /free?product=mousewheel-vba hiện USB Philips (pick slot của Spark), blog index cũng hiện USB. Sau sửa: sponsor/free-context 26/26 PASS gồm test tích hợp /free đúng sản phẩm; full suite 141 file xanh; lint/audit/case/workflow/build PASS."
  - note: "Hệ quả đã ghi trong plan: bề mặt chung (home/blog index/bài thường) không còn quay slot scoped — với cấu hình hiện tại (mọi slot đều scoped) các bề mặt đó trống quảng cáo trừ legacy SPONSOR_* nếu còn đặt."
