# Change plan — 2026-12-08 — Giảm thụt lề thẻ danh sách công cụ miễn phí

task: "Khung thẻ trong danh sách 'Công cụ miễn phí' ở /free bị thụt lề nhiều so với tiêu đề (chủ shop làm rõ: thụt cả khung, không phải đệm trong thẻ). Hai lớp sửa scoped .free-products: (a) ghi đè thụt lề kế thừa từ .legal h2 ~ ul (72px) và .legal ul (20px) về padding-left:0; (b) thu hẹp đệm trong thẻ 15px 17px -> 12px 14px, dấu ✓ margin-right 9px -> 6px. Không đụng .feature-grid ở trang sản phẩm."

base: 727f0133

scope:
  - file: public/styles.css
    region: ".free-products .feature-grid li{padding:12px 14px} và .free-products .feature-grid li::before{margin-right:6px} ngay sau rule .feature-grid gốc"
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
    result: "PASS — 13 tests; audit 36 groups 0 issues; build 263 files; styles.min.css 164004 bytes (gồm cả lớp sửa khung thụt 72px của .legal h2 ~ ul)"
