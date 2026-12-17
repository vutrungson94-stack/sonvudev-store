# Bàn giao — 2026-12-16 — Đảo ma trận edition RAMCleaner + giá mới

> Trạng thái: **ĐÃ HOÀN THÀNH ngày 17/12** (RAMCleaner 2.1.0 build + publish, store cập nhật, deploy; đủ 9 ảnh blog 2.1.0 đã áp lên 3 blog và kiểm chứng trên apex — commit `cc0a6c8c`, chi tiết ở `docs/CHANGE-PLAN-2026-12-17-RAMCLEANER-BLOG-IMAGES-V210.md`).
> Quyết định của chủ shop (16/12): đảo tính năng Early Bird ↔ Personal; giá theo hướng kéo khách mới.

## Quyết định đã chốt

| Edition | Tính năng | Giá mới | Giá cũ |
|---|---|---|---|
| Early Bird | Bản nền: dọn RAM Quick/Full/Trim/Purge, không có Aggressive | **99.000đ** | 199.000đ |
| Personal | Early Bird + Aggressive (1 ghế) | **199.000đ** | 299.000đ |
| Business | Aggressive + Report + InstallTask + 10 ghế (không đổi) | **499.000đ** | 499.000đ |

Nguyên tắc: giá tăng theo tính năng (không còn cảnh Early Bird mạnh hơn mà rẻ hơn).
Mọi con số giá là đề xuất đã được chủ shop chấp thuận theo hướng; muốn đổi số thì chỉ sửa `data/products.json` + copy.

## Bước 1 — RAMCleaner binary (`G:\TRUNG SON\backup\RAMCleaner`)

Đã đọc và xác định các điểm phải sửa (KHÔNG được chỉ hoán đổi 2 dòng trong `Editions.All`):

1. `src/Editions.cs`
   - `All`: đổi thứ tự thành **[Early Bird (không feature), Personal (Aggressive), Business (cả 3)]** vì thứ tự mảng là thứ tự năng lực và `All[0]` là fallback.
   - Header + doc enum: sửa mô tả (Early Bird = entry, Personal = +Aggressive).
   - `Owner`: `Feature.AggressiveMode -> Edition.Personal` (hiện là Business). `ScheduledTask`/`HtmlReports` vẫn Business.
   - Thêm `Fallback` = `All[0].Id`.
2. `src/License.cs`
   - **Lỗi fail-open quan trọng**: hiện `license.key` thiếu/hỏng/typo fallback về `Edition.Personal`. Khi Personal có Aggressive, fallback đó mở khoá tính năng trả phí. Phải đổi mọi fallback (`Current` khởi tạo, reset trong `Load`, nhánh `catch`, comment dòng 16-20 và 122-123) về `Editions.Fallback` (Early Bird).
3. `src/Editions.cs` `Parse`: giá trị rỗng/không nhận diện trả `Editions.Fallback`, không trả `Edition.Personal`.
4. `src/Editions.cs` `For`: fallback `All[0]` giờ là Early Bird (đúng); sửa comment "Personal is the defensive fallback".
5. `src/Config.cs`
   - Dòng ~102: `Edition Edition = Edition.Personal` -> `Editions.Fallback`.
   - `ApplyEditionProfile`: case `EarlyBird` (ngưỡng FreeRamSkip 1536/70) **chuyển sang `Personal`** (edition có Aggressive là bản deeper-reclamation); Early Bird về nhánh base.
6. `Tests\RamCleaner.Tests.ps1`
   - ~527: "Personal refuses the aggressive profile" phải đổi thành Early Bird từ chối.
   - ~637: "Early Bird gets the Aggressive profile that Personal does not" đảo lại.
   - ~593-630: setup 3 exe/license; các assert banner `Edition : ...` giữ nguyên.
   - Mọi test mặc định "no license -> Personal" phải đổi kỳ vọng sang Early Bird.
7. `RamCleaner.csproj`: `Version`/`AssemblyVersion`/`FileVersion` 2.0.0 -> **2.1.0** (hành vi unlock đổi → không được giữ nguyên số version).
8. `CHANGELOG.md` (nếu có trong RAMCleaner): ghi mục 2.1.0.

### Verify bước 1
```powershell
$env:DOTNET_ROOT='G:\TRUNG SON\Common\.sdk'; $env:PATH="G:\TRUNG SON\Common\.sdk;$env:PATH"
$env:RAMCLEANER_BUILD_TOOL='G:\TRUNG SON\backup\_Build'
pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -File 'G:\TRUNG SON\backup\RAMCleaner\build.ps1' -ShowOutput
pwsh -NoProfile -NonInteractive -ExecutionPolicy Bypass -File 'G:\TRUNG SON\backup\_Tests\gtest.ps1' -Project 'G:\TRUNG SON\backup\RAMCleaner' -NonInteractive
```
Kỳ vọng: 3 zip `publish-output\package\RamCleaner-2.1.0-*.zip`, runtime gate `[PACKAGE] verified`, gtest xanh.
Commit riêng repo RAMCleaner.

## Bước 2 — Publish 3 zip lên store

```powershell
cd 'G:\TRUNG SON\backup\SonVuDev-Upload'
foreach($s in @('personal','earlybird','business')){ node scripts/publish-product.mjs "G:\TRUNG SON\backup\RAMCleaner\web\downloads\win-x64\RamCleaner-2.1.0-$s-win-x64.zip" --slug "ramcleaner-$s" --version 2.1.0 }
```
Ghi lại `fileKey` mới; `publish-product` tự cập nhật `data/products.json` + Supabase.
Kiểm chứng R2 bằng presigned URL: giải nén, `RamCleaner.exe -Mode Status` phải ra đúng edition và `-Mode Aggressive` chỉ chạy trên Personal/Business.

## Bước 3 — Store copy (`SonVuDev-Upload`)

1. `data/products.json` (3 SKU RAMCleaner):
   - giá 99000 / 199000 / 499000; version 2.1.0; fileKey/fileSize do publish ghi.
   - `ramcleaner-earlybird.features`: bỏ "Toàn bộ tính năng RAMCleaner Personal" (giờ Personal nhiều hơn), ghi bộ dọn RAM cơ bản.
   - `ramcleaner-personal.features`: thêm "Chế độ Aggressive (flush modified page list)".
   - requirements: Personal giữ "Cần admin/root cho chế độ aggressive"; Early Bird bỏ câu đó (không có Aggressive), chỉ "Một số tác vụ dọn sâu cần admin/root".
2. `public/locales/*.json` (7 ngôn ngữ) các key `product.copy.ramcleaner-*`: features/requirements/description theo ma trận mới (kiểm tra consumer của `product.copy` trước khi sửa hàng loạt).
3. Blog (3 bài):
   - Bảng so sánh: hàng Aggressive thành Early Bird "Từ chối", Personal "Có".
   - Bảng "Chọn gói": giá 99k/199k/499k; ghi chú Early Bird = nền, Personal = +Aggressive.
   - Câu "Chế độ Aggressive chỉ có trên Early Bird và Business" -> "chỉ có trên Personal và Business".
   - Mục hướng dẫn tác vụ `-InstallTask` (đã thêm hôm nay) **giữ nguyên** — vẫn Business-only.
4. **Ảnh blog**: sau khi đổi binary, các ảnh sau thành SAI và phải chụp lại: `RCP1` (menu Personal), `RCP3` (Personal từ chối Aggressive), `RCE1` (menu Early Bird), `RCE2` (Early Bird chạy Aggressive). Còn đúng: `RCP2`, `RCE3`, `RCB1-3`. Chủ shop chụp từ bản 2.1.0 rồi gửi; mình thay ảnh + caption.

## Bước 4 — Đồng bộ & deploy

```powershell
npm run catalog:parity        # phải khớp sau khi sync
npm run lint; npm run audit; npm run case; npm run workflow; npm run artifact:budget
npm test; npm run build
```
Deploy: Render API deploy + `flyctl deploy --remote-only --build-arg GIT_COMMIT=<sha> -a sonvudev-store` + `npm run cache:purge`.
Kiểm chứng live: `/api/products` giá mới, 3 trang sản phẩm, `/merchant-feed.tsv`, 3 blog, `catalog:parity` PASS.
Cuối cùng `_Sync` MultiRepo; báo cáo ngắn tiếng Việt.

## Rủi ro cần nhớ

- Khách **đã mua Early Bird** từng có Aggressive; bản 2.1.0 sẽ không còn. Object R2 cũ vẫn giữ để tải lại bản cũ nếu họ đã tải. Nếu muốn giữ quyền cũ cho họ, cần thiết kế riêng (legacy key) — chưa làm.
- Không được chỉ sửa copy/storefront mà không sửa binary: store sẽ hứa điều binary không làm.
- Không đặt giá mới ngoài bảng trên khi chưa hỏi chủ shop.
