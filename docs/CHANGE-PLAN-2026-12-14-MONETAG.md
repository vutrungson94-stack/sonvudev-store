# Change plan — 2026-12-14 — Monetag bổ trợ AdSense (env-gated, opt-in)

rev: 1 — initial plan.

task: "Thêm mạng quảng cáo Monetag chạy song song AdSense theo cơ chế opt-in bằng MONETAG_ZONE_ID: không có zone id thì không tải script nào, CSP giữ nguyên; có zone id thì script tự tải trên các trang công khai, nhưng KHÔNG bao giờ trên trang sản phẩm trả phí (giữ nguyên bất biến ADR-0004)."

scope:
  - file: src/config.js — `site.monetagZoneId` từ env `MONETAG_ZONE_ID`.
  - file: src/pages.js — `monetagMeta()` trả đúng thẻ Multitag từ dashboard: `https://quge5.com/88/tag.min.js` với `data-zone`, `async`, `data-cfasync=false` khi zone id là số; chèn vào head trang sản phẩm miễn phí cạnh `adsenseMeta()`.
  - file: src/blog.js — import + chèn `monetagMeta()` ở hai head blog cạnh AdSense.
  - file: src/app.js — chèn `monetagMeta()` vào head static page; CSP mở `https://quge5.com` (thẻ head) và `https://3nbf4.com` (service worker) CHỈ khi zone id hợp lệ.
  - file: scripts/audit-web.mjs — thirdParty allowlist thay `libtl.com` bằng `quge5.com`, giữ `3nbf4.com` cho file `public/sw.js`.
  - file: public/sw.js — thay file xác minh (`zoneId: 12487921`) bằng file Multitag do dashboard phát (`zoneId: 12488060`, domain `3nbf4.com`).
  - file: public/privacy.html + public/locales/*.json (7) + public/i18n.js (vi/en) — khóa `legal.privacy.v9` công bố Monetag như bên thứ ba hiển thị quảng cáo (`v8` đã thuộc Google Customer Reviews, không được chiếm).
  - file: test/monetag.test.js — test mới: unset → không script/CSP; set → script đúng zone trên free product/blog/static; paid product → không script.
  - file: docs/ADR/0005-monetag-complement.md + docs/ADR/README.md — quyết định kiến trúc.
  - file: docs/MONETAG-SETUP.md — hướng dẫn chủ shop tạo zone/lấy ID/đặt env; không tự click (chính sách Monetag).

why: Chủ shop muốn thêm nguồn doanh thu quảng cáo chạy mây cùng AdSense. Monetag không thu phí tham gia (trả publisher theo CPC/CPM, rút tối thiểu 5 USD/tuần theo trang chủ), nhưng việc thêm script bên thứ ba phải đi cùng CSP opt-in, công bố quyền riêng tư và giữ nguyên ranh giới "trang trả phí không tải script quảng cáo" để Auto Ads/Monetag không chèn cạnh nút mua.

invariants_checked:
  - purchase: "không đổi /?buy=<id>, checkout, giá, feed, catalog".
  - privacy/i18n: "khóa mới đi đủ 7 locale + i18n.js vi/en + privacy.html; parity gate".
  - csp: "khi env trống header CSP phải byte-identical với trạng thái không ads (pattern AdSense/GA4)".
  - audit: "host libtl.com nằm trong allowlist như các host AdSense; không gõ domain của chính shop".

verified (2026-12-14, cây trước khi bật env): lint PASS 328 file; audit 36 nhóm/0 vấn đề (host libtl.com đã nằm trong allowlist); case 521 tham chiếu; workflow 16; **test 1027/1027** (158 file, gồm test/monetag.test.js mới và ba bổ sung khai báo env: .env.example, deploy env example, sync-render push list). ADR-0005 + WORKFLOW.md + docs/MONETAG-SETUP.md (có §0 “cách làm giống nhau trên máy công ty và máy nhà” + phần workflow GitHub) đã cập nhật. Privacy disclosure dùng khóa `legal.privacy.v9` (v8 đã thuộc Google Customer Reviews). Live smoke CHƯA có ý nghĩa vì MONETAG_ZONE_ID chưa đặt trên Render — theo thiết kế site hiện không tải script/CSP giữ nguyên; sẽ kiểm chứng sau khi chủ shop cung cấp zone id. Không đặt giá/phát hành sản phẩm, không tự click quảng cáo.
