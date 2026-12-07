# Change plan — 2026-12-07 — Sửa HEALTHCHECK container báo unhealthy giả tạo

rev: 1

task: "Container GCP báo unhealthy liên tục dù /api/health trả ok=true và env đầy đủ. Nguyên nhân gốc: Dockerfile HEALTHCHECK chạy scripts/health-check.mjs không tham số → script fetch APP_URL (apex public) không kèm admin token → payload public thiếu 5 trường owner-only (paypalEnvironment, paypalWebhook, paypalWebhookId, admin, appUrl) → report() tính 5 lỗi giả → exit 1 mãi mãi (FailingStreak 256 trên VM)."

base: a5fd63b7

scope:
  - file: scripts/health-check.mjs
    region: "thêm healthRequestHeaders(token) gửi x-admin-token từ env.adminToken; main() dùng header này khi fetch"
  - file: Dockerfile
    region: "HEALTHCHECK truyền http://127.0.0.1:${PORT:-3000} để probe chính container, không hairpin qua apex/Cloudflare"
  - file: test/health-check.test.js + test/provenance.test.js
    region: "regression: header token được gửi/trim/bỏ qua khi rỗng; HEALTHCHECK trong Dockerfile phải chứa 127.0.0.1"

why: |
  Kiểm tra trực tiếp VM ngày 2026-12-07: /opt/sonvudev/.env và env trong
  container có đủ 10 khóa PAYPAL_* cùng ADMIN_API_TOKEN/APP_URL (đã kiểm tra
  độ dài giá trị, không in giá trị); GET /api/health nội bộ container trả
  ok=true, paypal=true, commit a5fd63b7. Nhưng docker inspect cho thấy
  State.Health.Status=unhealthy, FailingStreak=256, output là 5 dòng XX của
  health-check.mjs — đúng 5 trường chỉ có trong owner view của /api/health
  (src/app.js adminOrHealth). Env máy chủ không hỏng; probe hỏng.

invariants_checked:
  docker_health: "probe chạy trong container phải tự kiểm tra chính nó (loopback + token của chính nó), không phụ thuộc balancer/apex"
  no_secret_leak: "token chỉ đi trong header tới chính server của nó; report vẫn không in giá trị (test cũ giữ nguyên)"
  public_health: "payload public của /api/health không đổi — status.test.js vẫn cấm lộ paypalWebhookId cho anonymous"

tests:
  red_first: "healthRequestHeaders chưa tồn tại (import lỗi) và HEALTHCHECK chưa chứa 127.0.0.1 — viết test trước khi sửa"
  verify: "node --test test/health-check.test.js test/provenance.test.js test/status.test.js; npm run lint/audit; sau deploy kiểm tra docker ps trên VM chuyển healthy. catalog: n/a (no catalog change)."

risk:
  wrong_behavior: "header token sai tên khiến owner view không mở được — probe vẫn fail như cũ (không tệ hơn)"
  detection: "test header + đối chiếu src/app.js adminEntryFor đọc x-admin-token; verify live trên VM sau deploy"

verified:
  - cmd: "node --test test/health-check.test.js test/provenance.test.js test/status.test.js"
    result: "PASS — 14 tests (sau khi sửa kỳ vọng undefined dùng token env mặc định)"
  - cmd: "npm run lint && npm run audit"
    result: "PASS — lint 310 files; audit 36 groups 0 issues"
  - note: "kiểm chứng live: sau deploy-gcp (commit bf532b54), docker ps trên VM hiện 'Up (healthy)', FailingStreak=0 (trước: unhealthy FailingStreak 256 dù /api/health ok=true, paypal=true, commit a5fd63b7; env file + container đều đủ 10 khóa PAYPAL_*, giá trị không rỗng)."
