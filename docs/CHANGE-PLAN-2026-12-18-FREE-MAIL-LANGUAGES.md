task: "Mail chào mừng tải miễn phí nói đúng ngôn ngữ của khách trong 7 ngôn ngữ trang web, ngoài danh sách dùng tiếng Anh"

tier: "T2 — đổi nội dung mail gửi khách (i18n) và khoá idempotency; chạy targeted + negative control, full suite, build, _Build trước push, live smoke sau deploy"

scope:
  - file: src/notify.js
    region: "FREE_WELCOME_COPY cho vi/en/de/es/fr/ja/zh-CN; notifyFreeLead chuẩn hoá lang qua LOCALE_CODES (không khớp -> en), dùng copy theo ngôn ngữ cho subject/thanks/productPage/otherTools/help; khoá idempotency dùng mã đã chuẩn hoá"
  - file: test/free-welcome-mail.test.js
    region: "test mới: de nhận nội dung Đức + link /de; zh-CN nhận tiếng Trung + link /zh-CN; pt-BR nhận bản Anh + link /en, không rơi về tiếng Việt"
  - file: docs/CHANGE-PLAN-2026-12-18-FREE-MAIL-LANGUAGES.md (file này)

why: |
  Chủ shop báo 18/12: mail miễn phí đã gửi được, nhưng cần đúng ngôn ngữ theo máy khách -
  nếu ngôn ngữ thuộc các ngôn ngữ trang web thì mail theo ngôn ngữ đó, ngoài ra gửi tiếng Anh.
  Trước đây notifyFreeLead chỉ có hai bản: `isVi` (tiếng Việt) và mọi thứ khác là tiếng Anh,
  nên khách Đức/Nhật/Trung nhận bản tiếng Anh dù trang họ đọc là ngôn ngữ của họ; và nếu
  lang thiếu/không hợp lệ thì rơi về tiếng Việt thay vì tiếng Anh.

invariants_checked:
  - "mail vẫn fire-and-forget: lỗi gửi không chặn tải xuống (void ...catch)"
  - "cùng người nhận + cùng tool + cùng ngôn ngữ vẫn idempotent; người nhận khác vẫn nhận mail riêng"
  - "fallback tiếng Anh cho ngôn ngữ ngoài danh sách, không phải tiếng Việt"
  - "không đổi giá, catalogue, route, R2, quảng cáo hay luồng đơn hàng"
  - "không gọi mạng khi test: outbox khi RESEND_API_KEY rỗng"

tests:
  baseline: "node --test free-welcome-mail + notify-resend + free-funnel = 20/20 PASS trước khi thêm test"
  negative_control: "stash riêng src/notify.js, giữ test mới: FAIL 'khách Đức phải nhận nội dung tiếng Đức'; pop lại đúng hash"
  added: "test/free-welcome-mail.test.js: de, zh-CN, pt-BR (fallback en)"
  changed: "không sửa test cũ"

risk:
  wrong_behavior: "mail tiếng Việt tới khách nước ngoài, mail tiếng Anh tới khách trong ngôn ngữ hỗ trợ, hoặc hai mail trùng bị chặn nhầm do khoá đổi"
  detection: "negative control + targeted; full suite; sau deploy gửi thử từ /de/free nếu có dịp và xem outbox/resend log"

verified:
  - cmd: "node --test free-welcome-mail + notify-resend + free-funnel"
    result: "PASS 21/21"
  - cmd: "negative control (stash src/notify.js)"
    result: "FAIL đúng dự kiến; nguồn khôi phục nguyên hash"
  - cmd: "full npm test + npm run build + _Build + live smoke"
    result: "chờ chạy"
