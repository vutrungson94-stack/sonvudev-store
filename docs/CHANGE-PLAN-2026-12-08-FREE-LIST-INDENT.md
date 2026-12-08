# Change plan — 2026-12-08 — Giảm thụt lề thẻ danh sách công cụ miễn phí

task: "Khung thẻ trong danh sách 'Công cụ miễn phí' ở /free bị thụt lề sâu so với tiêu đề. Chủ shop làm rõ cả hai lần: lần 1 'khung bị thụt lề nhiều' (không phải đệm trong thẻ), lần 2 'thụt lề nhưng không thụt lề sâu' — tức vẫn muốn thụt, chỉ là nông. Phương án cuối: trang /free giữ ý tưởng thụt lề ở MỘT bậc nông 16px thay cho thang pháp lý 24/48/72px (tiêu đề thẳng hàng h1, thân bài/thẻ/form thụt 16px), cộng thu hẹp đệm trong thẻ 15px 17px -> 12px 14px. Không đụng .feature-grid ở trang sản phẩm và không đụng thang pháp lý ở trang luật."

base: 727f0133

scope:
  - file: public/free.html
    region: "article thêm class free-page (nơi neo toàn bộ override nông 16px)"
  - file: public/styles.css
    region: ".free-page h1 ~ */h1 ~ ul và h2 ~ *:not(h2)/h2 ~ ul ở padding-left:16px (thắng thang pháp lý bằng thứ tự nguồn khi hoà độ đặc hiệu); .free-page .free-products{padding-left:0} để tiêu đề mục thẳng hàng h1; .free-page .free-products .feature-grid{padding-left:16px}; đệm trong thẻ 12px 14px + dấu ✓ 6px như scope gốc"
  - file: public/styles.min.css
    region: "sinh lại bằng npm run css:minify"
  - file: test/free-funnel.test.js
    region: "khẳng định rule thụt lề thu hẹp theo đúng scope .free-products + ghi đè khung 72px"
  - file: test/storefront-i18n.test.js
    region: "mô phỏng selector hậu duệ hai lớp (.legal .free-products .feature-grid) trong gate thụt lề pháp lý — gate tự ném lỗi nếu gặp selector padding-left dưới .legal chưa được mô phỏng (CI run 47972799230 shard 0)"

why: "Ảnh chụp chủ shop 2026-12-08 tại /free?product=mousewheel-vba: khung thẻ bị đẩy sâu vào trong so với mép thẻ. Nguyên nhân gốc: rule trang pháp lý `.legal h2 ~ ul{padding-left:72px}` (kèm `.legal ul{padding-left:20px}`) áp lên ul.feature-grid vì trang /free dùng article.legal — độ đặc hiệu của nó thắng cả `.feature-grid{padding:0}`."

invariants_checked:
  scope_css: "selector neo .free-products — chỉ tồn tại ở section danh sách /free (renderFreeProductsFeed); trang sản phẩm dùng .feature-grid trần không bị ảnh hưởng"
  css_pipeline: "sửa styles.css, minify ra styles.min.css, không sửa tay file min"

tests:
  existing: "test/free-funnel.test.js + test/free-context.test.js"
  added: "assertion rule thu hẹp thụt lề trong free-funnel"
  verify: "targeted + lint/audit + build; kiểm tra HTML live /free chứa rule mới sau deploy. catalog: n/a."

risk:
  wrong_behavior: "thụt quá ít khiến chữ sát mép thẻ"
  detection: "chỉ giảm 3px mỗi phía (17->14 ngang, 15->12 dọc) — giữ đủ vùng thở so với các thẻ khác trên site"

verified:
  - cmd: "npm run css:minify && node --test test/free-funnel.test.js test/free-context.test.js && npm run audit && npm run build"
    result: "PASS — 13 tests; audit 36 groups 0 issues; build 263 files; styles.min.css 164127 bytes. Lớp sửa khung: đầu tiên flush 0px (commit 82511e7c, CI đỏ vì gate mô phỏng chưa hiểu selector hậu duệ — đã bổ sung mô phỏng ở 4751c147), chủ shop làm rõ muốn thụt nông nên chốt bậc 16px riêng cho .free-page như scope hiện tại."
