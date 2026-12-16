# Change plan — 2026-12-16 — Đính chính blog 3 edition RAMCleaner

## task
Thay ảnh blog RAMCleaner bằng 9 ảnh chụp đúng từng edition (Personal/Early Bird/Business), thêm bảng so sánh tính năng vào cả 3 bài, và sửa 2 câu mô tả sai tính năng.

## scope / risk tier
**T1 — shipped content + static media, không đổi runtime/routing/payment/i18n schema.**

- `public/img/ramcleaner/RCP1.webp`…`RCP3.webp`, `RCE1.webp`…`RCE3.webp`, `RCB1.webp`…`RCB3.webp` — 9 ảnh nén từ `RAMCleaner/images/` (640px, WebP q80).
- `public/img/ramcleaner/RC1.jpg`…`RC4.jpg` — xoá (trở thành orphan sau khi thay figure).
- `src/blog-posts/tang-toc-han-ram.json` (Personal) — `contentVi`/`contentEn`: thay 4 figure cũ bằng 3 figure RCP; thêm bảng so sánh; sửa câu Aggressive sai. `contentDe`: thêm bảng so sánh.
- `src/blog-posts/ramcleaner-earlybird.json` — `contentVi`/`contentEn`: thêm 3 figure RCE + bảng; sửa câu InstallTask sai.
- `src/blog-posts/ramcleaner-business.json` — `contentVi`/`contentEn`: thêm 3 figure RCB + bảng.
- `docs/CHANGE-PLAN-2026-12-16-RAMCLEANER-BLOG-EDITIONS.md` — plan này.

> WORKFLOW.md §0 ("hơn 5 file = dừng xin duyệt"): chủ shop đã yêu cầu rõ 3 blog + toàn bộ ảnh mới trong cùng một yêu cầu, nên đây là phạm vi được duyệt sẵn, không mở rộng sang file khác.

## why
Chủ shop báo 3 bản chạy "đều đầy đủ chức năng". Kiểm chứng (xem `docs/CHANGE-PLAN-2026-12-16-RAMCLEANER-EDITIONS.md`) cho thấy 3 bản KHÁC nhau thật:

| Tính năng | Personal | Early Bird | Business |
|---|---|---|---|
| Dọn RAM Quick/Full/Trim/Purge | Có | Có | Có |
| Aggressive | Từ chối | Có | Có |
| Báo cáo HTML/CSV (-Mode Report) | Từ chối | Từ chối | Có |
| Tác vụ lên lịch (-InstallTask) | Từ chối | Từ chối | Có |

Blog hiện tại có 2 sai sự thật: Personal bảo "Aggressive cần Admin/root" (thực tế bị từ chối), Early Bird bảo "cài đặt InstallTask" (chỉ Business có). Ảnh blog Personal còn dùng 4 ảnh chụp chung, không thể hiện dòng `Edition :` và nhãn `[requires Business edition]`.

## invariants_checked
- `shipped content`: ảnh + blog nằm trong `public/` và `src/`, đúng quy tắc `AGENTS.md §4` (không cho vào `data/`).
- `artifact:budget`: xoá 4 JPG (~263 KiB) rồi thêm 9 WebP (~220 KiB) → tổng shipped giảm; chạy `npm run artifact:budget` (baseline 6474/6570 KiB).
- `case`: đường dẫn ảnh khớp hoa/thường trên filesystem.
- `font-coverage`: chỉ dùng chữ cái có trong 2 subset; không dùng glyph ✅/❌ (dùng "Có/Từ chối", "Yes/Refused").
- `i18n`: giữ nguyên khoá locale, thêm nội dung vào `contentVi`/`contentEn` (+ `contentDe` của bài Personal); không đổi `title`/`description`/`slug`/`relatedProductSlug`.
- `money`: không đổi giá, không phát hành sản phẩm, không đụng `data/products.json`.
- `ads`: bài blog đã thuộc diện được phép (guide sản phẩm trả phí — kiểm tra cổng ads cũ u/0), không đổi cổng quảng cáo.

## tests
- existing: `test/blog.test.js` (26 test baseline PASS), `npm run audit`, `npm run case`, `npm run lint`, `npm run workflow`, `npm run artifact:budget`.
- added: không thêm test mới — nội dung tĩnh đã có test cấu trúc blog; kiểm chứng bằng script một lần (đếm figure/table, kiểm tra đường dẫn ảnh tồn tại) rồi xoá script.
- changed: none.
- Full `npm test` + `npm run build` chạy **một lần** trên cây cuối trước push.

## risk
- `wrong_behavior`: ảnh sai edition → kiểm chứng bằng cách mở 9 ảnh nguồn (dòng `Edition :` + nhãn `[requires Business edition]`) và đối chiếu caption.
- `budget_fail`: ảnh quá nặng → WebP 640px q80 + xoá ảnh cũ; `npm run artifact:budget` phải PASS.
- `broken_image`: tên file/sai đường dẫn → `npm run case` + script kiểm tra tồn tại + smoke live sau deploy.

## follow-up cùng ngày (2026-12-16, sau phản hồi chủ shop)
- **Bảng "Chọn gói" mâu thuẫn**: Early Bird ghi "đầy đủ tính năng như Personal" nhưng theo ma trận `Editions.cs` Early Bird = Personal + Aggressive, và giá 199k < 299k. Đã sửa ghi chú 3 locale (Vi/En/De) mô tả đúng khác biệt; **giá giữ nguyên** (thang giá là quyết định của chủ shop).
- **Hướng dẫn tác vụ lên lịch cho cả 2 loại**: thêm mục "Cài tác vụ lên lịch: 2 cách (RunAs)" vào blog Business (Vi/En), ghi rõ `-InstallTask -Minutes n -RunAs SYSTEM` (cần Administrator, LogonType ServiceAccount, chạy khi không ai đăng nhập) và `-RunAs CurrentUser` (không cần Admin, InteractiveToken, chỉ khi user đăng nhập), tham số, lệnh `schtasks /Query`, `-UninstallTask`, chế độ Silent/Aggressive, và Linux/macOS. Sửa câu "mỗi tuần một lần" vì chu kỳ bị kẹp 5–720 phút.
- **Chống tái phát chữ ngoại lẫn vào ngôn ngữ khác**: `test/foreign-script.test.js` quét blog posts, `public/locales/*.json` và `src/ai-summaries.json`: Han chỉ được ở ja/zh-CN, kana chỉ ja, Hangul không bao giờ; có negative control với đúng chuỗi "菜单" từng lọt và positive control cho "日本語のメニュー"/"中文菜单". Rà toàn repo: không còn chỗ nào lẫn script sai (các HIT còn lại đều nằm trong field ja/zh-CN hoặc tên ngôn ngữ trong selector, hợp lệ).
- Gate sau follow-up: `foreign-script.test.js` 4/4, `blog.test.js` 26/26, full suite + build xanh.

## verified
- Baseline (cây `f9317933`): `artifact:budget` 6474/6570 KiB, `blog.test.js` 26/26, `audit`/`case`/`lint`/`workflow` PASS.
- 9 ảnh nguồn `RCP1-3`/`RCE1-3`/`RCB1-3` (1085×1032) resize 640×609 WebP q80 → 8–36 KB/ảnh, tổng 239,3 KiB; xoá 4 JPG cũ 262,8 KiB; `artifact:budget` 6458,8/6570 KiB PASS.
- Mỗi blog có đúng 3 figure + bảng so sánh 5 dòng (thêm dòng "Tự ghi báo cáo sau mỗi lần chạy" và ghi rõ `-Mode Report` là lệnh CLI, không có trong menu Quick Select — kiểm chứng bằng `Config.cs` `ApplyEditionProfile` Business `Reporting/Enabled=true` và chạy thử `RamCleaner.exe -Mode Report` ghi `Reports\RamCleaner-report-*.html` + `RamCleaner-history.csv`).
- Sửa 3 câu sai sự thật: Personal VI/EN/DE (Aggressive không phải "cần Admin" mà bị từ chối), Early Bird VI/EN (InstallTask chỉ có trên Business).
- Gates cây cuối: `blog.test.js` 26/26, `npm test` 162 file xanh, `lint`/`audit`/`case`/`workflow`/`artifact:budget` PASS, `npm run build` PASS (297 deploy files).
- Deploy commit `68e5c66f` lên Render/Fly xong + purge cache. Apex smoke: 3 blog `/blog/tang-toc-han-ram`, `/blog/ramcleaner-earlybird`, `/blog/ramcleaner-business` đều 200, mỗi bài chứa đúng 3 đường dẫn `.webp` của edition mình, có bảng so sánh và dòng "Tự ghi báo cáo sau mỗi lần chạy".
- 5 ảnh đầu trả 404 từ origin `gcp.sonvudev.com` do lag deploy đã biết; sau khi job `deploy-gcp` của checks run `49767409989` xong → cả 9 ảnh `RCP1-3`/`RCE1-3`/`RCB1-3` trả 200 `image/webp` trên apex. Checks run `completed/success`.
