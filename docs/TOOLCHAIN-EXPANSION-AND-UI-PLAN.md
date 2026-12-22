# TOOLCHAIN EXPANSION + UI PLAN (18/12/2026)

> Chủ shop chốt 18/12: ghi kế hoạch mở rộng, làm ngay việc khả thi, **hoãn ký số**
> (chưa có kinh phí - phần mềm chưa thu lợi nhuận), rồi chuyển sang làm UI cho
> `_Tests`, `_Build`, `_Sync` bằng ngôn ngữ phù hợp để khách cài dễ trên mọi OS.
> Tài liệu này là phần tiếp nối của `TOOLCHAIN-PRODUCTIZATION-PLAN.md` (giai đoạn 1):
> engine đóng băng tính năng, mở giai đoạn 2 (UI).

## 1. Trạng thái xuất phát (đo 18/12/2026)

- 3 repo 0 issue mở; `_Sync/PLATFORM_ROADMAP.md` tự ghi "historical archive; no new
  phases are planned in-repo".
- Stage-0 của plan gốc hết việc nhỏ: LICENSE/CHANGELOG/version đã có; CI đa OS xanh.
- Ký số: **hoãn** - cần chứng chỉ trả tiền (quyết định chủ shop 18/12).
- Gói standalone: `_Build` có generator (`Modules/Standalone.psm1`) nhưng
  `build.standalone.enabled=false`; `_Sync` đã có assessment (zip là đủ); `_Tests`
  chưa có bundle riêng.

## 2. Ý tưởng mở rộng (đã đề xuất + đánh giá)

| Repo | Ý tưởng | Giá trị | Trạng thái 18/12 |
|---|---|---|---|
| `_Tests` | Tự phát hiện test chập chờn (rerun N lần, ghi `flake-ledger.json`, quarantine) | Cao - flake đang phải ghi tay | Chưa làm |
| `_Tests` | Chọn test theo thay đổi (dùng `ChangeDetector`) | Cao - giảm thời gian CI | Chưa làm |
| `_Tests` | Gộp coverage nhiều shard | Trung bình | Chưa làm |
| `_Build` | Bật standalone bundle + manifest/SBOM/provenance | Cao - điều kiện bán CLI | Chưa bật (enabled=false) |
| `_Build` | Ký artifact (Authenticode/SLSA) | Cao nhưng tốn chứng chỉ | **Hoãn** |
| `_Build` | Dashboard báo cáo build HTML | Trung bình | Chưa làm |
| `_Sync` | Tóm tắt đa repo dạng bảng ngay sau mỗi lượt sync | Trung bình | Chưa làm - việc kế tiếp |
| `_Sync` | Auth/IdP thật | Trung bình | TODO đã ghi trong README |
| `_Sync` | Xác minh chữ ký commit khi pull | Trung bình | Chưa làm |

Nguyên tắc: chỉ làm mục có lý do người dùng rõ ràng; phần còn lại của giá trị nằm ở UI.

## 3. Kế hoạch UI - chọn stack

**Yêu cầu:** một UI cho cả 3 tool, cài dễ trên Windows/macOS/Linux, chạy được engine
PowerShell hiện có, đóng gói installer tự động.

**Chọn: Avalonia UI (C# / .NET) + MVVM.**

Lý do:
1. Máy đã có .NET SDK (`G:\TRUNG SON\Common\.sdk`, 10.0.405) - build được ngay hôm nay,
   không cần cài Rust/Node toolchain mới.
2. Cùng ngôn ngữ với RAMCleaner (C#) nên một người vẫn bảo trì được.
3. Một codebase chạy Windows/macOS/Linux; publish self-contained từng OS.
4. Gọi engine bằng `System.Diagnostics.Process` (`pwsh`/`powershell` + tham số),
   stream stdout/stderr lên UI - không phải viết lại engine.

Phương án so sánh: Tauri (Rust + web) cho installer nhỏ hơn nhưng cần Rust toolchain;
Electron dễ viết nhưng nặng ~100 MB mỗi bản. Nếu sau này khách phàn nàn dung lượng thì
cân nhắc lại Tauri; không đổi giữa chừng khi chưa có lý do.

**Đóng gói:** `dotnet publish -r win-x64|osx-x64|osx-arm64|linux-x64 --self-contained`
rồi tạo installer bằng Velopack (Setup.exe/MSI trên Windows, .dmg/.zip trên macOS,
AppImage/deb trên Linux) trong GitHub Actions của repo UI mới. Ký số installer để sau
(cùng quyết định hoãn §1).

**Kiến trúc đề xuất:** 4 project chủ shop chốt 18/12 - mỗi tool một app, cộng một app gộp:

| # | Project | Nguồn engine | Tên sản phẩm | Vai trò |
|---|---|---|---|---|
| 1 | `gtest` | `_Tests` | **GTest** | Kiểm thử project: chạy test, đọc kết quả, coverage, self-test |
| 2 | `gbuild` | `_Build` | **GBuild** | Build project: build, cache, SBOM/security, log pipeline |
| 3 | `gsync` | `_Sync` | **GSync** | Đồng bộ GitHub: đa repo, trạng thái, config |
| 4 | `gtoolchain` | cả 3 | **GToolchain** | Quy trình kết hợp cả 3: một app gộp GTest/GBuild/GSync |

Tên giữ đúng chữ gốc của engine (gtest/gbuild/gsync) để khách nối được lệnh CLI với app,
và `GToolchain` cho bản gộp. 3 app lẻ dùng chung thư viện UI + Engine;
GToolchain chỉ là shell gộp, không viết lại logic.

Mỗi project là **một repo riêng, chạy độc lập** như "cha" của nó (chủ shop chốt
18/12: không gom vào một repo tổng):

```
GTest/          repo riêng  - UI cho _Tests (đã tạo private + push 18/12)
  Services/     ProcessRunner (pwsh/powershell, timeout, cancel, stream), AppSettings, Strings
  ViewModels/   MainViewModel (tab chạy + cài đặt)
  Views/        MainWindow.axaml
GBuild/         repo riêng  - UI cho _Build (repo tạo 19/12, đổi tên từ gbuild-ui; chờ scaffold)
GSync/          repo riêng  - UI cho _Sync (repo tạo 19/12, README hàng đợi)
GToolchain/     repo riêng  - app gộp, tham chiếu 3 project trên (repo tạo 19/12, README hàng đợi)
```

Ba app lẻ tự chứa mọi thứ chúng cần; `GToolchain` chỉ là shell gộp qua project/NuGet
reference, không viết lại logic. Component dùng chung (log view, config form, status card)
nằm trong từng repo con, tách thành package khi thật sự cần - đúng nguyên tắc độc lập
của bộ ba engine.

**Phases:**
1. Scaffold Avalonia + ProcessRunner + một màn hình chạy `gtest -SelfTest` trên Windows.
2. Thêm 2 màn hình `_Build`/`_Sync` (chạy SelfTest, xem config, stream log).
3. Xuất installer Windows; CI dựng ma trận 3 OS.
4. Đánh giá UX với chủ shop rồi mới mở rộng (mua hàng/khác).

**Tiêu chí nghiệm thu giai đoạn 1:** mở app trên Windows, bấm SelfTest mỗi tool, thấy log
sống và exit code; đóng app không để process treo; build ra file cài được.

## 4. Việc làm ngay trong phiên này

- Chốt tên 4 project và cấu trúc dùng chung (§3), ghi vào tài liệu này.
- Kế hoạch này được commit vào repo `sonvudev-store` (docs) để máy nào cũng đọc được.
- GTest đã thành repo riêng `vutrungson94-stack/GTest` (private) tại máy: `G:\TRUNG SON\backup\GTest`.
  UI 2 tab (chạy kiểm thử + cài đặt), ProcessRunner, CI riêng ubuntu/windows, README bàn giao.
- Engine C# bước đầu (`Engine/`): nhận diện 8 loại project + parser output 7 họ runner + 22 test xunit.
- Đã xong mục tóm tắt đa repo cho `_Sync` (commit `57b154d` trong repo _Sync).
- Việc code kế tiếp: nối UI GTest vào engine C#, rồi scaffold `GBuild`/`GSync`/`GToolchain` mỗi cái
  một repo riêng (xem README của GTest mục "Việc tiếp theo").
- Cập nhật 19/12/2026 — đủ 4 repo private trên GitHub và khớp máy (21/21 repo GitHub ↔ máy):
  `GBuild` là tên mới của repo `gbuild-ui` (đổi tên 19/12, giữ skeleton Avalonia `a4544a5` để sau
  dùng làm vỏ UI `_Build`); `GSync` (`e9c8be4`) và `GToolchain` (`27a15c8`) đã tạo kèm README giữ chỗ,
  **chưa scaffold code**. Thứ tự chủ shop chốt 19/12: **làm GTest trước** (nối UI vào engine C#),
  xong mới tới `GBuild`, `GSync`, `GToolchain` — 3 repo này đang trong hàng đợi.
- Cập nhật 20/12/2026 — GTest: engine C# native hoàn tất (toàn bộ chức năng `_Tests` cộng
  MkTest/Tester), UI 4 tab (Chạy kiểm thử với hàng đợi project/file chạy song song, Cài đặt
  cuộn được kèm checkbox chế độ và OTLP endpoint/token do khách tự cấu hình, Hướng dẫn cấu
  hình OTel, Giới thiệu/bản quyền), i18n đủ 7 locale kể cả About/Help, 92 test xunit và
  self-test 7 gate PASS, CI ubuntu/windows xanh. Việc còn lại của GTest: test UI
  (Avalonia.Headless) và đóng gói installer (Velopack; ký số vẫn hoãn theo §1).
  `GBuild`/`GSync`/`GToolchain` vẫn chờ scaffold theo thứ tự đã chốt — thuộc nhóm
  `expansion:toolchain-*` cần chủ shop duyệt trước khi bán riêng. **Chốt 22/12: chỉ bán bản UI (GTest, GBuild, GSync, GToolchain), không bán bản CLI `_Tests`/`_Build`/`_Sync`.**
- Cập nhật 21/12/2026 — GTest mở rộng theo `GTest/docs/ROADMAP.md`: đọc report có sẵn
  JUnit/TRX/NUnit (`-ReportFile`, nút Nhập report ở tab Công cụ; 120 test), gộp coverage
  nhiều shard thành `coverage-merged.xml` (123 test), chạy theo shard `-Shard n/m` cho
  workspace lớn (135 test), quarantine flake tự động nối `flake-ledger.json` (139 test),
  watch mode chạy lại khi file đổi (142 test), allowlist plugin theo SHA-256 (147 test),
  plugin SDK NuGet + template (156), cache theo hash (168), diff trực quan (160),
  trình soạn config (161), toast (162), test headless mọi tab (163), test selection (178),
  nhiều cửa sổ + plugin host (182), sửa SDK locator/NodeI18n/cmd (186 test).
  sinh changelog từ git log (152 test) và plugin SDK dạng NuGet + template `dotnet new` (156 test).
  `GSync`/`GToolchain` đã có repo private
  giữ chỗ từ 19/12 (README hàng đợi); `GBuild` đã dọn sạch working tree bằng `.gitignore`.
- Cập nhật 22/12/2026 — GTest 224 test, SelfTest 7 gate PASS, CI xanh: thêm
  `-WriteBaseline` (đo envelope hygiene và ghi vào chính repo đích, raise-only, nút ở tab
  Công cụ), sửa xanh giả Pester (container fail hoặc 0 test không còn exit 0), và chạy
  dogfood lại toàn thư mục backup: **8 PASS, 5 SKIP, 0 FAIL** (trước đó 8 project FAIL).
  Đã ghi baseline hygiene cho BAOS_BCTC/BAOS_CheckExcel/GBuild/PC-Cleanup/
  DotnetSdkPortableUpdater/TrueCapacityTester; sửa thông điệp lỗi `-Schedule` và workflow
  CI hỏng của DotnetSdkPortableUpdater; `_Build` xanh qua GTest (secret-scan ignore hẹp,
  CAR cũ lưu trữ). Bản cập nhật `dotnet-sdk-portable-updater` đã được chủ shop duyệt phát
  hành lại lên R2/Supabase.
