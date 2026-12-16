# Change plan — 2026-12-16 — Phát hành lại 3 edition RAMCleaner

## task
Build lại và phát hành 3 zip RAMCleaner đúng Personal / Early Bird / Business, cập nhật `fileKey`/`fileSize` trong catalog SonVuDev.

## scope
- `RAMCleaner/Steps/Package.ps1` — thêm runtime verification: chạy exe đã stage với `-Mode Status`, yêu cầu banner `Edition : Personal` / `Edition : Early Bird` / `Edition : Business (10 devices)`; sai thì fail build; dọn Logs/Reports do check tạo.
- `RAMCleaner/README.md` — hướng dẫn giải nén toàn bộ zip, `license.key` phải nằm cạnh `RamCleaner.exe`, kiểm chứng bằng `-Mode Status`.
- `RAMCleaner/web/downloads/win-x64/*.zip` + `packages.json` — 3 zip build lại, hash/size mới.
- `data/products.json` — `fileKey`/`fileSize` do `publish-product.mjs` ghi cho 3 slug; **không đổi giá/slug/version/trạng thái**.

## why
Chủ shop báo 3 bản chạy đều thành Personal. Điều tra: `license.key` trong cả 3 zip và trên R2 đều đã đúng (`personal`/`earlybird`/`business`); khi thiếu `license.key` cạnh exe, `License.Load` cố ý fallback về Personal — đó là nguyên nhân thực tế nếu chỉ copy exe. Dù vậy vẫn build lại và khóa bằng runtime gate để không tái diễn.

## invariants_checked
- `money`: giá 299k/199k/499k, slug, version 2.0.0, status active giữ nguyên.
- `catalog_parity`: `npm run catalog:parity` PASS, `/api/products` khớp repo.
- `artifact`: 3 object R2 mới, object cũ không prune (đơn cũ tải lại được).
- `no-fake-green`: runtime gate chạy exe thật, không chỉ đọc text `license.key`.

## tests
- existing: `gtest -Project RAMCleaner` (baseline `_Tests` tạo từ HEAD sạch, 47/47), full suite store.
- added: runtime banner verification trong Package.ps1.
- changed: none.

## risk
- `wrong_behavior`: nhầm edition → runtime gate + kiểm chứng R2 bằng presigned URL.
- `wrong_behavior`: khách copy mỗi exe → README giải nén đủ zip + hướng dẫn `-Mode Status`.

## verified
- `build.ps1` exit 0; `[PACKAGE] verified: 3 edition packages`; web/downloads 3 zip có `Edition=personal/earlybird/business`.
- Chạy thử từng zip giải nén: banner `Edition : Personal`, `Edition : Early Bird`, `Edition : Business (10 devices)`.
- `publish-product.mjs` cho 3 slug: R2 OK + Supabase OK + Repo OK; fileKey mới timestamp `1797407043510` / `1797407045491` / `1797407047040`.
- (cập nhật sau) catalog:parity PASS, full store 162 file test + lint/audit/case/workflow/build xanh, deploy xong. Tải lại 3 object từ R2 qua presigned URL: HTTP 200, 71.033/71.035 byte, `license.key` lần lượt `Edition=personal`, `Edition=earlybird`, `Edition=business` — đúng sản phẩm đang bán.
