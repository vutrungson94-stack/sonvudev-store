# Change plan — 2026-12-11 — Tách PC Cleanup Pro theo nền tảng (đã đóng gói local, chờ duyệt phát hành)

> Cập nhật 2026-12-15: quyết định rev 2 (giữ một slug all-platforms) vẫn còn hiệu
> lực. File Pro hiện hành là `products/pc-cleanup/1.1.0/1797332700812-…`
> (131.034.598 byte, ~125 MB) sau khi đóng gói lại bản đã sửa lỗi `Run selected`;
> các zip riêng win/osx/linux trong `verified` làartifact thử nghiệm 11/12, không
> phải file đang bán. Xem `CHANGE-PLAN-2026-12-15-PC-CLEANUP-RELEASE.md`.

rev: 1 — initial plan. Trạng thái: **artifact đã đóng gói + đo xong; phát hành lên store chờ chủ shop duyệt cấu trúc catalog** (`approvalRequired` theo `docs/AUTONOMOUS-GROWTH-PLAN.md` §4.3).

rev: 2 — chủ shop quyết định 2026-12-11: **không chia slug** `pc-cleanup-win/osx/linux`. Giữ một sản phẩm `pc-cleanup` (một `fileKey` all-platforms như hiện tại), chỉ bổ sung nội dung “hỗ trợ Windows/macOS/Linux + cách chạy trên từng nền tảng” lên mọi trang liên quan: `data/products.json` (VI+EN description/requirements), overlay `product.copy.pc-cleanup.*` ở 5 locale asset (de/es/fr/ja/zh-CN; EN dùng cột EN của products.json, vi là source), và blog trụ `src/blog-posts/lam-sach-pc.json`. Hệ quả ghi nhận: tín hiệu `oversize-file:pc-cleanup` (fileSize > 100 MB) vẫn còn vì file giao vẫn là zip all-platforms — đây là đánh đổi chủ shop chấp nhận để giữ một trang sản phẩm duy nhất; không hạ ngưỡng script, không tự rụng việc.

task: "Thay file Pro all-platforms (134.698.270 byte, chứa runtime cả 3 nền tảng) bằng các file zip riêng theo nền tảng win-x64/osx-x64/linux-x64, mỗi khách chỉ tải đúng bản của mình, và ghi SHA-256 từng bản."

scope:
  - file: PC-Cleanup/publish-editions/zips/PC-Cleanup-Pro-1.1.0-{win-x64,osx-x64,linux-x64}.zip
    region: "MỚI — đóng từ publish-editions/pro-<rid> sẵn có (build 09/12/2026, khớp zip all-platforms đang bán), loại mọi file .pdb"
  - file: data/products.json
    region: "CHỜ DUYỆT — đề xuất: thêm slug pc-cleanup-win / pc-cleanup-osx / pc-cleanup-linux cùng itemGroupId=pc-cleanup (đúng mẫu pc-cleanup + pc-cleanup-free hiện tại), giữ nguyên giá 99.000đ/4 USD; slug pc-cleanup cũ chuyển hướng hoặc giữ cho win-x64 — chủ shop chọn khi duyệt"
  - file: docs/AUTONOMOUS-GROWTH-PLAN.md
    region: "§5 việc oversize-file:pc-cleanup — ghi artifact đã sẵn sàng + số đo, việc rụng sau khi phát hành xong (fileSize mới < 100 MB)"

why: |
  Việc P1 oversize-file:pc-cleanup trong growth-state: file Pro 128,5 MB chứa
  runtime Windows+macOS+Linux; khách Windows (thị trường chính) tải thừa ~85 MB.
  Bản build theo từng nền tảng đã có sẵn trong PC-Cleanup/publish-editions;
  thiếu duy nhất bước đóng zip sạch (.pdb) và phát hành.

invariants_checked:
  routing: "không đụng route/i18n/buy-flow ở phần đã làm (chỉ đóng zip local + docs)"
  catalog_parity: "chưa phát hành nên chưa áp; khi phát hành bắt buộc npm run ops:catalog:apply + đối chiếu /api/products và merchant feed (WORKFLOW.md §7.6)"
  money: "không tự đặt giá/phát hành — dừng ở chủ shop duyệt cấu trúc slug + giá"

tests:
  existing: "test/growth-operator.test.js — luật oversize bắn khi fileSize > 100MB và rụng khi file nhỏ hơn; sẽ tự rụng sau phát hành nhờ fileSize mới."
  added: "không thêm test code — bằng chứng đợt này là số đo zip thật bên dưới."
  changed: "none"

risk:
  wrong_behavior: "khách mua bản sai nền tảng không chạy được; khách cũ mất quyền tải lại file all-platforms đã mua"
  detection: "khi phát hành: giữ fileKey/object R2 cũ nguyên trạng (chỉ thêm mới, không xoá object cũ) để đơn cũ tải lại được; trang sản phẩm ghi rõ nền tảng từng slug; smoke tải thử từng zip + chạy thử win-x64 trên máy sạch"

verified:
  - cmd: "đóng zip từ PC-Cleanup/publish-editions/pro-<rid> loại *.pdb (System.IO.Compression), mở lại kiểm tra entries"
    result: "win-x64: 45.303.434 byte, 4 entries (PC-Cleanup.exe + 3 native dll), SHA-256 DA8B8B87C99FB2F1497EF2F558E83F2C5FC3278A30FB8F1E382077294FB59228; osx-x64: 46.250.845 byte, 4 entries, SHA-256 22801EE3D67E9603097FA8787D73FB2F455271704F2AFD1607B71D782DF4AF5F; linux-x64: 43.143.017 byte, 3 entries, SHA-256 4AC8D16B11A977401DD8BABC5800F954C55E47EDABF3FCCB9D66DFA81AA0A3E1. So với file đang bán 134.698.270 byte: khách Windows tải ít hơn ~66%."
  - cmd: "phát hành (product:publish + ops:catalog:apply + smoke tải)"
    result: "KHÔNG LÀM theo rev 1 — đã bị rev 2 thay thế bằng quyết định giữ một slug."
  - cmd: "rev 2: npm run ops:catalog:apply + đối chiếu live /api/products và trang sản phẩm VI/EN"
    result: "PASS — PATCH 10/10 sản phẩm lên Supabase; live API pc-cleanup description/descriptionEn chứa hướng dẫn chmod +x; trang /product/pc-cleanup và /en/product/pc-cleanup đã hiển thị. Trang DE và blog chờ đợt deploy của commit này (locale asset + blog-posts đi theo artifact), kiểm tra lại sau deploy."
  - cmd: "rev 2 gates: npm run lint; npm run audit; npm run case; npm run workflow; npm test"
    result: "PASS toàn bộ trên cây đã sửa — lint 324, audit 36/0, case 516, workflow 16, test 1008/1008 (155 file). JSON của 6 file đã sửa parse sạch."
