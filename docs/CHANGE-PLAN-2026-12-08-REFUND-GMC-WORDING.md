# Change plan — 2026-12-08 — Diễn đạt lại chính sách refund cho khớp GMC

task: "Thêm vào dòng mở đầu mục 1 của /refund các cụm từ mà Google đối chiếu — 'trả lại hàng', 'trong vòng 30 ngày', 'khiếm khuyết' và 'không khiếm khuyết' — nhưng vẫn giới hạn đúng các trường hợp đã nêu, không hứa hoàn tiền cho đổi ý/mua nhầm."

base: 628a8ec2

scope:
  - file: public/refund.html
    region: "fallback tiếng Việt của legal.refund.p3 (dòng 36)"
  - file: public/i18n.js
    region: "legal.refund.p3 trong khối vi và en (dùng nháy đơn như quy ước file)"
  - file: public/locales/{vi,en,de,es,fr,ja,zh-CN}.json
    region: "legal.refund.p3 — cùng một ý, 7 ngôn ngữ"
  - file: test/refund-gmc.test.js
    region: "MỚI — gate: p3 phải có đủ cụm từ GMC trong bản vi, có đủ ở en, và 7 locale đều có khoá; không được xoá các ngoại lệ mua nhầm/đổi ý"

why: "Chính sách GMC đã lưu 30 ngày + nhận cả sản phẩm khiếm khuyết và không khiếm khuyết, nhưng /refund live chỉ dùng 'hoàn tiền' (13 lần) và 0 lần 'trả lại hàng'/'khiếm khuyết'. Google đối chiếu nội dung trang với cấu hình tài khoản nên chưa xác minh. Con số 30 đã đúng (khớp merchantReturnDays=30 trong schema) — chỉ sai từ ngữ."

invariants_checked:
  no_fabrication: "không thêm cam kết mới: vẫn chỉ hoàn trong các trường hợp mục 1, vẫn loại trừ đổi ý/mua nhầm ở mục 4 — test merchant-policy.test.js giữ nguyên"
  i18n: "mọi locale có cùng khoá; i18n.js vi/en khớp với HTML fallback và locale JSON"
  gmc: "không đổi số 30 ngày; không đổi phí/rules đã lưu trên GMC"

tests:
  red_first: "test/refund-gmc.test.js chạy trước khi sửa phải đỏ vì p3 thiếu 'trả lại hàng'"
  verify: "node --test test/refund-gmc.test.js test/merchant-policy.test.js test/legal-i18n.test.js + lint/audit + build; sau deploy kiểm tra /refund live và GMC gửi xác minh lại"

risk:
  wrong_behavior: "thêm câu bị hiểu là nhận trả hàng mọi trường hợp"
  detection: "cụm 'theo đúng các điều kiện cụ thể dưới đây' + mục 4 giữ nguyên; gate soi cả hai"

verified:
  - cmd: "node --test test/refund-gmc.test.js (trước sửa)"
    result: "RED — 2/3 fail: p3 thiếu 'trả lại hàng'; assertion độ dài tiếng Nhật quá chặt đã sửa trước khi implement"
  - cmd: "node --test test/refund-gmc.test.js test/merchant-policy.test.js test/legal-i18n.test.js"
    result: "PASS — 24 tests"
  - cmd: "npm run lint && npm run audit && npm run case && npm run workflow && npm test && npm run build"
    result: "PASS — lint 312 files; audit 36 groups 0 issues; case 495 refs; workflow 13; 960 tests/146 files; build 263 deploy files"
  - live_2026_12_08: "Chủ sở hữu đặt lại GMC về 30 ngày; chính sách 'Chuẩn cho Việt Nam' hiện trạng thái **Đã xác minh** (30 ngày, miễn phí, 22 sản phẩm). Fly/apex cùng commit 67f07cdf, /refund live có đủ cụm 'trả lại hàng', 'không khiếm khuyết', '30 ngày'. Run checks 48009475227 ban đầu fail deploy-fly do Fly Machines API HTTP/2 INTERNAL_ERROR tạm thời — `gh run rerun 48009475227 --failed` xanh; deploy-fly retry thành công, sync-catalog + deployed-site + release-tag chạy tiếp."
  - note: "Catalog: n/a (no catalog change)."
