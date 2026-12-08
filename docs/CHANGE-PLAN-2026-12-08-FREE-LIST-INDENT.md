# Change plan — 2026-12-08 — Giảm thụt lề thẻ danh sách công cụ miễn phí

task: "Trang /free mượn khung article.legal nên bị thang thụt lề pháp lý 24/48/72px đẩy sâu toàn bộ thân bài/thẻ/form so với tiêu đề. Chủ shop chốt bằng ảnh mẫu: mọi khối thẳng một lề dọc như h1 (áp dụng cho tất cả khối trên trang), và hỏi ý kiến thẩm mỹ — phương án được chọn: /free thẳng lề hoàn toàn (chỉ giữ thụt dấu bullet 20px thông thường, chữ căn trái), thang pháp lý giữ nguyên riêng cho trang luật. Cộng thu hẹp đệm trong thẻ 15px 17px -> 12px 14px. Không đụng .feature-grid ở trang sản phẩm."

base: 727f0133

scope:
  - file: public/free.html
    region: "article thêm class free-page (nơi neo toàn bộ override nông 16px)"
  - file: public/styles.css
    region: ".free-page h1 ~ * và h2 ~ *:not(h2) về padding-left:0; h1 ~ ul giữ 20px (dấu bullet); .free-page .free-products + .feature-grid về 0; chữ căn trái; đệm trong thẻ 12px 14px + dấu ✓ 6px như scope gốc — mọi selector thắng thang pháp lý bằng độ đặc hiệu/thứ tự nguồn và không xuất hiện ở trang luật"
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
    result: "PASS — free-funnel + storefront-i18n + free-context 43 tests; audit 36 groups 0 issues; build 263 files; styles.min.css 164164 bytes. Diễn tiến: flush 0px cho riêng khung thẻ (82511e7c, CI đỏ vì gate mô phỏng — đã bổ sung mô phỏng ở 4751c147), rồi bậc nông 16px toàn trang (b21ff771), cuối cùng chốt thẳng lề hoàn toàn theo ảnh mẫu của chủ shop ở commit này."
