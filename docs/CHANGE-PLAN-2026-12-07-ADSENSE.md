# Change plan — 2026-12-07 — thay sponsor affiliate bằng Google AdSense (env-gated)

rev: 1

task: "Thay toàn bộ sponsor slots affiliate (Shopee) bằng quảng cáo Google AdSense trả theo click, theo quyết định chủ sở hữu 2026-12-07. Code chạy bằng env ADSENSE_CLIENT/ADSENSE_SLOT: trống thì không tải script quảng cáo nào, CSP đóng nguyên như hiện tại. Chủ sở hữu tự tạo tài khoản AdSense rồi đặt env (xem docs/ADSENSE-SETUP.md)."

base: e5dd52b1

scope:
  - file: src/config.js
    region: "site.adsenseClient (ADSENSE_CLIENT) + site.adsenseSlot (ADSENSE_SLOT) cạnh ga4MeasurementId"
  - file: src/pages.js
    region: "adsenseMeta() (script pagead2 khi client hợp lệ ca-pub-<số>), renderAdSenseUnit() (<ins> + public/adsense-init.js khi client+slot hợp lệ); renderProductPage: bỏ 3 vị trí sponsor affiliate, một unit AdSense ở vị trí official (sau khối prose, trước FAQ) cho sản phẩm free; head thêm adsenseMeta() cạnh analyticsMeta()"
  - file: public/adsense-init.js
    region: "MỚI — push mọi ins.adsbygoogle chưa khởi tạo khi DOMContentLoaded (đánh dấu data-adsense-init chống push trùng)"
  - file: src/blog.js
    region: "guide đặt một unit ở vị trí official (trước FAQ) thay accessory/official/picks; bài thường + blog index dùng unit thay sponsorSlot(); head thêm adsenseMeta()"
  - file: src/app.js
    region: "CSP chỉ mở domain AdSense khi ADSENSE_CLIENT đặt (script pagead2, frame googleads.g.doubleclick.net + tpc.googlesyndication.com, img pagead2 + doubleclick, connect pagead2 + www.google.com); head injection thêm adsenseMeta(); placeholder sponsor dùng renderAdSenseUnit(); route GET /ads.txt phát dòng google.com, pub-<id>, DIRECT, <tail chuẩn> khi đã cấu hình, 404 khi chưa"
  - file: scripts/audit-web.mjs
    region: "thirdParty allowlist thêm 4 host AdSense kèm comment opt-in (như GA4)"
  - file: public/privacy.html + public/locales/*.json (7) + public/i18n.js (vi/en)
    region: "thêm mục Google AdSense vào danh sách bên thứ ba (§5, khoá legal.privacy.v7); disclosures cookie quảng cáo + tắt cá nhân hoá"
  - file: .env.example
    region: "ADSENSE_CLIENT / ADSENSE_SLOT rỗng kèm comment"
  - file: WORKFLOW.md §7.5 + docs/ADR/0004 + docs/ADR/README.md
    region: "ghi lại quyết định thay affiliate bằng AdSense (đảo Sponsor bullet; ADR-0002 giữ nguyên cho analytics — AdSense là quyết định riêng 0004)"
  - file: docs/ADSENSE-SETUP.md
    region: "MỚI — hướng dẫn chủ sở hữu từng bước: tạo tài khoản, thêm site, ads.txt, tạo ad unit responsive lấy slot id, đặt env trên Render/Fly/GCP, duyệt site, CMP cho EEA, cấm tự click (sẽ bị khoá tài khoản), kỳ vọng doanh thu thực tế"

why: |
  Chủ sở hữu quyết định chuyển hẳn sang mạng quảng cáo trả theo click
  (2026-12-07). Affiliate Shopee hiện tại trả theo đơn (CPS), không theo
  click — đã giải thích và chủ sở hữu vẫn chọn AdSense. Hệ thống sponsor
  first-party (SPONSORS_JSON, /go counter, slug scoping) giữ nguyên trong
  code cho giao dịch trực tiếp sau này nhưng không còn render ở bất kỳ bề
  mặt nào; không cấu hình ADSENSE_CLIENT thì trang không tải bất kỳ script
  quảng cáo nào (giữ nguyên trạng thái riêng tư hiện tại cho tới khi chủ
  sở hữu tạo tài khoản và đặt env).

invariants_checked:
  no_third_party_by_default: "chưa đặt ADSENSE_CLIENT thì analyticsMeta/adsenseMeta đều rỗng, CSP không mở domain nào — mặc định riêng tư như cũ"
  csp: "chỉ mở đúng các host AdSense khi client hợp lệ; nonce/'self' giữ nguyên cho script của site"
  sponsor_rules: "không còn link affiliate nào render; /go route giữ cho giao dịch trực tiếp tương lai (chỉ URL đã cấu hình)"
  paid_pages: "trang sản phẩm trả phí không đặt unit (giữ nguyên nguyên tắc chỉ trang free/guide trước đây đặt sponsor)"
  disclosure: "privacy §5 thêm Google AdSense; nhãn Quảng cáo của khối affiliate không còn vì không còn khối affiliate"

tests:
  existing: "baseline sponsor-ad/context/rotation/free-context 20/20 ở base"
  red_first: "cập nhật các test render cũ sang kỳ vọng mới (không còn aside affiliate; một <ins> khi env AdSense đặt; /ads.txt đúng dòng khi đặt client) và chạy targeted để chứng minh đỏ"
  changed: "sponsor-ad/context/rotation/free-context — assertion affiliate được thay bằng assertion AdSense (định nghĩa bề mặt đổi có chủ đích theo quyết định 2026-12-07), không hạ ngưỡng nào"

risk:
  wrong_behavior: "CSP thiếu domain khiến quảng cáo không hiện (console báo blocked) hoặc script quảng cáo làm CLS/Lighthouse xấu"
  detection: "mọi domain chỉ mở khi env đặt — máy dev/CI không đặt thì không đổi hành vi; sau khi chủ sở hữu đặt env, kiểm tra console trình duyệt và Lighthouse trên trang free; gate lighthouse chỉ báo cáo byte bên thứ ba chứ không fail"

# KHÔNG claim:
- Chưa có doanh thu AdSense cho tới khi chủ sở hữu tạo tài khoản được duyệt, đặt ADSENSE_CLIENT/ADSENSE_SLOT và Google crawl lại site. Doanh thu/click thực tế phụ thuộc lưu lượng và CPC, không cam kết con số.
- Tự động hoá/detect ad-blocker/in-view không nằm trong đợt này (Auto Ads là tuỳ chọn trong dashboard, hướng dẫn ở ADSENSE-SETUP.md).

verified:
  - cmd: "targeted trước khi sửa (sponsor-ad/context/rotation/free-context)"
    result: "Baseline 20/20 PASS ở base. Sau khi sửa test sang kỳ vọng AdSense: ĐỎ đúng thiết kế (thiếu unit/script/ads.txt, còn aside affiliate)."
  - cmd: "node --test sponsor-ad/sponsor-context/sponsor-rotation/free-context/provenance/checks-workflow + env-sync-policy (sau sửa)"
    result: "PASS toàn bộ (37 targeted + 17 env-sync). Ba lỗi tự gây đã xử lý trong đợt: import env trùng trong app.js; assertion test dùng chuỗi URL thiếu đoạn /pagead/js; assertion trúng tên class CSS inline thay vì phần tử đã render — cả ba là lỗi test/điều tra, không phải lỗi sản phẩm, đã ghi nhận để không lặp lại."
  - cmd: "npm run lint / audit / case / workflow"
    result: "PASS — lint 304 file (thêm adsense-init.js); audit 36/0 với allowlist host AdSense; case 476; workflow 13."
  - cmd: "npm test + npm run build (trước _Sync)"
    result: "PASS — full suite 141 file xanh; build PASS 258 deploy files (kèm blog.min.css sinh lại theo fixture AdSense). Union 8 shard trước đó đã bắt và xử lý 4 lỗi sót thật (DEFAULT khoá i18n nháy đôi, class sponsor trong subset CSS, OPTIONAL/env-example thiếu ADSENSE_*, assertion URL thiếu /pagead/js) — đều là lỗi khai báo/test của đợt này, không phải lỗi sản phẩm."
  - note: "Chưa có doanh thu AdSense: ADSENSE_CLIENT/ADSENSE_SLOT chưa đặt ở bất kỳ origin nào — chủ sở hữu tạo tài khoản theo docs/ADSENSE-SETUP.md rồi đặt env. Tự click quảng cáo của chính mình sẽ bị Google khoá tài khoản."
