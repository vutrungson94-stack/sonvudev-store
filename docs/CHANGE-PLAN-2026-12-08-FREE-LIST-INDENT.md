# Change plan — 2026-12-08 — Giảm thụt lề thẻ danh sách công cụ miễn phí

task: "Thẻ sản phẩm trong danh sách 'Công cụ miễn phí' ở /free thụt đầu dòng hơi nhiều (padding 15px 17px + dấu ✓ margin 9px). Thu hẹp riêng cho danh sách /free: padding 12px 14px, dấu ✓ margin-right 6px. Không đụng .feature-grid ở trang sản phẩm."

base: 727f0133

scope:
  - file: public/styles.css
    region: ".free-products .feature-grid li{padding:12px 14px} và .free-products .feature-grid li::before{margin-right:6px} ngay sau rule .feature-grid gốc"
  - file: public/styles.min.css
    region: "sinh lại bằng npm run css:minify"
  - file: test/free-funnel.test.js
    region: "khẳng định rule thụt lề thu hẹp theo đúng scope .free-products"

why: "Ảnh chụp chủ shop 2026-12-08 tại /free?product=mousewheel-vba: nội dung thẻ bị đẩy sâu vào trong so với mép thẻ."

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
    result: "PASS — 13 tests; audit 36 groups 0 issues; build 263 files; styles.min.css 163914 bytes"
