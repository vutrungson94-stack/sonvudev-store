# Change plan — 2026-12-08 — Sắp xếp lại form tải miễn phí cho dễ nhìn

task: "Form ở /free đang xếp một hàng (nhãn + ô email hẹp + checkbox + câu đồng ý dài + nút bấm chen nhau, nút bị đẩy sát mép). Chuyển sang bố cục dọc rõ ràng: nhãn email, ô nhập rộng full-width, dòng đồng ý căn checkbox với chữ nhiều dòng, nút bấm canh trái."

base: 8805c921

scope:
  - file: public/styles.css
    region: "thêm rule #free-form (grid dọc, max-width 520px), #free-email (kiểu như .checkout-form input), .free-consent (flex, checkbox accent-color như .policy-check); nút submit justify-self:start"
  - file: public/styles.min.css
    region: "sinh lại bằng npm run css:minify (không sửa tay)"
  - file: test/free-funnel.test.js
    region: "khẳng định styles.css có rule bố cục #free-form/.free-consent để không ai xoá nhầm"

why: "Ảnh chụp chủ shop 2026-12-08: hàng form bị nén, câu đồng ý dài chiếm chỗ của ô email và nút bấm. Form chưa từng có CSS riêng (#free-form không có rule nào trong styles.css)."

invariants_checked:
  funnel: "id free-form/free-email/free-consent và luồng POST /api/free-download giữ nguyên — chỉ đổi trình bày"
  css_pipeline: "sửa public/styles.css rồi minify sang styles.min.css; không sửa tay file min"
  contrast: "màu chữ đồng ý dùng --muted trên nền giấy (như .legal-copy đã kiểm chứng), checkbox accent-color --green như .policy-check"

tests:
  existing: "test/free-funnel.test.js (render /free + localized, validation, lead ghi outbox)"
  added: "assertion CSS bố cục trong free-funnel"
  verify: "targeted free tests + lint/audit + build; xem trực tiếp bằng ảnh chụp sau deploy. catalog: n/a (no catalog change)."

risk:
  wrong_behavior: "CSS mới vô tình đổi layout các form khác"
  detection: "mọi selector mới đều neo theo #free-form/.free-consent (chỉ tồn tại ở /free); audit + screenshot sau deploy"

verified:
  - cmd: "npm run css:minify && node --test test/free-funnel.test.js test/free-context.test.js"
    result: "PASS — 13 tests; styles.min.css sinh lại từ styles.css (163805 bytes)"
  - cmd: "npm run lint && npm run audit && npm run build"
    result: "PASS — lint 310 files; audit 36 groups 0 issues; build 263 deploy files packaged"
  - note: "kiểm tra trực quan: chụp lại /free sau deploy để đối chiếu bố cục dọc mới. catalog: n/a (no catalog change)."
