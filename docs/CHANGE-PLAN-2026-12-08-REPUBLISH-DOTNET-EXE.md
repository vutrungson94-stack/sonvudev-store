# Change plan — 2026-12-08 — Phát hành lại file .NET SDK Portable Updater sau khi build

task: "Upload bản exe vừa build (đã sửa AnyCPU + ProductCode) lên R2 cho sản phẩm dotnet-sdk-portable-updater, xoá object cũ để tiết kiệm dung lượng cloud, và giữ repo data/products.json khớp file_key mới."

base: 42026af5

scope:
  - file: data/products.json
    region: "dotnet-sdk-portable-updater.fileKey -> key mới do scripts/publish-product.mjs trả về (cùng version 1.0.0)"
  - file: docs/CHANGE-PLAN-2026-12-08-REPUBLISH-DOTNET-EXE.md
    region: "plan này"

why: "Exe cũ trên R2 được build trước khi sửa hai lỗi: PlatformTarget x86 xung đột RID win-x64 (NETSDK1032) và hằng ProductToken bị policy chặn nhầm là secret. Bản mới đã build xanh qua _Build; khách tải miễn phí phải nhận bản mới."

invariants_checked:
  one_file: "sản phẩm ship đúng 1 file .exe (README: one executable, no installer); không upload .exe.config hay zip — config chỉ khai .NET 4.8, không cần cho bản phát hành"
  key_shape: "dùng chung releaseKey() từ src/r2.js qua scripts/publish-product.mjs — download URL resolve đúng tên file"
  prune: "upload thường KHÔNG xoá object cũ (releaseKey có Date.now()); phải chạy --prune thì bản cũ mới bị xoá sau khi Supabase xác nhận file_key mới"
  parity: "sau upload cập nhật fileKey trong repo rồi sync-catalog để live không bị đẩy ngược về key cũ"

tests/verify:
  - "node scripts/publish-product.mjs <exe> --slug dotnet-sdk-portable-updater --version 1.0.0 --dry-run"
  - "chạy thật kèm --prune; kiểm tra output 'Đã xoá bản cũ'"
  - "GET /api/products và /free?product=... phát ra URL tải đúng file mới; HEAD object cũ trả 404"
  - "npm run audit + npm test + build; catalog:parity. catalog: n/a (chỉ fileKey, không đổi giá/copy)."

risk:
  wrong_behavior: "xoá object cũ trước khi Supabase nhận key mới"
  detection: "script chỉ xoá sau khi PATCH Supabase trả file_key mới và khớp; thứ tự có trong scripts/publish-product.mjs:135-141"
  wrong_behavior_2: "repo vẫn giữ fileKey cũ, sync sau đó ghi đè live"
  detection: "cập nhật data/products.json ngay sau khi publish rồi _Sync"

verified:
  - cmd: "node scripts/publish-product.mjs <exe> --slug dotnet-sdk-portable-updater --version 1.0.0 --prune --dry-run"
    result: "PASS — key cũ 1791731867079 được liệt kè 'sẽ xoá'"
  - cmd: "chạy thật kèm --prune (2 lần: bản sửa build và bản thêm DOTNET_ROOT detection)"
    result: "PASS — Supabase xác nhận file_key, thông báo 'Đã xoá bản cũ' cả hai lần"
  - live: "R2: key cuối 1796718640048 trả 200 (68136 bytes); hai key trước 404. POST /api/free-download với productSlug=dotnet-sdk-portable-updater trả URL chứa key cuối, không chứa key cũ."
  - note: "Blog cai-dotnet-sdk-khong-admin bổ sung đoạn 'Sau khi cập nhật' ở 7 ngôn ngữ: DOTNET_ROOT, -Dir, -SetEnv, dotnet --list-sdks. 962 tests xanh."
