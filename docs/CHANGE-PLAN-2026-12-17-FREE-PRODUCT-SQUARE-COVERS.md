# Change plan — 2026-12-17 — Bìa vuông 1200×1200 cho 3 sản phẩm miễn phí theo yêu cầu chủ shop

```yaml
task: "Tạo bìa vuông 1200x1200 cho PC Cleanup Free, MouseWheel VBA, Spark Capacity Tester Pro và đổi chính sách sinh bìa vuông thành mọi sản phẩm"
tier: "T2 (data/asset đã ship + công thức budget + invariant docs) — chủ shop yêu cầu trực tiếp 17/12 ('bạn tạo bìa vuông cho nó được không')"
scope:
  - file: scripts/make-product-images.mjs
    region: "header lines 22-30 + loop lines 219-226: bỏ điều kiện price > 0 khi sinh bìa vuông"
  - file: scripts/lib/artifact.mjs
    region: "computeShippedBudgetKB: squareKB tính theo mọi sản phẩm (counts.squares), không chỉ paid"
  - file: scripts/artifact-budget.mjs
    region: "dòng log công thức budget dùng counts.squares"
  - file: test/artifact-budget.test.js
    region: "fixture 2 paid + 1 free: kỳ vọng squares=3 (free cũng được tính) — test cũ mang quy tắc paid-only đã bị chủ shop thay thế"
  - file: src/pages.js
    region: "chỉ sửa comment ở productSquareCovers/productFeedImages cho khớp chính sách mới (logic đã theo sự tồn tại của file)"
  - file: AGENTS.md
    region: "invariant merchant listing: 'paid products only' -> mọi sản phẩm từ quyết định 17/12; feed GMC vẫn chỉ liệt kê paid (WORKFLOW.md không nhắc quy tắc này — đã grep kiểm chứng)"
  - file: public/img/products/{pc-cleanup-free,mousewheel-vba,spark-capacity-tester-pro}.png
    region: "3 bìa vuông sinh bằng npm run assets:products"
why: |
  Chủ shop hỏi tạo bìa vuông cho 3 bản free được không. Hiện generator chỉ sinh
  bìa vuông cho paid (price > 0) vì free không vào GMC feed; trang sản phẩm/schema
  của free vì thế chỉ có og 1200x630. Quyết định mới: mọi sản phẩm đều có bìa
  vuông hi-res cho trang sản phẩm + JSON-LD; GMC feed vẫn lọc paid như cũ.
invariants_checked:
  routing: "không đổi route; productFeedImages đã chọn bìa vuông theo file tồn tại nên MP/free tự nhận sau khi có file (mousewheel có imageUrl explicit nên vẫn ưu tiên ảnh upload riêng)"
  merchant-feed: "renderMerchantFeed vẫn lọc price > 0 — free không vào feed, không đổi giá/ảnh feed paid"
  artifact-budget: "công thức budget đổi counts.squares = products.length (10 x 85 KiB); shipped thực tế tăng ~225 KiB cho 3 file mới, vẫn trong tổng mới 6910 KiB"
  no-promo-in-image: "drawCard không chứa giá/khuyến mãi — giữ nguyên"
tests:
  existing: "artifact-budget.test.js + merchant-feed.test.js (baseline tại 5e919134: 14/14 PASS, artifact 6513.4/6570 KiB)"
  added: "none"
  changed: "artifact-budget.test.js kỳ vọng squares theo mọi sản phẩm — bằng chứng test cũ sai theo quyết định mới: fixture free-c giá 0 trước đây không tính bìa, nay tính; đây là negative control phân biệt hai chính sách"
risk:
  wrong_behavior: "free lọt vào merchant feed hoặc bìa sai tên sản phẩm"
  detection: "merchant-feed.test.js giữ nguyên xanh; kiểm tra live /merchant-feed.tsv không có 3 slug free + 3 trang sản phẩm JSON-LD chứa /img/products/<slug>.png (trừ mousewheel imageUrl wins)"
verified:
  - cmd: "baseline @5e919134: artifact-budget+merchant-feed 14/14 PASS, artifact 6513.4/6570 KiB"
    result: "PASS"
  - cmd: "npm run assets:products (10 og + 10 square); xem trực tiếp 3 bìa mới và cặp cũ/mới RAMCleaner Personal"
    result: "PASS — bìa mới đúng mẫu; file sinh lại chỉ khác chữ version v2.0.0 -> v2.1.0 trên bìa RAMCleaner (đã stale sau release 2.1.0)"
  - cmd: "targeted artifact-budget+merchant-feed+merchant-policy 29/29; lint/audit/case/workflow PASS"
    result: "PASS — budget mới square 10x85 = 6910 KiB, shipped 6723.6 KiB"
  - cmd: "npm test (TEST_CONCURRENCY=1) + npm run build"
    result: "PASS — 163 file test xanh; build 300 deploy files"
rev: 1
```
