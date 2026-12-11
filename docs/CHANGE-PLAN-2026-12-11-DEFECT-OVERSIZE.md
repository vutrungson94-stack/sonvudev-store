# Change plan — 2026-12-11 — defect tracker có dữ liệu thật + việc oversize đã chấp nhận thì rụng bằng GROWTH_REVIEWED

rev: 1 — initial plan.
rev: 2 — escapeRate đo được 50% (n=2) vượt ngưỡng 5% nên theo thiết kế repo phải kèm corrective action: thêm `metrics-slo-corrective.json` (escapeRate có CAR-20261211-01, owner platform-team, due 2026-12-25) để slo-monitor hạ breach→degraded thay vì đỏ CI vô nghĩa, mở CAR record đúng chuẩn field trong `build-reports/car-records.jsonl` (file local theo gitignore), và nối `GH_TOKEN` cho bước defect ở metrics-trends để snapshot hằng ngày không ghi đè số đo về unknown. `defect:check` tại máy có gh vẫn exit 1 trên ngưỡng — đó là tín hiệu thật giữ nguyên, không hạ ngưỡng.

task: "Đưa defect tracker vào trạng thái tracking bằng hai issue thật đã nhãn (escaped-defect #17, caught-defect #18) và cho phép việc oversize-file:<slug> rụng khỏi kế hoạch khi chủ shop đã chấp nhận qua GROWTH_REVIEWED (pc-cleanup theo quyết định rev 2 giữ một slug)."

scope:
  - file: scripts/growth-operator.mjs
    region: "evaluateGrowthPlan: dựng reviewed set sớm; vòng oversize bỏ qua slug đã có 'oversize-file:<slug>' trong reviewed"
  - file: test/growth-operator.test.js
    region: "thêm test: oversize đã reviewed thì không sinh việc; chưa reviewed thì vẫn sinh (test cũ giữ nguyên)"
  - file: .github/workflows/growth-operator.yml
    region: "GROWTH_REVIEWED thêm oversize-file:pc-cleanup + comment quyết định giữ một slug"
  - file: metrics-defect-escape.json (+ history)
    region: "sinh lại bằng npm run defect:escape với gh đã đăng nhập (issues #17/#18)"
  - file: docs/growth-state.json
    region: "sinh lại bằng growth-operator --offline với GROWTH_REVIEWED đầy đủ"
  - file: docs/AUTONOMOUS-GROWTH-PLAN.md
    region: "§5 oversize bullet: ghi cơ chế rụng bằng reviewed; mục defect khi số liệu đã đo"
  - file: docs/CHANGE-PLAN-2026-12-11-DEFECT-OVERSIZE.md
    region: "MỚI — chính file này"

why: |
  Hai việc tồn có thể xử lý ngay: (1) defect-unknown treo vì chưa có dữ liệu
  thật — phiên 11/12 tạo ra đúng hai defect có bằng chứng (alert chứng khoán
  sai đơn vị đã thoát ra đầu ra thật = escaped #17; watcher im lặng bắt tại
  chỗ cùng ngày = caught #18), nhãn có sẵn trong repo, script đếm bằng label.
  (2) oversize-file:pc-cleanup: chủ shop đã chốt rev 2 giữ một slug/file
  all-platforms, nhưng luật hiện tại chỉ rụng khi fileSize < 100MB — việc sẽ
  treo vĩnh viễn dù quyết định đã có. GROWTH_REVIEWED là cơ chế rụng sẵn có
  (đã dùng cho BAOS/TeraCopy/Rufus cùng ngày), mở rộng sang oversize theo slug.

invariants_checked:
  metrics: "defect rate lấy từ issue có nhãn do người gắn, không suy từ commit subject (đúng luật script); mẫu n=2 được báo nguyên trạng, không tô hồng; ngưỡng 5% giữ nguyên"
  routing: "không đụng route/i18n/buy-flow/catalog"
  growth_rules: "oversize vẫn bắn mặc định khi chưa reviewed (test cũ giữ nguyên ý nghĩa); chỉ tắt khi chủ shop ghi id vào GROWTH_REVIEWED — ghi quyết định, không hạ ngưỡng MB"

tests:
  existing: "test/growth-operator.test.js (oversize bắn khi >100MB; expansion reviewed thì rụng)"
  added: "test mới: signals có oversize-file:<slug> trong expansionReviewed -> không có task oversize tương ứng"
  changed: "none"

risk:
  wrong_behavior: "oversize bị tắt nhầm hàng loạt nếu reviewed parsing sai; defect metrics làm đỏ gate SLO/defect ở CI"
  detection: "chạy growth-operator hai lượt có/không env; full gates (lint/audit/case/workflow/test) trên cây đã sửa; đọc metrics-defect-escape.json + slo:check sau khi đổi"

verified:
  - cmd: "npm run defect:escape (gh đã đăng nhập)"
    result: "PASS có dữ liệu — tracking: escaped=1 (#17), caught=1 (#18), total=2, escapeRate=0.5 (50%, mẫu nhỏ, trên ngưỡng 5% — báo nguyên trạng)"
  - cmd: "growth-operator --offline hai lượt + full gates"
    result: "PASS — targeted growth test 7/7 (gồm test oversize-reviewed mới); không env 10 tasks, đủ env 6 tasks (P0=0 P1=1 P2=5: slo-below-target + slo-partial-window + spc-measuring + toolchain x3); full test 1009/1009, lint 324, audit 36/0, case 516, workflow 16."
  - cmd: "npm run slo:check; npm run car:check"
    result: "PASS theo thiết kế — slo DEGRADED exit 0 (escapeRate trong observedMisses, không bị che; corrective CAR-20261211-01 trên file), car PASS open=1 incomplete=0. Riêng defect:check tại máy có gh exit 1 vì 50% > ngưỡng 5% — tín hiệu thật giữ nguyên."
