# Change plan — 2026-12-16 — Ảnh RAMCleaner trong blog + đối chiếu AI-SEO

## task
Đưa 4 ảnh chụp giao diện thật từ `RAMCleaner/images/` vào bài blog `tang-toc-han-ram` (VI/EN) và làm rõ trạng thái của luồng AI-SEO.

## scope
- `public/img/ramcleaner/RC1.jpg` … `RC4.jpg` — ảnh từ repo `RAMCleaner` (4 GIF gốc ~1,16 MB), resize về 640px + JPEG quality 75 (~269 KB tổng) để artifact budget PASS; ảnh tĩnh vẫn đọc rõ chữ console.
- `src/blog-posts/tang-toc-han-ram.json` — 4 figure (menu Quick Select, kết quả Full cleanup, Purge Operations, thông báo tính năng Business) và FAQ “RAMCleaner Personal có tác dụng dọn RAM máy tính không?” (VI/EN), cập nhật `modified`.

## why
Bài blog RAMCleaner trước đây không có ảnh chụp thật; 4 GIF của chủ shop cho thấy rõ menu, kết quả dọn và ranh giới giữa Personal/Business. Câu hỏi “dọn RAM máy tính” là truy vấn tìm kiếm tại chỗ duy nhất được ghi lại (1 hit) và cũng nằm trong đề xuất AI của báo cáo `seo-demand` 10/12 — đã được duyệt thủ công ở đây, không tự động áp dụng.

## invariants_checked
- `i18n`: VI/EN cùng số ảnh/caption; các locale khác giữ nội dung cũ.
- `content`: ảnh nội bộ `/img/ramcleaner/*`, không script, không request ngoài; không đổi giá/sản phẩm.
- `no-auto-publish`: AI-SEO chỉ tạo báo cáo artifact cho người duyệt; bài này là quyết định biên tập của phiên hiện tại.

## AI-SEO — kết quả kiểm tra
- Render có `GEMINI_API_KEY` (tồn tại, độ dài 53) và `GEMINI_MODEL=gemini-flash-latest`; workflow `seo demand report` active, cron ngày 1 lúc 03:00 UTC.
- Run `48505120718` (10/12) **chạy `--ai` thành công**: Gemini trả 3 đề xuất title/meta/FAQ cho `ramcleaner-personal` và `ramcleaner-business` trong artifact. Vậy luồng AI không hỏng — chỉ là chưa có ai áp đề xuất vào nội dung nên không thấy thay đổi trên web.
- Chạy locally với key Render: phần AI bị `The operation was aborted due to timeout` — do mạng máy công ty, không phải lỗi code (CI xanh). Report nền tảng vẫn chạy (`1 truy vấn: dọn ram máy tính`).
- AI summary trên trang sản phẩm là nội dung tĩnh từ `src/ai-summaries.json` (hiện có 10 entry), không phải Gemini gọi live — đúng thiết kế `test/ai-summary.test.js`.

## tests
- existing: lint, audit, case, blog, blog-and-ai-i18n, full suite, build.
- added: không thêm test code; bằng chứng là ảnh trả 200 và render blog chứa 4 figure.

## risk
- `wrong_behavior`: ảnh thiếu trên apex do origin GCP lag → kiểm chứng `X-SVD-Origin` và job `deploy-gcp` (bài học 15/12).
- `wrong_behavior`:caption sai về phiên bản → ảnh chụp đúng Personal; RC4 nói rõ Business từ chối tác vụ lập lịch.

## verified
- targeted 31/31, lint 334, audit 36/0, case 524.
- (cập nhật sau deploy) blog `/blog/tang-toc-han-ram` chứa 4 ảnh `/img/ramcleaner/RC1.jpg`…`RC4.jpg`; cả 4 trả 200 trên `sonvudev.com` (Fly/Render/GCP).
- Commit `a51586d9` ban đầu bị CI đỏ ở `artifact:budget` (shipped assets 7329,8 KiB > 6570 KiB). Đã convert GIF → JPEG 640px/quality75 (tổng ~269 KB) trong commit `f3d8a1a5`; `npm run artifact:budget` PASS (shipped 6474 KiB).
