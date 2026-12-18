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
| 1 | `probe` | `_Tests` | **SonVuDev Probe** | Chạy test, đọc kết quả, coverage, self-test |
| 2 | `forge` | `_Build` | **SonVuDev Forge** | Build, cache, SBOM/security, log pipeline |
| 3 | `relay` | `_Sync` | **SonVuDev Relay** | Đồng bộ đa repo, trạng thái, config |
| 4 | `suite` | cả 3 | **SonVuDev Suite** | Một app gộp 3 module, điều hướng giữa Probe/Forge/Relay |

Tên chung là từ đơn tiếng Anh ngắn, đọc là hiểu: Probe (dò/kiểm tra), Forge (rèn/tạo bản dựng),
Relay (chuyển tiếp đồng bộ), Suite (bộ phần mềm - hiểu ngay khi đứng một mình). 3 app lẻ dùng chung thư viện UI + Engine;
Suite chỉ là shell gộp, không viết lại logic.

```
SonVuDev-Toolchain/
  src/Engine            ProcessRunner (pwsh/powershell, timeout, cancel, stream)
  src/Ui                component dùng chung (log view, config form, status card)
  apps/probe            UI cho _Tests
  apps/forge            UI cho _Build
  apps/relay            UI cho _Sync
  apps/suite            shell gộp 3 app
  tests/                unit test view-model + parser output
```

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
- Đã scaffold `apps/probe` (Avalonia 12 + ProcessRunner + màn hình chạy `gtest -SelfTest`) tại
  `G:\TRUNG SON\backup\SonVuDev-Toolchain`; build 0 warning / 0 error.
- Việc code kế tiếp: tóm tắt đa repo cho `_Sync`.
