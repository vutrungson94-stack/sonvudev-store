task: "Sửa hai lỗi nền tảng lộ ra từ báo cáo lập chỉ mục của GSC: http chưa được nâng lên https ở edge, và CSP chặn script consent của Google"

tier: "T2 — đổi header bảo mật (CSP) và hành vi routing của Worker edge; chạy targeted, full suite, build, _Build trước push, smoke live sau deploy"

scope:
  - file: src/app.js
    region: "khối CSP AdSense: thêm https://fundingchoicesmessages.google.com vào script-src và frame-src khi có adsenseClient"
  - file: cloudflare/origin-balancer/worker.js
    region: "secureRedirect() mới: http → https 308, gộp một hop với www → apex; gọi trước mọi xử lý khác trong fetch"
  - file: test/free-context.test.js
    region: "test AdSense khẳng định CSP mở host consent khi cấu hình và không mở khi chưa cấu hình"
  - file: test/origin-balancer.test.js
    region: "test secureRedirect: http nâng https, https giữ nguyên, http+www về https apex một hop"
  - file: docs/CHANGE-PLAN-2026-12-18-INDEXING-EDGE.md (file này)

why: |
  Chủ shop gửi ảnh GSC 18/12 về "Lý do trang không được lập chỉ mục".
  Đa số là dự kiến: ?buy= có canonical về trang chủ, http/www là biến thể chuyển hướng,
  locale khác là trang thay thế. Nhưng soi từng mục đo được thì có hai lỗi thật:
  - http://sonvudev.com/ trả 200 (không chuyển hướng) và http://www.sonvudev.com/
    chuyển 308 về http://sonvudev.com/ - tức là không bao giờ lên https. Canonical
    che được trùng lặp với Google nhưng kết nối vẫn không mã hoá; GSC xếp các URL
    http vào "Đang chờ" thay vì "Trang có lệnh chuyển hướng".
  - DevTools của chủ shop (Lighthouse 81) ghi CSP chặn
    https://fundingchoicesmessages.google.com/... - script consent của Google bị
    chặn trong khi script quảng cáo vẫn chạy.
  Kiểm tra live cùng ngày: /ads.txt 200 text/plain, /en/blog/lam-sach-pc 200 self-canonical
  - hai mục "không thành công" còn lại là tạm thời phía Google, không có lỗi trong repo.
  Lighthouse: gate đã có (npm run lighthouse:check, preset desktop, performance >= 0,85,
  LCP <= 2,5s, CLS <= 0,1, TBT <= 300ms, chạy trên artifact tại localhost trong CI);
  điểm 81 trong DevTools là mobile có quảng cáo nên thấp hơn - không hạ ngưỡng gate.

invariants_checked:
  - "không đổi giá, catalogue, R2, mail, đơn hàng, route nghiệp vụ"
  - "CSP vẫn strict khi chưa cấu hình AdSense (byte-identical với chính sách không quảng cáo) - chỉ mở host consent khi có publisher id"
  - "Worker vẫn không thành open redirect: secureRedirect giữ nguyên hostname, chỉ đổi scheme; apexRedirect vẫn kiểm tra host"
  - "không thêm dependency; test dùng node:test sẵn có"

tests:
  baseline: "node --test origin-balancer + free-context xanh trên cây trước khi sửa"
  negative_control: "trên code cũ secureRedirect không tồn tại (import đỏ); CSP cũ không chứa fundingchoicesmessages nên assert.match đỏ"
  added: "test/origin-balancer.test.js: http nâng https, https giữ nguyên, http+www một hop; test/free-context.test.js: CSP có host consent khi cấu hình, vắng khi chưa cấu hình"
  changed: "thêm assertion vào test AdSense sẵn có; không sửa test cũ nào khác"

risk:
  wrong_behavior: "redirect vòng lặp http↔https, open redirect, hoặc CSP mở quá rộng khi không có quảng cáo"
  detection: "unit test cho cả ba trường hợp; full suite; sau deploy curl http://sonvudev.com/ phải 308 sang https và https vẫn 200"

verified:
  - cmd: "node --test test/origin-balancer.test.js test/free-context.test.js"
    result: "PASS 33/33"
  - cmd: "npm run lint"
    result: "PASS 338 file"
  - cmd: "full npm test + npm run build"
    result: "PASS 1062/1062 (164 file); build PASS 311 deploy files"
  - cmd: "_Build/gbuild.ps1 -Project G:\\TRUNG SON\\backup\\SonVuDev-Upload -NonInteractive"
    result: "PASS exit 0 trên commit 856b7867"
  - cmd: "live smoke sau deploy"
    result: "PASS — http://sonvudev.com/ và http://www.sonvudev.com/ đều 308 một hop về https://sonvudev.com/; CSP có fundingchoicesmessages.google.com ở script-src và frame-src"
