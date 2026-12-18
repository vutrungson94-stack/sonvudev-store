task: "Sửa mail chào mừng miễn phí không tới và hiện bảng chi tiết gói tải trên /free cho cả sản phẩm trả phí lẫn miễn phí"

tier: "T2 — đổi bề mặt render `/free` (routing/i18n) và kênh gửi mail (Resend); chạy đủ targeted tests, toàn bộ suite một lần trên cây cuối, build, _Build trên cây đã commit, live smoke sau deploy"

scope:
  - file: src/notify.js
    region: "notifyFreeLead — thêm createHash('sha256') theo email+slug+lang vào phần key của deliver (`welcome-<hash>`), giữ order.id = `free-<slug>` để tên file outbox vẫn đọc được"
  - file: src/pages.js
    region: "import FREE_MAGNET; renderFreeHero — gắn renderReleasePreview cho sản phẩm miễn phí được chọn (?product=<slug>) và cho magnet mặc định Spark trên /free trần; CTA của khung trỏ #free-form"
  - file: test/notify-resend.test.js
    region: "thêm test fake Resend thực thi đúng luật Idempotency-Key 24h (409 khi trùng khoá khác payload, trả response cũ khi trùng khoá cùng payload)"
  - file: test/free-context.test.js
    region: "fixture Spark/MouseWheel có fileName/files/fileSize; test khung chi tiết trên /free?product=, /free trần và trang sản phẩm trả phí/miễn phí"
  - file: docs/CHANGE-PLAN-2026-12-18-FREE-MAIL-AND-PREVIEW.md (file này)

why: |
  Owner báo (18/12/2026): bấm nút "Gửi email để tải miễn phí" trên /free không nhận được mail nào
  (lỗi tái phát), và không thấy bảng chi tiết các file tải đã làm ở phiên trước.

  Mail — nguyên nhân gốc:
  - deliver() gửi header Idempotency-Key = `${order.id}-${key}`. notifyFreeLead truyền
    order.id = `free-${slug}`, key = "welcome" → mọi lead của cùng sản phẩm dùng chung
    khoá `free-<slug>-welcome` trong 24 giờ.
  - Resend docs (https://resend.com/docs/dashboard/emails/idempotency-keys): cùng khoá +
    payload khác (khác `to`) → 409 invalid_idempotent_request, không gửi; cùng khoá + payload
    giống → trả response cũ, không gửi thêm. Vì vậy lead đầu tiên gửi được, mọi người nhận
    sau (hoặc owner bấm thử lại) bị chặn/khử trùng → không có mail.
  - Test cũ chỉ chạy nhánh outbox (RESEND_API_KEY='') nên không bắt được lỗi nhánh Resend.
  - Đã kiểm tra Resend key còn sống (POST thiếu `to` → 422, không phải 401) và DNS
    sonvudev.com có SPF/DKIM; lỗi nằm ở khoá idempotency trong code.

  Khung chi tiết gói tải — nguyên nhân gốc:
  - renderReleasePreview() đã có trên renderProductPage (cả trả phí lẫn miễn phí) nhưng
    renderFreeHero() của /free?product=<slug> không gọi nó; live /free?product=pc-cleanup-free
    có 0 thẻ <details class="release-preview"> trong khi /product/pc-cleanup-free có 1.
  - /free là nơi CTA "Tải miễn phí"/form email thực sự dẫn tới, nên khách không thấy file list.

invariants_checked:
  - "không đổi giá, catalogue, quảng cáo, PayPal/thanh toán hay luồng đơn: chỉ sửa khoá idempotency mail miễn phí và renderer /free"
  - "purchase links: CTA trong khung trên /free trỏ #free-form (cùng form email sẵn có), không tạo /?buy mới; trang sản phẩm giữ nguyên buyHref"
  - "i18n: dùng PREVIEW_COPY và free.cta có sẵn trong locale; không thêm dictionary, không đặt data-i18n lên trang render server"
  - "không thêm script/CSS/request/R2: widget là HTML tĩnh từ catalogue (fileName/files/fileSize); PREVIEW_COPY/RP_ICON/renderReleasePreview/formatBytes được tái sử dụng"
  - "mail vẫn fire-and-forget, lỗi Resend không làm hỏng response tải xuống; cùng người nhận + cùng tool + cùng ngôn ngữ vẫn idempotent (không gửi trùng)"
  - "repo ↔ live: dữ liệu fileName/files/fileSize của sản phẩm miễn phí đã có trong data/products.json và /api/products live (không cần đổi catalogue)"

tests:
  baseline: "node --test test/free-welcome-mail.test.js test/notify-resend.test.js test/free-context.test.js test/free-funnel.test.js test/data-driven-free.test.js = 34/34 PASS trước khi sửa"
  negative_control: "sau khi thêm test mới, trên code cũ: 19 pass / 2 fail — test Resend idempotency fail vì lead thứ hai nhận sent:false (409); test /free?product= fail vì thiếu <details class=\"release-preview\">"
  added: "test/notify-resend.test.js: 2 người nhận khác nhau cùng tool đều sent:true, khoá khác nhau, bấm lại cùng người nhận giữ nguyên khoá (không gửi mail thứ ba); test/free-context.test.js: /free?product=mousewheel-vba có tên zip + danh sách file + href=\"#free-form\" trước form, /en/free nhãn Expand/collapse, /free trần có gói Spark, trang sản phẩm trả phí và miễn phí đều có khung"
  changed: "fixture test/free-context.test.js thêm fileName/files/fileSize để widget có dữ liệu thật; không sửa test cũ nào khác"

risk:
  wrong_behavior: "mail miễn phí lại bị Resend khử trùng/chặn hoặc /free rơi về hero không có bảng file"
  detection: "test negative-control + targeted 55/55; full npm test + build trước push; live smoke /free?product=pc-cleanup-free và /product/count-part-from-assembly sau deploy"

verified:
  - cmd: "targeted tests (8 files): notify-resend, free-context, free-welcome-mail, free-funnel, free-price, free-product-promo, price-flip, data-driven-free"
    result: "PASS 55/55"
  - cmd: "npm run lint / audit / case / workflow"
    result: "PASS — lint 338 files, audit 36 nhóm 0 vấn đề, case 533 tham chiếu/353 file, workflow 16 files"
  - cmd: "npm test (TEST_CONCURRENCY=2, cây cuối)"
    result: "PASS 1060/1060, 0 fail"
  - cmd: "npm run build"
    result: "PASS — 89 required files, 338 JS, audit/case/metrics/provenance PASS, 311 deploy files packaged"
  - cmd: "_Build/gbuild.ps1 -Project G:\\TRUNG SON\\backup\\SonVuDev-Upload -NonInteractive trên cây đã commit (tạm stash thay đổi resilience đang để dở)"
    result: "PASS — exit 0, npm run build + npm test, security Pass=True (0 critical/high), supply-chain/SAST/policy PASS; file resilience khôi phục nguyên hash sau stash"
  - cmd: "live smoke sau deploy + purge edge"
    result: "chờ CI/deploy: `/free?product=pc-cleanup-free` có `<details class=\"release-preview\">`, `/product/count-part-from-assembly` giữ widget, `/api/health` đúng commit"
