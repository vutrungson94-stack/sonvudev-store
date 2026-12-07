# Change plan — 2026-12-07 — nâng cửa sổ hoàn tiền 14 → 30 ngày (đồng bộ web + GMC)

rev: 1

task: "Nâng thời hạn yêu cầu hoàn tiền từ 14 lên 30 ngày trên toàn bộ bề mặt website để khớp đề xuất cạnh tranh của GMC: chính sách /refund, MerchantReturnPolicy schema, checkout và trang liên hệ, ở cả 7 locale. Chỉ đổi cửa sổ thời gian — điều kiện hoàn tiền/không hoàn giữ nguyên như /refund hiện tại."

base: db67196b

scope:
  - file: src/pages.js
    region: "merchantReturnPolicy() merchantReturnDays 14 -> 30 + comment; COPY li2 (de/es/fr/ja/zh) 14 -> 30"
  - file: public/refund.html
    region: "fallback vi: legal.refund.p2b và legal.refund.n6, 14 ngày -> 30 ngày"
  - file: public/contact.html
    region: "fallback vi contact.li2, 14 ngày -> 30 ngày"
  - file: public/locales/{vi,en,de,es,fr,ja,zh-CN}.json
    region: "4 khóa mỗi locale: cart.refundWindow, legal.refund.p2b, legal.refund.n6, contact.li2 — thay số 14 thành 30 trong đúng các giá trị đó (script khoá theo tên khoá, có assert)"
  - file: public/i18n.js
    region: "cùng 4 khóa cho vi + en (bản nhúng)"
  - file: chính sách ngày cập nhật
    region: "REFUND_POLICY_UPDATED -> 2026-12-07 (ngày đổi chính sách phải hiện trên /refund và đóng dấu đơn hàng — policy-date.test)"
  - file: docs/MERCHANT-CENTER-MISREPRESENTATION-REMEDIATION.md
    region: "cập nhật merchantReturnDays=30 và các câu nhắc cửa sổ 14 ngày thành 30"

why: |
  Đề xuất của GMC trong ảnh chụp 2026-12-07: "Tăng thời hạn trả lại hàng để
  tăng khả năng cạnh tranh". Chủ sở hữu quyết định nâng lên 30 ngày. Chỉ đặt
  30 ngày trong tài khoản GMC khi website vẫn ghi 14 ngày là lệch thông tin
  (rủi ro trình bày sai và khiếu nại theo chuẩn hiển thị); vì vậy đợt này sửa
  đồng bộ mọi bề mặt trước, cấu hình GMC 30 ngày làm sau khi deploy.

invariants_checked:
  merchant_policy: "một cửa sổ duy nhất 30 ngày ở schema/landing/checkout/contact; điều kiện hoàn tiền/không hoàn trong /refund không đổi ngoài con số ngày"
  terms: "terms.html chỉ tham chiếu /refund, không ghi số ngày — không cần sửa"
  tests: "không test nào assert cứng '14' cho cửa sổ hoàn tiền (đã rà: merchant-policy chỉ kiểm tra khóa tồn tại; purchase-link-contract kiểm tra trường MerchantReturnPolicy). CAR '14-day budget' trong car-l5.test là ngân sách xử lý corrective action, KHÔNG liên quan — không đụng"

tests:
  existing: "baseline targeted trước đợt: merchant-policy, purchase-link-contract, legal-i18n, policy-date"
  verify: "targeted trên + npm run audit (quét i18n mồ côi/locale parity) + npm test + npm run build; grep lại toàn repo xác nhận không còn '14 ngày/days' trong các khóa refund (ngoài postmortem lịch sử và car budget)"

risk:
  wrong_behavior: "sửa sót một locale -> khách một ngôn ngữ thấy 14 ngày trong khi schema 30 ngày"
  detection: "script sửa theo khoá có assert từng giá trị chứa 14; sau sửa grep lại cả 7 locale + i18n.js + pages.js + html fallback; audit gate kiểm tra locale parity"

# KHÔNG claim: đổi code không tự đổi cấu hình GMC — chủ sở hữu vẫn phải đặt cửa sổ 30 ngày trong Settings > Returns của GMC như hướng dẫn ở docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md, và điểm cạnh tranh của GMC tính trên cửa sổ 30 ngày dữ liệu.

verified:
  - cmd: "baseline targeted trước đợt + sau sửa"
    result: "Trước: 28/28 PASS (merchant-policy, purchase-link-contract, legal-i18n, policy-date). Sau: 28/28 PASS sau khi cập nhật kỳ vọng ngày chính sách trong policy-date.test (28/09/2026 -> 07/12/2026 theo REFUND_POLICY_UPDATED mới)."
  - cmd: "grep quét lại src/ + public/ sau sửa"
    result: "Không còn '14 ngày/days/Tagen/jours/días/日/天' trong ngữ cảnh hoàn tiền. Script sửa locale theo khoá: 28 giá trị, diff mỗi file đúng 4 dòng. '14 ngày' trong car-l5.test là ngân sách CAR, không đụng."
  - cmd: "npm run lint / audit / case / workflow; npm test; npm run build"
    result: "PASS — lint 303; audit 36/0; case 475; workflow 13; full test 141 file tất cả xanh (lần đầu worker chết im lặng + shard 1 đỏ vì admin-refund.test khóa cứng '2026-09-28' — đã cập nhật kỳ vọng theo ngày chính sách mới, chạy lại xanh); build PASS 257 files."
  - note: "Deploy xong, Bước còn lại phía chủ sở hữu: đặt cửa sổ 30 ngày trong Cài đặt > Hàng trả lại của GMC cho khớp (xem docs/GMC-QUALITY-IMPROVEMENT-2026-12-07.md mục 2, đổi 14->30)."
