# Change plan — 2026-12-08 — Giảm thụt lề thẻ danh sách công cụ miễn phí

task: "Trang /free mượn khung article.legal nên bị thang thụt lề pháp lý 24/48/72px đẩy sâu toàn bộ thân bài/thẻ/form so với tiêu đề. Diễn tiến chốt phương án: (1) khung thẻ thụt 72px — sửa flush 0px; (2) chủ shop nói 'thụt lề nhưng không thụt lề sâu' — bản bậc nông 16px toàn trang; (3) chủ shop gửi ảnh mẫu và khẳng định 'trong hình tôi có thụt lề' — tức KHỐI THÂN BÀI/FORM có thụt, chỉ tiêu đề và KHUNG THẺ thẳng lề. Phương án CHỐT (chủ shop 2026-12-08, ảnh vạch hướng dẫn cuối): thang thụt **10px cho mỗi cấp** — h1 0px, h2 thụt 10px so với h1, content (đoạn dẫn/form/các đoạn cuối) thụt 10px so với h2 (=20px), sub-content (bullet + khung thẻ) thụt 10px so với content (=30px); chữ căn trái; thang pháp lý 24/48/72 giữ nguyên riêng cho trang luật. Bản sửa trước để đoạn dẫn/bullet ở 10px và thẻ ở 20px là sai cột, đã đưa về đúng ảnh. Các bản thử 16/32/48 và thẳng lề hoàn toàn đều bị loại."

base: 727f0133

scope:
  - file: public/free.html
    region: "article thêm class free-page (nơi neo toàn bộ override nông 16px)"
  - file: public/styles.css
    region: "thang 10px/cấp theo cột ảnh: .free-page h1 ~ * ở 20px (đoạn dẫn); h1 ~ ul ở 30px (bullet); .free-products h2 ở 10px; .free-products .feature-grid ở 30px (khung thẻ); #free-form + #free-form ~ p ở 20px; .free-products ở 0 để section không cộng dồn; chữ căn trái — selector thắng thang pháp lý bằng độ đặc hiệu/thứ tự nguồn và không xuất hiện ở trang luật"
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
    result: "PASS — free-funnel + storefront-i18n + free-context (chạy lại ở commit chốt); audit/build cùng đợt. Diễn tiến: flush 0px riêng khung thẻ (82511e7c, CI đỏ vì gate mô phỏng — đã bổ sung mô phỏng ở 4751c147), bậc nông 16px toàn trang (b21ff771), thẳng lề hoàn toàn (e96e774f) rồi chốt cuối theo chỉ dẫn của chủ shop: thang 10px/cấp (h1 0 → h2 10 → content 20 → sub-content 30), với ảnh vạch hướng dẫn cuối xác nhận bullet + khung thẻ là sub-content 30px."
