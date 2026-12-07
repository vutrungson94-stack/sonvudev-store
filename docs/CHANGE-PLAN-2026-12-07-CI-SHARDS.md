# Change plan — 2026-12-07 — cân bằng lại shard CI (4 → 8)

rev: 1

task: "Rút ngắn thời gian chờ của workflow checks: tăng ma trận shard của test-plain và test-coverage từ 4 lên 8 để shard nặng nhất (chứa các file boot server) không còn gấp ~8 lần các shard còn lại. Không đổi tổng lượng test, ngưỡng coverage hay thứ tự job."

base: 43dd8a08

scope:
  - file: .github/workflows/checks.yml
    region: "test-coverage matrix shard [0..7] + name /8 + --shard=i/8; test-plain matrix shard [0..7] + name /8 + npm test --shard=i/8; comments 'four' -> cập nhật số liệu cân bằng mới. coverage-merge không đổi logic (đã generic theo pattern v8-coverage-*)"
  - file: test/checks-workflow.test.js
    region: "assertion ma trận shard [0,1,2,3] -> [0..7]; comment 'four V8 legs' -> eight. Ý định của test (Node 24 phải được kiểm chứng qua ma trận shard, ngưỡng 70/60/70 giữ nguyên) không đổi"

why: |
  Run 47735722859 (ảnh người dùng chụp): test-plain (0/4) 26s, (1/4) 16s,
  (2/4) 14s, (3/4) 2m12s. coverage-merge hiển thị 12m36s trên graph nhưng
  API ghi job thực thi 02:31:01->02:31:18 (17 giây): đồng hồ đó đếm cả thời
  gian chờ `needs` (các shard coverage) chạy xong, không phải merge treo.
  Nút thắt thật là mất cân bằng shard: thuật toán LPT trong run-tests.mjs
  cân theo KÍCH THƯỚC file, mà các file boot Express server (ai-discovery,
  storefront-i18n, seo...) chậm theo thời gian chạy chứ không theo byte —
  dồn về một shard. Tăng lên 8 shard giảm critical path của cặp job test
  xuống còn shard nặng nhất trong 8, chi phí là thêm 8 lượt npm ci song song
  và 8 artifact coverage nhỏ (merge đã lặp generic theo pattern).

invariants_checked:
  coverage: "ngưỡng 70/60/70 trên tổng đã merge giữ nguyên; union 8 shard vẫn là toàn bộ suite (run-tests.mjs --shard=i/n đã hỗ trợ n bất kỳ)"
  checkout: "không đổi code sản phẩm/test nào ngoài assertion số shard trong checks-workflow.test.js"
  no_weak_gate: "không hạ ngưỡng, không continue-on-error; số shard tăng làm bằng chứng mạnh hơn, không yếu hơn"

tests:
  existing: "baseline qua GitHub API: hai run 47735722859/47737529046 đều có coverage-merge success 11-17s; shard 3 (test-plain lẫn test-coverage) ~2m10s-2m26s so với 14-26s của các shard nhẹ"
  changed: "test/checks-workflow.test.js assertion [0,1,2,3] -> [0..7] (định nghĩa ma trận đổi có chủ đích; ý định guard giữ nguyên)"
  verify: "npm run workflow (13 workflow parse), node --test test/checks-workflow.test.js, smoke node scripts/run-tests.mjs --shard=0/8, và quan sát run thật sau push: thời lượng shard dài nhất + coverage-merge"

risk:
  wrong_behavior: "một shard trong 8 không được chạy (union thiếu file) hoặc merge sót artifact"
  detection: "run-tests.mjs tính bucket theo cùng thuật toán cho mọi n (đã kiểm chứng ở n=4 bằng union 4 shard = 936 test hôm 2026-12-06); merge lặp theo glob v8-coverage-* không phụ thuộc số lượng; sau push đối chiếu thời lượng từng shard trên GitHub API"

verified:
  - cmd: "npm run workflow; node --test test/checks-workflow.test.js"
    result: "PASS — 13 workflow parse sạch; checks-workflow 7/7 (assertion ma trận mới [0..7])"
  - cmd: "node scripts/run-tests.mjs --shard=i/8 cho i=0..7 (local, tuần tự)"
    result: "Cả 8 shard exit 0; tổng pass 937 = toàn suite hiện tại (936 + 1 test shipping/ảnh của đợt GMC). Union đầy đủ, không shard nào trống hay trùng."
  - cmd: "đối chiếu GitHub API run 47735722859 + 47737529046"
    result: "coverage-merge thực thi 17s/11s (không treo — đồng hồ trên graph tính cả thời gian chờ needs). Shard 3/4 cũ: test step 2m10s-2m26s so với 5-15s của các shard nhẹ; sau đợt này critical path của cặp job test là shard nặng nhất trong 8. Số liệu run thật sau push sẽ xác nhận thêm."
