# Change plan — 2026-11-29 — archive thật sự + nhất quán cấu hình

> rev: 1 — kế thừa các đánh giá L4/L5 ngày 28/11; không đụng product data/copy.

```yaml
task: "Lưu trữ đơn cũ vào GitHub Release rồi xoá khỏi Supabase, đồng thời căn các nguồn SLO/locale/tài liệu về giá trị thật của codebase"

scope:
  - file: src/store.js
    region: "sau updateOrder() (~line 644) — hàm deleteOrder(id) mới"
  - file: src/app.js
    region: "import từ ./store.js (~line 8) và route DELETE /api/admin/orders/:id cạnh route xoá sản phẩm (~line 1836)"
  - file: test/order-archive.test.js
    region: "file mới — admin auth, xoá đúng 1 đơn, idempotent, không đụng đơn khác, cấu trúc workflow"
  - file: .github/workflows/archive-orders.yml
    region: "fetch (phân trang), filter (deliveredAt), release, bước xoá sau release"
  - file: services/sonvudev-store.json
    region: "slo.availability 99.9 -> 99.5, latencyP95Seconds 0.5 -> 0.4"
  - file: SLA.md
    region: "bảng mục tiêu (availability, p95, MTTR)"
  - file: AGENTS.md
    region: "§5 audit 32 nhóm -> 35 nhóm (số thực tế của gate)"
  - file: PROCESS.md
    region: "số dependency 6 -> 7, số nhóm audit 33 -> 35"
  - file: cloudflare/origin-balancer/worker.js
    region: "LOCALES 'zh' -> 'zh-CN' (~line 21)"
  - file: .env.example
    region: "xoá khối GA4_MEASUREMENT_ID"
  - file: docs/OWNER-CHECKLIST.md
    region: "xoá hướng dẫn thiết lập GA4"
  - file: docs/SLO.md
    region: "xoá tham chiếu public/ga.js, public/cf-beacon.js"
  - file: docs/QUALITY-L4-L5-BACKLOG.md
    region: "sửa mục analytics đã [x] nhưng mô tả file không còn tồn tại"
  - file: docs/CMMI-L5-ROADMAP.md
    region: "xoá ví dụ public/cf-beacon.js"
  - file: metrics-service-catalog.json
    region: "artifact sinh ra từ services/sonvudev-store.json — chỉ regenerate nếu gate yêu cầu"

why: |
  archive-orders.yml hiện fetch một trang tối đa 200 đơn, lọc theo status "delivered"
  (không phải status hợp lệ — đơn giao chỉ set deliveredAt rồi về "pending"), đăng file
  lên GitHub Release nhưng KHÔNG xoá bản ghi Supabase. Mục đích "giảm dung lượng Supabase
  (free 500MB)" trong chính file đó vì thế không bao giờ đạt. Ngoài ra có 4 nguồn số liệu
  trái nhau: SLA.md 99.9%/500ms/MTTR 60p, services/sonvudev-store.json 99.9%/0.5s,
  docs/SLO.md + scripts/lib/slo.mjs 99.5%/400ms/4h; PROCESS.md/AGENTS.md ghi sai số
  dependency và nhóm audit; Worker dùng 'zh' trong khi app dùng 'zh-CN'; và 5 tài liệu
  vẫn hướng dẫn dùng GA4/cf-beacon dù code đã bỏ hẳn.

invariants_checked:
  - "admin: mọi mutation vẫn đi qua middleware admin (viewer bị 403)"
  - "payment/order: không sửa luồng checkout, chỉ thêm route xoá có auth"
  - "metrics: không đưa số điền tay vào artifacts; metrics-service-catalog được sinh từ services/"
  - "i18n: đổi 'zh' -> 'zh-CN' để khớp src/i18n-registry.mjs; URL prefix không đổi"
  - "analytics: không đưa script bên thứ ba trở lại (§7.5 no-regress)"
  - "repo-live: n/a (không sửa data/products.json hay nội dung sản phẩm)"
  - "no self-certifying metric: không đổi ngưỡng gate, không hạ test"

tests:
  existing: "baseline 2026-11-29 — lint/audit/case/workflow PASS, npm test 732/732"
  added:
    - "test/order-archive.test.js — 401 khi thiếu token; 200 + getOrder()==null; 404 lần 2; đơn khác nguyên vẹn; workflow có bước xoá SAU release và lọc theo deliveredAt"
  changed: "none"

risk:
  wrong_behavior: "xoá nhầm đơn đang hoạt động hoặc mất lịch sử đơn"
  detection: |
    chỉ xoá sau khi Release upload thành công; filter >30 ngày + deliveredAt/refunded/cancelled;
    mọi lỗi HTTP != 200/404 làm job fail; test phủ auth + idempotency + negative case;
    console.warn ghi tên admin và id đơn bị xoá. Không chạy workflow trên production trong change này.

verified:
  - cmd: "npm run lint / audit / case / workflow / npm test (baseline)"
    result: "PASS — 246 file JS, 35 nhóm audit, 439 refs, 9 workflow, 732 tests"
  - cmd: "npm run lint (sau đổi)"
    result: "PASS — 247 file JS"
  - cmd: "npm run audit"
    result: "PASS — 35 nhóm, 0 vấn đề (sửa bằng cách thêm api.err.orderDelete vào DICT + en.json + 5 locale, không hạ gate)"
  - cmd: "npm run case / npm run workflow / npm run metrics / npm run coverage"
    result: "PASS — 441 refs, 9 workflow, không metric lùi, coverage 85.24/73.33/80.97"
  - cmd: "npm test"
    result: "PASS — 735 tests, 109 file, 0 fail"
  - cmd: "npm run build"
    result: "PASS — 83 required files, provenance f79e55f2, 221 files đóng gói"
  - cmd: "_Tests/gtest.ps1 -Project . -NonInteractive"
    result: "PASS (735/735) ở lần chạy thứ 2; lần đầu worker chết im lặng làm review.test.js đỏ, chạy riêng file này xanh 10/10 nên xác nhận là flake máy, không phải mã (đúng cảnh báo trong script)."
  - cmd: "_Build/gbuild.ps1 -Project . -NonInteractive"
    result: "PASS — security 0 critical/0 high/0 vuln, SAST 0 finding, policy PASS"
  - cmd: "_Sync/gsync.ps1 -Project . -DryRun -Yes"
    result: "PASS — local ahead 0, remote behind 0, không xung đột"
  - cmd: "npm run seo:check -- https://sonvudev.com"
    result: "n/a — change không đụng routing/price/legal/i18n của trang công khai (§6 WORKFLOW); worker.js chỉ đổi locale của trang bảo trì edge, cần smoke sau deploy nếu có maintenance mode"
  - cmd: "workflow_dispatch archive-orders"
    result: "KHÔNG chạy production — cần ORDERS_URL + ADMIN_API_TOKEN và xác nhận của chủ sở hữu; endpoint xoá đã được test ở local"
```
