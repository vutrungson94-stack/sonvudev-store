# Change plan 2026-12-17 - Count Part From Assembly lên kệ

Trạng thái: đã thực hiện và push (`3a567336`, `8c48232d`, `2ec28b0f`).

## Việc đã làm

- Sản phẩm mới `count-part-from-assembly` (id live `660848f4-28c6-45d3-a3f9-09874d03f27a`,
  giá 249.000 VND) trong `data/products.json`; file phát hành
  `products/count-part-from-assembly/1.0.0/1797506416758-CountPart-Assembly-SolidWorks-x64.zip`
  (435.302 bytes) đã upload R2 bằng `product:publish`, hàng Supabase đã gắn `file_key/file_size/version`.
- Blog VI/EN `dem-linh-kien-assembly-solidworks` + 5 ảnh CC (nén 790px/q78, 202 KB tổng);
  hai video "thêm/xóa nút macro" dùng lại của bài SaveAs qua `/img/solidworks-save-as-files/`
  (không copy tài nguyên).
- Cover vuông 1200×1200 + OG cho sản phẩm mới (`npm run assets:products`).
- Tóm tắt AI 7 ngôn ngữ (`src/ai-summaries.json`).
- Khung xem trước gói tải trên trang sản phẩm (`src/pages.js`, `public/styles.css`):
  `details/summary` với tên file nén, nút mở/thu, nút hành động (cùng CTA với trang - không có
  đường tải vòng thanh toán) và danh sách file thành phần + dung lượng. Số liệu đọc từ
  catalogue (`fileName`, `files`, `fileSize`) - không mở zip trên R2 khi render.
- Backfill `fileName`/`files` cho 10 gói cũ bằng ranged GET central directory trên R2
  (không tải cả gói); `dotnet-sdk-portable-updater` là .exe nên chỉ có `fileName`.
- `publish-product.mjs` đọc central directory của zip lúc upload và ghi `files/fileName`
  vào Supabase + `data/products.json` - các lần phát hành sau tự đúng.
- Schema Supabase thêm cột `file_name text`, `files jsonb` (`supabase/schema.sql`);
  `store.js`, admin API (POST/PATCH) và `sync-products-to-supabase.mjs` đã nối qua.
  Cột được chủ shop tạo trong SQL editor (`.env` chưa có `SUPABASE_ACCESS_TOKEN`).
- CI: sửa `Identifier 'fileName' has already been declared` trong `publish-product.mjs`;
  nén ảnh blog để qua gate `artifact:budget`.

## Bài học

- `npm run lint` cục bộ từng bị đọc sót vì output lẫn trong lệnh gộp - CI mới là chốt;
  luôn đọc trọn output lint trước khi push.
- Gate artifact byte budget tính theo nhóm ảnh: blog 230 KiB/bài - ảnh chụp màn hình phải
  nén về đúng bề rộng hiển thị.

## Việc còn lại

Xem kế hoạch phiên sau ở `G:\TRUNG SON\backup\wakeup\plans\KE-HOACH-PHIEN-SAU-2026-12-17.md`
(giá chờ chủ shop chốt; dịch blog 5 ngôn ngữ; theo dõi AdSense).
