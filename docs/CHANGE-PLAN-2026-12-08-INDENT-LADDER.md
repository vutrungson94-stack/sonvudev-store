# Change plan — 2026-12-08 — Chuẩn thụt lề 10px toàn dự án + gate chống tái phạm

task: "Biến thang thụt lề thành quy tắc dùng chung cho mọi trang: mỗi cấp sâu hơn đúng 10px — H1 0, H2 10, content 20, sub-content 30 (bullet của một dòng dẫn là sub-content của dòng đó). Ghi vào WORKFLOW.md và khóa bằng gate test, rồi áp cho .legal, .about-copy và .free-page."

base: f0fd8d98

scope:
  - file: WORKFLOW.md §7.5
    region: "mục 'Indent ladder 10px' nêu định nghĩa bốn cấp + ví dụ dòng dẫn/bullet + cấm bậc tuỳ ý"
  - file: public/styles.css
    region: "thay 24/48/72px bằng 10/20/30px trong các rule .legal h1/h2, .legal h3, .about-copy h1/h2/h3; giữ nguyên .free-page đã đúng; giữ nguyên indent dấu bullet thuần tuý (.feature-grid 20px, .prose 22px) — đó là marker, không phải cấp nội dung"
  - file: public/styles.min.css
    region: "sinh lại bằng npm run css:minify"
  - file: test/indent-ladder.test.js
    region: "MỚI — gate: mọi rule thụt lề có chủ đích chỉ dùng 10/20/30; WORKFLOW phải chứa chuẩn; bullet sâu hơn dòng dẫn đúng một bậc; không còn 24/48/72 trong ladder"
  - file: test/storefront-i18n.test.js
    region: "cập nhật kỳ vọng bậc H2 từ 16–48 sang 8–12 và giải thích đây là thay đổi chuẩn theo chủ sở hữu, không phải nới gate"
  - file: test/free-funnel.test.js
    region: "giữ assertion cột 20/30, thêm đối chiếu sub-content = content + 10"

why: |
  Chủ sở hữu gửi ảnh vạch hướng dẫn và nói rõ: "2 chấm đỏ là sub-content của
  dòng đầu" — tức bullet là cấp con của dòng dẫn, không phải cùng bậc. Nhiều
  lần trước AI đoán 0/16/32/48 rồi 10/20/30 nhưng gán sai phần tử, tốn nhiều
  vòng deploy. Cần một chuẩn duy nhất, được ghi chép và kiểm tra tự động.

invariants_checked:
  one_rule: "chỉ một thang 10px cho mọi trang; không còn giá trị 24/48/72 trong rule thụt lề có chủ đích"
  marker_vs_level: "padding-left của dấu bullet/list marker (feature-grid 20px, prose 22px) không phải cấp nội dung — giữ nguyên, gate chỉ soi các selector ladder"
  legal_gate: "gate pháp lý cũ vẫn bắt được hai lỗi thật (h2 nuốt bậc, san phẳng thang); chỉ đổi kỳ vọng số theo chuẩn mới"
  css_pipeline: "sửa styles.css, minify ra styles.min.css"

tests:
  red_first: "gate mới viết trước; trên CSS cũ (24/48/72) phải đỏ"
  verify: "node --test test/indent-ladder.test.js test/storefront-i18n.test.js test/free-funnel.test.js + lint/audit/build. catalog: n/a."

risk:
  wrong_behavior: "trang pháp lý/about bị nông hơn thiết kế cũ; độ dài dòng tăng"
  detection: "chủ sở hữu duyệt ảnh sau deploy; gate vẫn đảm bảo phân cấp đúng (h2 < content < sub-content)"

verified:
  - cmd: "node --test test/indent-ladder.test.js (trước khi sửa CSS)"
    result: "RED — 3/5 fail: .legal h1 ~ * = 24px, thang 24/48/72 còn, WORKFLOW chưa có quy tắc. Gate chứng minh bắt được lỗi thật."
  - cmd: "node --test test/indent-ladder.test.js test/storefront-i18n.test.js test/free-funnel.test.js"
    result: "PASS — 41 tests"
  - cmd: "npm run css:minify && npm run lint && npm run audit && npm run case && npm run workflow && npm test && npm run build"
    result: "PASS — lint 311 files; audit 36 groups 0 issues; case 494 refs; workflow 13; 957 tests/145 files; build 263 deploy files"
  - note: "catalog: n/a (no catalog change). Cần chủ sở hữu duyệt ảnh legal/about sau deploy vì thang thụt của hai trang đó nông hơn trước (24/48/72 -> 10/20/30) theo chuẩn chung."
