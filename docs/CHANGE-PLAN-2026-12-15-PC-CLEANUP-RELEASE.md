# Change plan — 2026-12-15 — Phát hành lại 2 bản PC Cleanup đã sửa lỗi Run selected

## task
Đóng gói lại bản Free và Pro sau khi sửa lỗi `Run selected` làm app thoát, phát hành lên R2/store, và cập nhật blog PC Cleanup bằng 4 ảnh chụp giao diện thật.

## scope
- `PC-Cleanup/MainWindow.axaml.cs` (repo ngoài, commit `03268e3`) — chụp checkbox trên UI thread thành `bool[]`, bắt exception từ worker.
- `data/products.json` — `fileKey` / `fileSize` của `pc-cleanup` và `pc-cleanup-free` do `publish-product.mjs` ghi lại; **không đổi giá, slug hay version 1.1.0**.
- `public/img/pc-cleanup/pc-c1.gif` … `pc-c4.gif` — 4 ảnh từ `PC-Cleanup/images/`.
- `src/blog-posts/lam-sach-pc.json` — thêm mục “Giao diện và tiến trình dọn dẹp” với 3 figure (Ready/tick sẵn, đang dọn temp, đang dọn prefetch) và 1 figure trong FAQ quyền Admin (báo lỗi access-denied rõ ràng), VI/EN, cập nhật `modified`.

## why
Chủ shop báo bấm `Run selected` thì PC-Cleanup tự thoát, thanh progress không chạy: `RunCleanup` đọc `CheckBox.IsChecked` từ `Task.Run`, vi phạm UI-thread của Avalonia; exception thoát handler `async void` giết tiến trình. Sau khi sửa, người dùng cần tải được bản mới và bài hướng dẫn cần ảnh thật để nhận diện danh sách tác vụ + thanh tiến trình.

## invariants_checked
- `money`: giá (`99000` VND / `0`), slug, version và trạng thái active giữ nguyên; chỉ thay bytes/file key.
- `catalog_parity`: `npm run catalog:parity` PASS, live `/api/products` khớp repo; bản cũ trên R2 **không prune** để đơn cũ tải lại được.
- `i18n`: ảnh thêm ở cả `contentVi` và `contentEn`; các locale khác giữ nội dung cũ (không chèn caption tiếng Anh vào bản dịch).
- GMC/feed: không thêm claims discount/scarcity; không đổi thông tin thanh toán hay returning policy.
- blog: ảnh nội bộ `/img/pc-cleanup/*` tồn tại trong artifact (`public/`), không script/external request.

## Cập nhật 2026-12-16 — thu hẹp phạm vi IPP/Vignette

Chủ shop quyết định quảng cáo chỉ xuất hiện ở **đường link liên quan đến sản phẩm free**. `adsAllowedOnStatic` giờ chỉ nhận `free.html`; blog index và các trang tĩnh (trang chủ, about, legal, contact) không còn loader IPP/Vignette. Blog bài viết chỉ mang loader khi `post.slug` nằm trong `FREE_PRODUCT_GUIDE_SLUGS` (4 bài liên quan đến dotnet-sdk-portable-updater, mousewheel-vba, spark-capacity-tester-pro, pc-cleanup-free); blog sản phẩm trả phí và các bài khác sạch. Trang sản phẩm vẫn dùng `isFreeProduct(product)` như cũ.

## tests
- existing: full suite SonVuDev-Upload (161 file), lint, audit, case, workflow, build.
- added: không thêm test code; bằng chứng là fileKey/fileSize từ publish-product, 4 ảnh trả 200, và blog render chứa 4 figure (3 trong mục giao diện/tiến trình + 1 trong FAQ quyền Admin).
- changed: none.

## risk
- `wrong_behavior`: khách cũ tải nhầm file mới có thể khác hành vi → giữ object R2 cũ, chỉ đổi `file_key` cho đơn mới; `--prune` không dùng.
- `wrong_behavior`: ảnh blog thiếu sau deploy → kiểm chứng HTTP 200 `image/gif` trên apex và figure có mặt trong HTML.
- `detection`: `catalog:parity`, live `/api/products`, `/blog/lam-sach-pc`, smoke zip (Free có marker PRO-lock, Pro không).

## verified
- `_Build` PC-Cleanup: exit 0, Security Pass, Supply chain Passed, SAST Passed, Policy Passed.
- `dotnet publish` Free win-x64 / Pro win-x64+osx-x64+linux-x64 với single-file + compression; marker `PRO feature` có trong Free, không có trong Pro.
- `publish-product.mjs --slug pc-cleanup --version 1.1.0` và `--slug pc-cleanup-free --version 1.1.0`: R2 OK + Supabase OK + Repo OK; fileKey mới `1797332700812-…` / `1797332714251-…`, fileSize `131034598` / `44106932`.
- `npm run catalog:parity`: PASS (10 active products).
- Gates: targeted + full 161 file test xanh, lint 334, audit 36/0, case 524, workflow 16, build PASS.
- Live: `/blog/lam-sach-pc` chứa 4 ảnh + mục mới; cả 4 GIF trả 200 `image/gif` trên `sonvudev.com`.
- Ảnh 3/4 ban đầu trả 404 trên apex vì origin GCP chưa nhận commit mới (Fly/Render đã có). Sau job `deploy-gcp` của commit `18b3c181` chạy success + purge cache, apex trả 200 từ GCP/Render — không phải lỗi code hay thiếu file.
