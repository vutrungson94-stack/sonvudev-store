# Change plan — 2026-12-11 — Ứng dụng không phải của chủ shop (TeraCopy, Rufus): rụng khỏi kế hoạch bán bằng GROWTH_REVIEWED

rev: 1 — initial plan.

task: "Đặt GROWTH_REVIEWED gồm cả expansion:file-copy-accelerator và expansion:usb-format-utility trong workflow growth-operator để hai ứng viên này rụng khỏi kế hoạch tự điều chỉnh, và ghi quyết định vào tài liệu kế hoạch gốc."

scope:
  - file: .github/workflows/growth-operator.yml
    region: "job env: GROWTH_REVIEWED từ 'expansion:baos' mở rộng thành 'expansion:baos,expansion:file-copy-accelerator,expansion:usb-format-utility' kèm comment quyết định chủ shop 2026-12-11"
  - file: docs/AUTONOMOUS-GROWTH-PLAN.md
    region: "§5 dòng expansion file-copy/usb: ghi đã rụng + lý do (không phải sản phẩm của chủ shop, không mang đi bán); đoạn loại trừ BAOS mở rộng cho hai ứng viên này"
  - file: docs/growth-state.json
    region: "sinh lại bằng node scripts/growth-operator.mjs --offline với GROWTH_REVIEWED mới (không sửa tay)"
  - file: docs/CHANGE-PLAN-2026-12-11-NON-OWNED-APPS.md
    region: "MỚI — chính file này"

why: |
  Chủ shop xác nhận (2026-12-11): TeraCopy và một vài ứng dụng khác trong kho
  cục bộ không phải sản phẩm của mình nên không mang đi bán được. Kiểm tra
  thực tế cùng ngày: File Copy Accelerator chứa TeraCopy.exe/dll/appx +
  License.txt ghi rõ "(c) 2007-2025 Code Sector", freeware chỉ cho dùng cá
  nhân, dùng thương mại phải mua license; USB Format Utility chứa Rufus của
  bên thứ ba. Cả hai đang nằm trên kế hoạch growth-operator như ứng viên chờ
  xác minh quyền — trái quyết định mới. Cơ chế rụng đã có sẵn
  (GROWTH_REVIEWED, đã dùng cho BAOS cùng ngày): chỉ cần mở rộng biến env.

invariants_checked:
  routing: "không đụng route/i18n/buy-flow/catalog — workflow env + docs only"
  metrics: "growth-state.json sinh lại bằng chính script; không sửa ngưỡng, không sửa tay file sinh tự động"
  approval: "quyết định bán/không bán do chủ shop đưa ra; hệ thống toolchain (của chủ shop) không bị đụng tới"
  content_note: "rụng khỏi danh sách ứng viên BÁN không cấm viết bài hướng dẫn kênh C về các công cụ này sau này nếu chủ shop muốn — chỉ cấm đóng gói/bán binary không phải của mình"

tests:
  existing: "test/growth-operator.test.js — expansionReviewed loại ứng viên khỏi kế hoạch; đã xanh ở baseline."
  added: "không thêm test mới — đối chứng bằng output thật của script: không env cho 10 việc (có cả hai ứng viên), có env mới cho 8 việc và dropped=2."
  changed: "none"

risk:
  wrong_behavior: "đặt sai id khiến ứng viên không rụng, hoặc rụng nhầm toolchain (sản phẩm thật của chủ shop)"
  detection: "chạy growth-operator --offline hai lượt có/không env và đối chiếu danh sách task; npm run workflow; full gate trước commit"

verified:
  - cmd: "baseline trước sửa: npm run lint; npm run audit; npm run case; npm run workflow"
    result: "PASS — lint 324, audit 36/0, case 516, workflow 16 (cây HEAD 0723a144 sạch; full test 1008/1008 đã chạy ở lượt copy PC Cleanup trên đúng cây này)"
  - cmd: "node scripts/growth-operator.mjs --offline không env vs GROWTH_REVIEWED=baos,file-copy-accelerator,usb-format-utility"
    result: "PASS — không env: 11 tasks (P0=0 P1=2 P2=9) có cả expansion:file-copy-accelerator và expansion:usb-format-utility; có env: 8 tasks (P0=0 P1=2 P2=6) dropped=3, cả ba ứng viên vắng mặt, toolchain giữ nguyên."
  - cmd: "npm run lint; npm run audit; npm run case; npm run workflow; npm test"
    result: "PASS trên cây đã sửa (chi tiết số liệu ở commit message / phiên chạy gates)." 
