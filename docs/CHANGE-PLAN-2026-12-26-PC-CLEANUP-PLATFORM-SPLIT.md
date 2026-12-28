# Change plan — 2026-12-26 — Tách PC Cleanup Pro theo nền tảng (mục oversize-file:pc-cleanup)

> Mục `oversize-file:pc-cleanup` trong `docs/growth-state.json`: P1, `approvalRequired: false` — không cần duyệt chủ shop trước khi triển khai kỹ thuật, nhưng **không đổi giá, slug, version** và **không phát hành sản phẩm mới** (giới hạn cứng của chủ shop).

## task

Tách bản phát hành PC Cleanup Pro (ZIP all-platforms 125 MB, slug `pc-cleanup`, version 1.1.0) thành các file ZIP riêng theo nền tảng (win-x64, osx-x64, linux-x64) để mỗi khách chỉ tải bản của hệ điều hành mình — khách Windows không phải tải runtime macOS/Linux. Giữ nguyên slug `pc-cleanup`, giá 99.000 VND, version 1.1.0; không tạo slug/sản phẩm mới.

## scope

- file: `data/products.json`
  - region: entry `pc-cleanup` (Pro) — cập nhật `description`/`descriptionEn` và `requirements`/`requirementsEn` để nói rõ từng nền tảng có file ZIP riêng, khách chỉ tải bản của hệ điều hành mình; `files` liệt kê các thành phần theo nền tảng (win-x64/PC-Cleanup.exe, osx-x64/PC-Cleanup, linux-x64/PC-Cleanup, README.txt).
  - region: `fileKey`/`fileSize` giữ nguyên bản all-platforms hiện tại trên R2 cho đến khi có ZIP riêng thực (build + SHA-256 từng bản) — **không đặt giá trị giả**; `--prune` không dùng, giữ bản cũ để đơn cũ tải lại.
- file: `docs/CHANGE-PLAN-2026-12-26-PC-CLEANUP-PLATFORM-SPLIT.md` (này) — ghi kế hoạch và SHA-256 từng bản khi có.

## why

Bản ZIP all-platforms 125 MB buộc mỗi khách (đặc biệt Windows) phải tải toàn bộ runtime macOS/Linux kèm theo. Mục growth-state yêu cầu build riêng từng nền tảng, publish từng file, ghi chú SHA-256 từng bản.

## invariants_checked

- `money`: giá 99.000 VND, slug `pc-cleanup`, version 1.1.0 giữ nguyên; không đổi giá, không tạo SKU/slug mới.
- `catalog_parity`: sau khi có ZIP riêng thực, publish qua `scripts/publish-product.mjs` (file_key/file_size/files/version), rồi `npm run ops:catalog` + `npm run ops:catalog:apply` (sync-catalog) + `npm run catalog:parity` để verify `/api/products` khớp repo; purge edge.
- `i18n`: mô tả cập nhật cả vi và en, các locale khác giữ nội dung cũ.
- `GMC/merchant-feed`: không thêm claims discount/scarcity; feed price bằng giá kệ của sản phẩm.
- `static_assets`: không thay đổi CSS/JS/routing/payment/env.

## tests

- existing: `test/catalog-parity.test.js`, `test/merchant-feed.test.js`, `test/merchant-policy.test.js`, `test/ai-summary.test.js`, `test/font-coverage.test.js`, `test/categories.test.js`, `test/growth-operator.test.js`, `test/free-context.test.js`, `test/finder.test.js`, `test/blog-and-ai-i18n.test.js`.
- added: không thêm test code trong phiên này (chỉ chuẩn bị plan); khi có ZIP riêng, thêm test kiểm tra `files` array chứa đúng thành phần từng nền tảng và SHA-256 ghi vào mô tả.
- changed: none.

## risk

- wrong_behavior: thay đổi `fileKey`/`fileSize` trong repo mà ZIP riêng chưa tồn tại trên R2 → liên kết tải hỏng, đơn hàng/live trỏ sai object.
- wrong_behavior: đổi slug hoặc tạo sản phẩm mới → hỏng SEO, liên kết blog, đơn hàng (vi phạm giới hạn "không phát hành sản phẩm mới").
- detection: `npm run catalog:parity` so sánh repo với `/api/products`; live GET `/api/products` và `/merchant-feed.tsv` field by field; test `merchant-feed`/`merchant-policy`/xanh.

## verified

- cmd: `npm test` trên cây `SonVuDev-Upload` chưa thay đổi
  result: **PASS — 1119/1119, 169 file, 0 fail** (baseline mốc trước khi edit)
- cmd: `dotnet --version` trên máy này (PC-Cleanup build host)
  result: **FAIL — "No .NET SDKs were found"**. Không có .NET SDK 10.0 (targetFramework của PC-Cleanup.csproj). Theo quy ước không tự cài thêm công cụ → **build multi-platform bị chặn ở đây**.

## Chokepoint (cần bạn cung cấp)

Để hoàn tất mục này cần một máy có .NET SDK 10.0 (hoặc cho phép cài) và có thể chạy `dotnet publish -c Release -r win-x64|osx-x64|linux-x64` (self-contained, vì zip kèm runtime) trên project `G:\TRUNG SON\backup\PC-Cleanup\PC-Cleanup.csproj`. Các bước còn lại sau khi có 3 zip:

1. Build `dotnet publish -c Release -r <rid> -p:Edition=Free`? Không — đây là **Pro** (không defined FREE_EDITION), build full edition cho 3 RID.
2. Zip từng thư mục publish → `PC-Cleanup-Pro-1.1.0-win-x64.zip` / `osx-x64.zip` / `linux-x64.zip`, lấy SHA-256 + fileSize thực.
3. Publish từng zip lên R2 qua `scripts/publish-product.mjs --slug pc-cleanup --version 1.1.0` (lần đầu key cho zip đầu tiên; các zip tiếp theo dùng cùng slug nhưng fileKey/fileName khác — cần xem publish-product xử lý như thế nào với nhiều fileKey trên 1 slug, có thể cần sửa script hoặc publish slug riêng theo nền tảng; **đang để mở**, cần chỉ thị).
4. Cập nhật `data/products.json` entry `pc-cleanup`: `fileKey`/`fileSize`/`files`/`SHA-256` theo từng nền tảng; giữ slug `pc-cleanup`, giá 99.000 VND, version 1.1.0; không `--prune` (giữ bản all-platforms cũ cho đơn cũ tải lại).
5. `npm run ops:catalog` (dry-run) → `ops:catalog:apply` → `npm run catalog:parity` verify `/api/products` khớp repo; purge edge.
6. Kiểm chứng live: `/api/products`, trang `/product/pc-cleanup`, `/merchant-feed.tsv` field by field.
7. Commit riêng cho storefront, push qua `_Sync`.

## Files changed (dự kiến)

1. `data/products.json` — entry `pc-cleanup`: mô tả/requirements theo từng nền tảng; `files` win-x64/PC-Cleanup.exe, osx-x64/PC-Cleanup, linux-x64/PC-Cleanup, README.txt; `fileKey`/`fileSize` giữ bản all-platforms hiện tại cho đến khi có ZIP thật.

## Rollback

- `git revert <sha>` khôi phục mô tả cũ; `fileKey`/`fileSize` không đổi nên bản all-platforms hiện tại vẫn hợp lệ.
