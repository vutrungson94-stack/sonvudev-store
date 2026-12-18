task: "Nút mở rộng/thu gọn của bảng chi tiết gói tải chỉ ghi 'Mở rộng' khi đang thu gọn và 'Thu gọn' khi đang mở rộng, ở mọi ngôn ngữ"

tier: "T2 — đổi HTML server-render + CSS của widget trên mọi trang sản phẩm và /free (nhãn i18n 8 ngôn ngữ); chạy targeted + negative control, full gates + build + _Build và live smoke sau deploy"

scope:
  - file: src/pages.js
    region: "PREVIEW_COPY: tách toggle thành expand/collapse cho từng ngôn ngữ; renderReleasePreview: phát hai span .rp-toggle-expand/.rp-toggle-collapse trong .rp-toggle"
  - file: public/styles.css
    region: "release-preview: ẩn .rp-toggle-collapse khi details chưa [open], ẩn .rp-toggle-expand và hiện .rp-toggle-collapse khi [open]; media <=520px vẫn ẩn cả hai nhãn chữ như cũ"
  - file: public/styles.min.css
    region: "kết quả npm run css:minify từ styles.css (browser tải file này)"
  - file: test/free-context.test.js
    region: "test bảng chi tiết /free?product= và /en/free?product= kiểm tra hai nhãn theo trạng thái; kiểm tra CSS có rule ẩn/hiện theo [open] và mobile"
  - file: docs/CHANGE-PLAN-2026-12-18-PREVIEW-TOGGLE-LABEL.md (file này)

why: |
  Owner báo (18/12/2026): nút trong khung chi tiết gói tải luôn ghi "Mở rộng/Thu gọn"
  bất kể trạng thái; khi đang thu gọn phải ghi "Mở rộng", khi đang mở rộng phải ghi "Thu gọn".

  Nguyên nhân gốc:
  - renderReleasePreview() phát một span tĩnh dùng `t.toggle` gộp cả hai hành động
    ("Mở rộng/Thu gọn", "Expand/collapse"...).
  - Widget dùng native <details>/<summary> không JavaScript nên không có gì đổi nhãn
    khi [open] thay đổi.
  - Sửa bằng CSS thuần dựa trên [open] của details, giữ native details/summary không JS.

invariants_checked:
  - "không đổi giá, catalogue, quảng cáo, PayPal, R2, mail hay route; chỉ sửa nhãn nút của widget sẵn có"
  - "vẫn native <details>/<summary>, không thêm JS/request/R2; mở rộng không tải thêm gì"
  - "nhãn theo ngôn ngữ trang qua PREVIEW_COPY; không thêm dictionary hay data-i18n"
  - "CTA .rp-download giữ nguyên; mobile <=520px vẫn ẩn nhãn chữ chỉ còn icon caret"

tests:
  baseline: "node --test test/free-context.test.js test/styles-min.test.js = 13/13 PASS trên HEAD 04d453dd"
  negative_control: "trên code chưa sửa, test mới fail exit 1 tại 'khi đang thu gọn nút phải ghi Mở rộng': expected /<span class=\"rp-toggle-expand\">Mở rộng<\\/span>/, actual vẫn là '<span>Mở rộng/Thu gọn</span>'"
  added: "test/free-context.test.js: /free?product=mousewheel-vba có span .rp-toggle-expand 'Mở rộng' + .rp-toggle-collapse 'Thu gọn'; /en/free?product= có Expand/Collapse; CSS có rule ẩn/hiện theo [open] và mobile vẫn ẩn nhãn chữ khi [open]"
  changed: "thay assertion nhãn tĩnh 'Mở rộng/Thu gọn' / 'Expand/collapse' bằng hai nhãn theo trạng thái"

risk:
  wrong_behavior: "nhãn hiện sai trạng thái, cả hai nhãn cùng hiện, hoặc mobile lộ chữ khi mở rộng"
  detection: "negative-control fail trước khi sửa; targeted test + full npm test + build + _Build; live smoke HTML/CSS trên /free?product=pc-cleanup-free, /free, /product/count-part-from-assembly sau deploy và purge edge"

verified:
  - cmd: "node --test test/free-context.test.js test/styles-min.test.js"
    result: "PASS 13/13 (baseline 13/13; negative control trên code cũ FAIL exit 1 đúng assertion nhãn)"
  - cmd: "npm run lint / audit / case / workflow"
    result: "PASS — lint 338 JS, audit 36 nhóm 0 vấn đề, case 533 tham chiếu/353 file, workflow 16 file"
  - cmd: "npm test (TEST_CONCURRENCY=2, cây cuối)"
    result: "PASS 1060/1060, 164 file test, 0 fail"
  - cmd: "npm run build"
    result: "PASS — 89 required files, 338 JS, audit/case/metrics/provenance PASS, 311 deploy files"
  - cmd: "_Build/gbuild.ps1 -Project G:\\TRUNG SON\\backup\\SonVuDev-Upload -NonInteractive"
    result: "PASS exit 0 trên commit 4ed89f14 (cây sạch) — npm run build + npm test, security Pass=True (0 critical/high, 4 medium), supply-chain/SAST/policy PASS"
  - cmd: "live smoke sau deploy"
    result: "chờ CI/deploy"
