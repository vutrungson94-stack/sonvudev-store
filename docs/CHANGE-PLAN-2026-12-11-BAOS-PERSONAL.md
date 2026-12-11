# Change plan — 2026-12-11 — BAOS/BCTC là ứng dụng cá nhân: đặt GROWTH_REVIEWED để rụng khỏi kế hoạch growth

rev: 1 — initial plan.

task: "Đặt GROWTH_REVIEWED=expansion:baos trong workflow growth-operator để việc expansion:baos rụng khỏi kế hoạch tự điều chỉnh, và ghi quyết định 'BAOS/BCTC là ứng dụng cá nhân, không được mang đi bán' vào tài liệu kế hoạch gốc."

scope:
  - file: .github/workflows/growth-operator.yml
    region: "job env cạnh APP_URL (secrets.SHOP_URL) — thêm GROWTH_REVIEWED: expansion:baos kèm comment quyết định chủ shop 2026-12-11"
  - file: docs/AUTONOMOUS-GROWTH-PLAN.md
    region: "§5 đoạn 'Ứng viên ứng dụng hữu ích tiếp theo' — bỏ BAOS/BCTC khỏi danh sách ứng viên bán, ghi loại trừ vĩnh viễn (ứng dụng cá nhân)"
  - file: docs/growth-state.json
    region: "sinh lại bằng node scripts/growth-operator.mjs --offline với GROWTH_REVIEWED=expansion:baos (file sinh tự động, không sửa tay)"
  - file: docs/CHANGE-PLAN-2026-12-11-BAOS-PERSONAL.md
    region: "MỚI — chính file này"

why: |
  Chủ shop xác nhận BAOS/BCTC là ứng dụng cá nhân, không được mang đi bán
  (ngoài kênh SonVuDev, 2026-12-11). Hiện tại expansion:baos vẫn nằm trên kế
  hoạch growth-operator như một ứng viên chờ xác minh quyền — trái quyết định
  đó và có rủi ro phiên AI sau hiểu nhầm là sản phẩm được phép thương mại hoá.
  Cơ chế rụng đã có sẵn: scripts/growth-operator.mjs đọc GROWTH_REVIEWED từ
  env và bỏ qua ứng viên đã duyệt; chỉ thiếu việc đặt biến ở workflow.

invariants_checked:
  routing: "không đụng route/i18n/buy-flow/catalog — workflow env + docs only"
  metrics: "không thêm metric tự chứng; growth-state.json sinh lại bằng chính script, không sửa tay"
  approval: "quyết định bán/không bán do chủ shop đưa ra 2026-12-11; thay đổi này chỉ ghi lại quyết định, không tự đặt giá/phát hành gì"

tests:
  existing: "test/growth-operator.test.js — tín hiệu sạch (đã gồm expansion:baos trong expansionReviewed) cho kế hoạch trống; ứng viên chưa duyệt thì ở lại. Cơ chế đã có test bắn + rụng."
  added: "không thêm test mới — thứ tự làm việc trong phiên này: chạy script với GROWTH_REVIEWED trước khi đặt env vào workflow phải cho kết quả baos vắng mặt, và không đặt env phải cho baos trở lại (positive/negative control trên output thật)."
  changed: "none"

risk:
  wrong_behavior: "đặt sai id hoặc sai chỗ khiến expansion:baos không rụng (kế hoạch vẫn hứa bán BAOS) hoặc rụng nhầm ứng viên khác"
  detection: "chạy growth-operator --offline có/không env và đối chiếu danh sách task; npm run workflow parse lại YAML; full gate trước commit"

verified:
  - cmd: "baseline trước sửa: npm run lint; npm run audit; npm run case; npm run workflow; npm test"
    result: "PASS toàn bộ — lint 324 file, audit 36 nhóm/0 vấn đề, case 516 tham chiếu, workflow 16, test 1008/1008 (155 file)"
  - cmd: "node scripts/growth-operator.mjs --offline (không env) vs $env:GROWTH_REVIEWED='expansion:baos'"
    result: "PASS — không env: 11 tasks (P0=0 P1=2 P2=9) có expansion:baos; có env: 10 tasks (P0=0 P1=2 P2=8) dropped=1, baos vắng mặt. docs/growth-state.json sinh lại khớp: dropped[0].id=expansion:baos."
