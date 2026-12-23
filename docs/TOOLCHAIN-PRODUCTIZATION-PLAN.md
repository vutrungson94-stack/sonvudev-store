# TOOLCHAIN-PRODUCTIZATION-PLAN — bán _Tests / _Build / _Sync (để sẵn, làm lúc rảnh)

> Kế hoạch đỗ (parked) theo quyết định chủ shop 2026-12-11. Việc hiện tại vẫn là
> các kế hoạch trong `docs/AUTONOMOUS-GROWTH-PLAN.md`; kế hoạch này chỉ được
> kéo việc xuống khi rảnh. Trạng thái từng mục được đánh dấu **[xong]** /
> **[chưa]** / **[đang]** và có thể quay lại **[chưa]** khi thực tế xấu đi —
> việc nào có tín hiệu đo được thì `scripts/growth-operator.mjs` tự thêm/bớt.

## Quyết định gốc (không đổi nếu không có quyết định mới của chủ shop)

1. Ba hệ thống **độc lập hoàn toàn**: repo riêng, chạy riêng, không phụ thuộc
   cứng vào nhau. Bundle chỉ là installer đóng gói cả ba + ví dụ chuỗi
   `_Tests → _Build → _Sync`, không gộp code.
2. Bán **từng bản riêng lẻ** và **một bản kết hợp cả ba**.
3. Sản phẩm bán cho khách có **giao diện người dùng** để không lộ source;
   chạy **đa nền tảng** (Windows / macOS / Linux).
4. Trình tự bắt buộc: **ổn định bản CLI hiện có trước** → khi ổn định và không
   còn khả năng mở rộng hợp lý nữa mới **chuyển code sang project UI tương
   đương** → đóng gói → bán trên SonVuDev (`npm run product:publish`).

## Giai đoạn 0 — Ổn định bản CLI (làm trước, đan xen việc hiện tại)

- [x] `_Tests` hygiene đo được trên consumer JS thật (fix crash hàm tên `Count`, 2026-12-11, commit `9e52246`).
- [x] `_Tests` secret-scan tôn trọng `.gitignore` + hợp nhất ignore cục bộ của project (2026-12-11).
- [x] `_Tests` sửa Node adapter parser: 3 test đỏ baseline có sẵn đã xanh — nguyên nhân là encoding (ký tự `ℹ` UTF-8 của Node bị codepage CP437 decode sai thành mojibake, parser không khớp), vá ở parser tolerant + capture ép UTF-8; SelfTest 7/7 PASS, suite 178 pass/0 fail (2026-12-11).
- [x] Cả 3 repo: gate tự kiểm xanh trên **máy sạch** và có CI Linux/macOS thật (không chỉ Windows) — tiêu chí "đa nền tảng" đo bằng CI, không bằng lời nói. Bằng chứng 2026-12-11: `_Tests` CI gates xanh cả 3 OS gồm `macos-latest` (run 48768590099; suite vẫn ubuntu/windows vì phút macOS billing 10x trên repo private); `_Build` CI đã có Linux/macOS/ARM từ trước; `_Sync` CI có Linux/macOS/PS5.1/container.
- [ ] Cả 3 repo: LICENSE rõ ràng + version (semver) + CHANGELOG + README bán hàng (tính năng, không lộ nội bộ vận hành). Cập nhật 2026-12-11: `_Tests` đã thêm LICENSE (MIT, mirror bộ ba) + CHANGELOG (commit 3dc93f9, CI xanh); `_Sync` LICENSE đã có từ aceb7fb và vừa thêm CHANGELOG (module 6.0.0, tách bạch config schema 2.1.0); `_Build` CHANGELOG đã backfill mục Unreleased từ git history (23580e3, 148 commits kể từ 0.1.4). Còn thiếu: README bán hàng riêng cho từng bản khi sang giai đoạn UI. Cập nhật tối 11/12: `_Tests` đã khai báo version semver `1.0.0` trong `gtest.config.json` (schema + consumed-key + banner `-Help` + test hồi quy, commit c06f9b6 — trường `plugins.minVersion` 0.0.0 là ngưỡng tương thích plugin, giữ nguyên không dùng làm version sản phẩm).
- [x] Dọn TODO/FIXME trong code shipped của từng repo (ghi nhận danh sách theo từng repo khi đánh giá). Rà soát 11/12: `_Tests` 0, `_Build` 0 trong code shipped; `_Sync` còn 1 TODO thật duy nhất (`Enterprise/Adapters/LicensingProvider.psm1`: remote license validation — việc tính năng cần thiết kế endpoint, không phải nợ dọn dẹp) và các chuỗi của chính budget gate.
- [ ] `_Build`: xử lý nhiễu đã ghi nhận (OTLP push fail, drift cảnh báo thời gian bước, ký artifact khi không có signtool) — việc `expansion:toolchain-build`. Đánh giá 2026-12-11: trưởng thành nhất trong ba tool — LICENSE MIT sẵn, version 12.0.0, CI thật trên Linux/macOS/ARM + PS 5.1, 127 test scope/1.778 test, coverage floor 57% đo thật, gần như không nợ TODO. Cập nhật 2026-12-11: README badge đã trỏ đúng repo từ commit 693e6d9 (bản cũ ghi `your-org/your-repo` đã sửa), CHANGELOG đã backfill mục Unreleased từ git history (23580e3). Còn thiếu để bán: standalone bundle generator có sẵn nhưng đang tắt (chưa phát hành bundle nào), chưa có installer/ký CA (chỉ self-signed fallback). Cập nhật 2026-12-11 (smoke trên bản copy cách ly, config thật giữ nguyên): bundle sinh được 129 file/5,44 MB kèm SBOM, chạy một mình trong thư mục trống `[SELFTEST] PASS` (102 scripts, 14 plugins, manifest verified); trạng thái tổng thể còn Failed ở provenance vì thiếu env `GBUILD_GITHUB_REPO` lúc sinh local (CI đặt env này là đủ). Smoke cũng phát hiện đường pipeline trần hỏng sẵn từ trước ở RegisterPlugins (đã sửa một phần bằng GetNewClosure cho retry action, _Build 11f9022) và defect tiếp theo ở ScanProject (`$State` null, issue _Build#1) — cả hai đã ghi nhãn caught-defect. Cập nhật cùng ngày: chuỗi defect đường trần đã sửa trọn (YAML task dispatch theo bề mặt tham số + nạp module on-demand + chuyển file mẫu vào Docs/examples, _Build 63ff197/13dbe64/024efa4/6403810; pipeline YAML cách ly hoàn thành exit 0, issue _Build#1 đã đóng). Standalone bundle sinh lại bằng code đã sửa đạt **Status=OK toàn phần** khi có env provenance (129 file, SBOM + Provenance Generated, bundle chạy một mình `[SELFTEST] PASS`) — config shipped vẫn giữ `enabled=false` chờ quyết định bật chính thức kèm wiring env trên CI.
- [ ] `_Sync`: đánh giá mức sẵn sàng đóng gói standalone/installer — việc `expansion:toolchain-sync`. Đánh giá 2026-12-11: CLI trưởng thành (68 file test, CI Linux/macOS/PS5.1/container, ~21,6k LOC shipped, cây sạch 187 commit). Cập nhật 2026-12-11: file LICENSE MIT đã có từ aceb7fb (bản đánh giá cũ ghi chưa có là sai thời điểm), CHANGELOG đã thêm (568fe8d) và ghi rõ version module 6.0.0 (`Sync.psd1`) tách bạch với config schema 2.1.0 (`gsync.config.json`) — hai dòng version không gộp. Còn thiếu: đóng gói standalone/installer + ký số, mặc định cứng tên sibling ở 2 step báo cáo + config (ghi đè được), và repo chưa có `AGENTS.md` riêng — đã tạo ngày 11/12/2026 (30b476e) theo mẫu _Tests/_Build. Đây là danh sách việc giai đoạn 0 của riêng _Sync. Cập nhật 2026-12-11 (sau đó): mặc định sibling đã chuẩn hoá cả ở hai step lẫn config của chính _Sync (`../../` → `../SonVuDev-Upload`, _Sync b3f075d + 959847d); đánh giá standalone thành văn bản ở `_Sync/Docs/STANDALONE-ASSESSMENT.md` với bằng chứng copy cách ly chạy `[SELFTEST] PASSED` — phân phối dạng thư mục/zip là đủ cho giai đoạn này, installer + ký số hoãn tới giai đoạn đóng gói (chứng chỉ là chi phí chủ shop quyết).

**Tiêu chí qua giai đoạn 0 (đo được):** ba repo đều có selftest xanh trên Windows
và CI Linux/macOS; không còn test đỏ baseline; chạy thử trên máy sạch (chỉ cài
đúng một tool) thành công.

## Giai đoạn 1 — Đóng băng tính năng & chứng minh độc lập

- [x] Mỗi tool chạy độc lập hoàn toàn (kiểm chứng bằng máy sạch không có hai tool kia). Bằng chứng 2026-12-11: `_Sync` copy nguyên thư mục sang thư mục trống chạy `[SELFTEST] PASSED`; `_Build` standalone bundle chạy một mình `[SELFTEST] PASS` (102 scripts, 14 plugins); `_Tests` copy một mình SelfTest PASS 179/179 với điều kiện thư mục đích tên `_Tests` (baseline của harness keyed theo tên thư mục — đúng thiết kế đã ghi trong `_Tests/AGENTS.md` §4).
- [ ] Đóng băng tính năng engine: từ đây chỉ sửa lỗi, không thêm tính năng — tín hiệu "khả năng mở rộng đã hết" để mở giai đoạn UI. (Quyết định đóng băng thuộc chủ shop — các sửa chữa defect ở giai đoạn 0 như chuỗi pipeline trần của _Build thuộc loại sửa lỗi, không phải tính năng mới.)
- [ ] Bảng giá đề xuất từng bản + bundle (chủ shop duyệt mới niêm yết). ~~Nháp đề xuất 12/12/2026: mỗi CLI đơn lẻ 49 USD, bundle cả ba 149 USD, hỗ trợ 19 USD/năm.~~ **Quyết định 22/12/2026 của chủ shop: KHÔNG bán bản CLI `_Tests`/`_Build`/`_Sync` — chỉ bán bản UI: GTest, GBuild, GSync, GToolchain.** Nháp giá CLI ở trên không còn áp dụng; bảng giá sẽ lập cho 4 bản UI khi chúng sẵn sàng (hiện chỉ GTest đã có UI; GBuild/GSync/GToolchain còn giữ chỗ). Hỗ trợ/nâng cấp và ký số vẫn chờ quyết định chi phí.
  **GTest đã niêm yết 22/12/2026 (chủ shop duyệt):** dùng thử 30 ngày miễn phí; Cá nhân 49k/1 tháng, 129k/3 tháng, 239k/6 tháng, 399k/12 tháng; Doanh nghiệp Full (nhiều máy trong LAN) 129k/1 tháng, 349k/3 tháng, 649k/6 tháng, 1.099k/12 tháng. Hết hạn phải mua gia hạn.
  **Cập nhật 23/12/2026 (chủ shop duyệt ma trận 2 trục):** niêm yết thêm Cá nhân Full (Full + 1 máy) 89k/229k/429k/719k và Doanh nghiệp (Core + nhiều máy) 79k/209k/389k/659k cho 1/3/6/12 tháng; tổng 17 SKU GTest live. Chi tiết: `docs/GTEST-PRICING-PROPOSAL-2026-12-23.md`. Mọi ô đều không cần Admin/LAN.
- [ ] **Nguyên tắc cài đặt của mọi sản phẩm trên shop SonVuDev (chủ shop chốt 23/12): cài đặt và dùng ở chế độ cơ bản KHÔNG cần quyền Admin**, chạy được trên tài khoản thường, không phụ thuộc LAN/AD hay mạng cố định; nếu một chế độ nâng cao nào đó cần Admin thì phải là tuỳ chọn tách rõ, không phải điều kiện để cài hoặc dùng cơ bản. Áp dụng cho cả 4 bản UI khi đóng gói, kiểm chứng bằng thử nghiệm trên tài khoản thường trước khi phát hành.
- [ ] **Ma trận license 2 trục độc lập (chủ shop chốt 23/12):** tách *tập tính năng* (`Core`/`Full`) khỏi *phạm vi máy* (`1 máy`/`nhiều máy`) — doanh nghiệp nhiều máy có thể chỉ mua `Core`, cá nhân tự mua trên máy công ty mang về nhà có thể mua `Full + 1 máy` mà không cần LAN hay Admin. Không gộp hai trục vào một nhãn "Công ty"; thêm SKU/phạm vi mới chỉ khi chủ shop duyệt giá. Hiện GTest mới phủ 3/4 ô (xem `GTest/docs/ROADMAP.md`).
- [ ] **Quy tắc bắt buộc cho mọi sản phẩm có license (chủ shop chốt 23/12): khoá cả tính năng theo key, không chỉ hạn/số máy.** Tham chiếu `RAMCleaner/src/Editions.cs`: một bảng SKU → tập tính năng duy nhất trong code, mọi gate gọi bảng đó, fail-closed về bản thấp nhất khi thiếu/hỏng key, test âm tính chứng minh bản thấp bị từ chối tính năng bản cao. Áp dụng cho GTest, GBuild, GSync, GToolchain **ngay từ khi thiết kế edition**, không để đến lúc đã bán mới vá. Với GTest hiện tại (9 SKU dùng chung một gói cài, key mới chỉ khoá hạn + số máy) cần chủ shop duyệt danh mục tính năng Công ty rồi mới sửa app/build lại/cập nhật gói đang bán — xem `GTest/docs/ROADMAP.md` và `wakeup/LESSONS.md`.

## Giai đoạn 2 — Project UI tương đương (quyết định UI-1 lúc bắt đầu)

- [ ] Chọn khung UI: ứng viên mặc định **Avalonia (.NET)** vì `_Build` đã có plugin Avalonia và engine giữ nguyên được; phương án thay thế Tauri/web-local chỉ xét khi có lý do đo được (kích thước đóng gói, ký số).
- [ ] UI là **vỏ mỏng** gọi engine CLI hiện tại — không viết lại logic vào UI. Project UI là repo con mới, engine không bị sửa vì UI.
- [ ] Source engine không shipped kèm bản bán; bản bán là binary đã đóng gói (và, khi có ký số, đã ký).

## Giai đoạn 3 — Đóng gói & ký

- [ ] Đóng gói một file chạy ngay (self-contained) cho từng nền tảng; bundle = cả ba + ví dụ + tài liệu.
- [ ] Code-signing: quyết định mua chứng chỉ thuộc chủ shop (chi phí) — ghi vào bảng giá.

## Giai đoạn 4 — Niêm yết trên SonVuDev

- [ ] Từng sản phẩm qua `npm run product:publish` (file + SHA-256 + Supabase parity như quy trình hiện hành).
- [ ] Trang sản phẩm đủ VI/EN + ảnh 1200×1200 (tự sinh bằng `scripts/make-product-images.mjs`) + merchant feed đúng quy cách GMC.
- [ ] Bundle niêm yết như sản phẩm riêng; trang bán lẻ từng tool trỏ sang bundle để upsell.

## Nhịp làm việc

Theo lịch chủ shop (múi giờ ICT): làm ở công ty thứ 7→thứ 6 (thứ 7 có lúc nghỉ),
ở nhà bằng máy nhà lúc mở máy. Hệ thống cron của growth-operator chạy 01:00 ICT
hằng ngày trên GitHub Actions — **không phụ thuộc máy nhà bật hay tắt**; mail báo
tiến độ chỉ gửi khi có P0, khi kế hoạch thay đổi, hoặc khi chạy thủ công.
Việc của kế hoạch này nằm ở `expansion:toolchain-tests/build/sync` trong issue
growth-operator, làm lúc rảnh theo thứ tự tests → build → sync.
