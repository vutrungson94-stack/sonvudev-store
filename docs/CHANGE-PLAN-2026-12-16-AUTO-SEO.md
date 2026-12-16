# Change plan — 2026-12-16 — AI-SEO tự áp cho mọi sản phẩm

## task
Đóng vòng lặp SEO: truy vấn tìm kiếm nào khớp rõ một sản phẩm trên sonvudev thì tự cập nhật SEO của sản phẩm đó, kể cả sản phẩm thêm trong tương lai, không cần phiên người duyệt thủ công.

## scope
- `scripts/seo-queries-report.mjs` — export sẵn `fetchRows`, `aggregate`, `productTokenSets`, `bestProduct` để tận dụng, không copy logic lọc/match.
- `scripts/seo-auto.mjs` (mới) — builder/validator thuần `buildSeoPatch` + pipeline dry-run/`--apply`, ghi `data/products.json` và `src/seo-auto-state.json`.
- `src/seo-auto-state.json` (mới) — state chống áp lại cùng một query.
- `package.json` — `seo:auto`, `seo:auto:apply`.
- `.github/workflows/seo-demand.yml` — sau báo cáo: `seo:auto:apply` → `ops:seo:apply` (Supabase) → commit/push nếu có thay đổi; `contents: write`; artifact `seo-auto-apply`.
- `README.md`, `WORKFLOW.md` — cập nhật từ “review thủ công” sang “tự áp có kiểm soát, commit có thể revert”.

## why
Chủ shop thấy AI-SEO “không hoạt động”: luồng cũ chỉ tạo báo cáo artifact, đề xuất không bao giờ được áp. Run CI 10/12 thực ra đã gọi Gemini thành công; lỗi không nằm ở API mà ở chỗ thiếu bước apply.

## invariants_checked
- `money`: script chỉ trả về `titleField`/`descriptionField`; test khẳng định không có `price`, `fileKey`, `status`, `version` trong patch.
- `catalog`: catalogue đọc từ `data/products.json` + `listProducts()` mỗi lần chạy — **không hardcode slug**, sản phẩm mới tự động được xét.
- `i18n`: chỉ vi/en (hai bộ field SEO có sẵn); ngôn ngữ khác bỏ qua thay vì ghi sai.
- `policy`: cấm từ khóa giảm giá/số 1/100%/cam kết/URL/email; bản trả phí cấm thêm “miễn phí/free”; title ≤70, description ≤175 (khớp ngưỡng admin SEO).
- `idempotent`: query đã nằm trong title thì bỏ qua; state lưu `slug|lang|query` — chạy lại không nhân đôi.
- `fail-soft`: không có query đủ điều kiện thì không ghi file; Gemini vẫn là phần tùy chọn trong báo cáo, không bắt buộc cho auto-apply.

## tests
- existing: `seo-ai-report` (builder Gemini cũ), deploy-env, full suite.
- added: `test/seo-auto.test.js` 5 case gồm negative-control (từ cấm, paid+free, lang khác, query dài, đã áp) và positive VI/EN.
- changed: export của 4 hàm trong report script.

## risk
- `wrong_behavior`: tự sửa SEO sai sản phẩm → match dùng lại `bestProduct` và chỉ nhận slug có trong catalogue; one patch per product, tối đa 5 patch/lần.
- `wrong_behavior`: nội dung vi phạm chính sách → validator + test; mọi apply là commit riêng có thể `git revert`.
- `wrong_behavior`: vòng lặp CI → commit của bot chỉ đụng `data/products.json` + state, trigger `checks.yml` deploy một lần; workflow `seo-demand` chạy tháng một lần.

## verified
- `npm run seo:auto` dry-run trên dữ liệu hiện tại: không có patch vì query “dọn ram máy tính” đã có trong title → idempotent đúng.
- targeted 8/8 (seo-ai-report + seo-auto); (cập nhật sau) full suite xanh, `npm run workflow` parse sạch.
- (sau push) dispatch `seo demand report` run `49740220202`: **completed/success** — bước auto-apply, `ops:seo:apply` và commit chạy trọn vẹn. Lần đầu (`49738645453`) fail do `git add data/products.json` bị `.gitignore` chặn trên CI; đã sửa `git add -f` trong commit `2385994e`.
- `slo-monitor` run `49674585477` fail do Cloudflare GraphQL timeout; rerun **success** — lỗi mạng tạm thời, không phải code.
