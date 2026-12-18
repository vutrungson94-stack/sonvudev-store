task: "Chịu lỗi tạm thời của Supabase: thử lại request đọc + giữ snapshot catalogue khi 526"

tier: "T2 — đổi lớp dữ liệu (catalogue/orders), ảnh hưởng mọi trang render và API đọc; chạy targeted + full suite một lần trên cây cuối, build/_Build, live smoke sau deploy"

scope:
  - file: src/supabase-http.js
    region: "phân loại lỗi tạm thời (502/503/504/526, lỗi mạng) và withTransientRetry; GET/HEAD mặc định 3 lần thử, ghi mặc định 1 lần, caller có thể opt-in retries; timeout không thử lại; supabaseCount thử lại theo cùng đường"
  - file: src/store.js
    region: "activeCatalogue() cache danh sách sản phẩm active 60s, lỗi làm mới thì trả snapshot cũ kèm log; listProducts nhánh active dùng cache; getProductBySlug tìm trong cache trước; create/update/deleteProduct gọi invalidateCatalogue(); createOrder truyền retries:3 (an toàn nhờ idempotency_key unique + nhánh 23505)"
  - file: test/supabase-resilience.test.js
    region: "fake fetch + clock ghim: 526/502 thử lại, 400 không thử lại, POST không retry mặc định, network failure retry còn timeout thì không, supabaseCount retry, cache catalogue giữ bản cũ khi làm mới 526, mutation xoá cache, createOrder retry an toàn"
  - file: docs/CHANGE-PLAN-2026-12-18-SUPABASE-RESILIENCE.md (file này)

why: |
  18/12/2026 Cloudflare trước Supabase trả 526 trong nhiều giờ; mỗi lần đọc catalogue
  (listProducts) ném lỗi ngay và mọi trang render/API đọc biến thành 500. Đơn hàng
  không được phục vụ từ cache — chỉ dữ liệu catalogue công khai được phép giữ snapshot.

  Thiết kế:
  - Đọc (GET/HEAD) là idempotent nên thử lại tối đa 3 lần với backoff ngắn có jitter
    khi gặp 502/503/504/526 hoặc lỗi mạng. Lỗi 4xx (400, 401, 404…) không thử lại.
    Timeout không thử lại vì câu lệnh có thể vẫn đang chạy.
  - Ghi (POST/PATCH/DELETE) mặc định không thử lại. createOrder opt-in `retries: 3` vì
    bảng orders có unique idempotency_key và catch sẵn 23505 → tìm lại đúng đơn đã tạo.
  - Catalogue active được cache 60s; khi làm mới thất bại thì trả snapshot gần nhất và
    ghi log thay vì 500. create/update/deleteProduct xoá cache để thay đổi admin thấy ngay.
  - getProductBySlug dùng lại snapshot active (slug vắng mặt vẫn hỏi DB để kiểm tra trùng
    slug/draft chính xác).

invariants_checked:
  - "orders/checkout không đọc từ cache catalogue; createOrder vẫn fail-closed khi lỗi không phải idempotency"
  - "không đổi giá, catalogue, R2, PayPal/bank, CountPart hay luồng mail"
  - "không thêm dependency: dùng fetch + AbortSignal.timeout + node:test sẵn có"
  - "retries là option nội bộ, bị strip khỏi init trước khi gọi fetch"
  - "timeout và lỗi 4xx không thử lại; ghi mặc định một phát"

tests:
  baseline: "trên cây chưa sửa (HEAD 716cb2b2 với 2 file nguồn cũ + test mới): node --test test/supabase-resilience.test.js FAIL exit 1 — fetch failed và store.invalidateCatalogue is not a function"
  negative_control: "stash 2 file nguồn mới, giữ test mới chạy: exit 1 (fetch failed, store.invalidateCatalogue is not a function); pop lại đúng hash"
  added: "8 test trong test/supabase-resilience.test.js phủ đọc/ghi/count/cache/mutation/createOrder"
  changed: "không sửa test cũ"

risk:
  wrong_behavior: "retry ghi gây trùng đơn, hoặc cache catalogue che mất thay đổi/đơn hàng"
  detection: "test ghim ghi mặc định 1 lần, createOrder dựa idempotency_key, mutation xoá cache; full npm test trước push + live smoke /api/products và trang sản phẩm"

verified:
  - cmd: "node --test test/supabase-resilience.test.js"
    result: "PASS 8/8"
  - cmd: "negative control (stash src/store.js + src/supabase-http.js, giữ test mới)"
    result: "FAIL exit 1 đúng dự kiến; pop xong 2 file nguồn nguyên hash"
  - cmd: "npm run lint / audit / case / workflow + full npm test (TEST_CONCURRENCY=2) + npm run build trên cây kết hợp mail+widget+resilience"
    result: "PASS — lint 338 files, audit 36 nhóm 0 vấn đề, case 533 tham chiếu/353 file, workflow 16 files; full test 1060/1060; build 311 deploy files"
  - cmd: "_Build/gbuild.ps1 -Project G:\\TRUNG SON\\backup\\SonVuDev-Upload -NonInteractive trên cây đã commit b265e5e (sạch)"
    result: "PASS exit 0 — npm run build + npm test, security Pass=True (0 critical/high, 4 medium cảnh báo), supply-chain/SAST/policy PASS"
  - cmd: "live smoke sau deploy + purge edge"
    result: "chạy sau khi push và CI xanh: `/api/health` đúng commit, `/api/products` và trang sản phẩm trả 200"
