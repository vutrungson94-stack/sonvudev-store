# Change plan — 2026-12-17 — Áp 9 ảnh RAMCleaner 2.1.0 của chủ shop lên 3 blog

```yaml
task: "Thay ảnh blog RAMCleaner bằng 9 ảnh 2.1.0 chủ shop chụp trong RAMCleaner/images/, đúng từng edition"
tier: "T2 (content/data đã ship) — owner yêu cầu trực tiếp ngày 17/12; vượt ngưỡng >5 file của WORKFLOW §0.3 có phê duyệt của chủ shop"
scope:
  - file: public/img/ramcleaner/{RCP1,RCP2,RCP3,RCE1,RCE2,RCE3,RCB1,RCB2,RCB3}.webp
    region: "9 ảnh mới nén WebP từ JPG gốc 960x1032 trong G:\\TRUNG SON\\backup\\RAMCleaner\\images"
  - file: src/blog-posts/tang-toc-han-ram.json
    region: "chèn lại figure RCP1 (trước RCP2) + RCP3 (sau RCP2) ở contentVi/contentEn; sửa alt/caption RCP2 (182 MB)"
  - file: src/blog-posts/ramcleaner-earlybird.json
    region: "chèn lại figure RCE1+RCE2 trước RCE3 ở contentVi/contentEn"
  - file: src/blog-posts/ramcleaner-business.json
    region: "giữ 3 figure RCB1-RCB3; sửa alt/caption RCB2 (thay Purge Operations bằng Disk Cleanup Settings)"
why: |
  Sau khi đảo ma trận edition 2.1.0 (commit 4b6987be), 4 ảnh menu/kết quả sai đã bị gỡ
  nên blog Personal và Early Bird chỉ còn 1 ảnh, và caption RCB2 mô tả màn hình
  Purge cũ không còn khớp ảnh mới. Chủ shop đã chụp lại đủ 9 ảnh 2.1.0 và yêu cầu
  áp vào blog cho từng loại.
invariants_checked:
  routing: "không đụng route/link; chỉ thêm <figure> nội bộ /img/ramcleaner/*.webp đã có sẵn trong artifact"
  i18n: "chỉ sửa contentVi/contentEn (DE/ES/FR/JA/zh-CN của 3 blog vốn không có figure); giữ nguyên các ngôn ngữ khác"
  shipped-content: "ảnh nằm trong public/ (được đóng gói), blog trong src/blog-posts/ — đúng AGENTS.md shipped content vs runtime data"
  artifact-budget: "WebP 640px, cắt vùng trống; mục tiêu vẫn PASS dưới 6570 KiB (baseline 6347.2 KiB) và pooled blog media <=230 KB/post"
  foreign-script: "caption tiếng Việt mới phải qua test/foreign-script.test.js (bài học chữ Hán trong caption)"
tests:
  existing: "test/blog.test.js + test/foreign-script.test.js (baseline 30/30 PASS tại 4b6987be)"
  added: "none — không đổi logic, chỉ đổi ảnh + caption"
  changed: "none"
risk:
  wrong_behavior: "ảnh sai edition (vd RCE2 vào blog Personal) hoặc caption lệch ma trận — soát bằng mắt từng ảnh trước khi nén"
  detection: "đọc trực tiếp 9 JPG: RCP1 menu Personal mở Aggressive; RCP3 Select 3 chạy RESULT; RCE1 menu Early Bird '[requires Personal edition]'; RCE2 Select 3 bị từ chối '-Mode Aggressive is a Personal-edition feature'; RCE3 Select 9 bị từ chối InstallTask; RCB1 Business (10 devices) mở hết; RCB2 Disk Cleanup Settings; RCB3 Scheduled Task SYSTEM cần Admin"
verified:
  - cmd: "baseline @4b6987be: blog+foreign-script 30/30, lint/audit PASS, artifact 6347.2 KiB PASS (full npm test + build đã xanh cùng commit lúc release 2.1.0)"
    result: "PASS"
  - cmd: "node --test test/blog.test.js test/foreign-script.test.js (sau sửa)"
    result: "PASS 30/30"
  - cmd: "npm run lint / audit / case / workflow / artifact:budget"
    result: "PASS — shipped assets 6513.4 KiB / 6570 KiB"
  - cmd: "npm test (TEST_CONCURRENCY=1) + npm run build"
    result: "PASS — 163 file test xanh; build 297 deploy files"
rev: 1
```

## Ánh xạ ảnh đã kiểm chứng bằng mắt (17/12)

| File | Edition | Màn hình | Ý nghĩa đúng ma trận 2.1.0 |
|---|---|---|---|
| RCP1.jpg | Personal | Menu Quick Select | Aggressive mở khóa (không nhãn), [9] `[requires Business edition]` |
| RCP2.jpg | Personal | Select 2 → RESULT | Full cleanup, Memory reclaimed 182 MB |
| RCP3.jpg | Personal | Select 3 → RESULT | Aggressive chạy thật (không còn từ chối) |
| RCE1.jpg | Early Bird | Menu Quick Select | Aggressive `[requires Personal edition]`, [9] `[requires Business edition]` |
| RCE2.jpg | Early Bird | Select 3 | Từ chối: "-Mode Aggressive is a Personal-edition feature... licensed for the Early Bird edition" |
| RCE3.jpg | Early Bird | Select 9 | Từ chối InstallTask (Business-only) |
| RCB1.jpg | Business (10 devices) | Menu Quick Select | Mọi mục [1]–[9] mở khóa |
| RCB2.jpg | Business | Disk Cleanup Settings | Toggle [1]–[8], mục cần admin ghi rõ |
| RCB3.jpg | Business | Scheduled Task Select 1 | SYSTEM cần Administrator, gợi ý RunAs=CurrentUser |

## Xử lý ảnh

- Cắt bỏ thanh tab/title của cửa sổ Windows Terminal và phần đen trống cuối ảnh
  (crop theo vùng có nội dung), resize rộng 640px, WebP quality 80.
- Cập nhật `width`/`height` trong thẻ `<img>` theo kích thước thật của từng file để giữ CLS.
