task: "Dịch bài blog dem-linh-kien-assembly-solidworks sang 5 ngôn ngữ on-demand (de/es/fr/ja/zh-CN) và sửa các thẻ HTML bị công cụ dịch làm hỏng"

tier: "T2 — đổi nội dung i18n server-render (blog theo locale); chạy targeted + full suite + build + _Build trước push, live smoke sau deploy"

scope:
  - file: src/blog-posts/dem-linh-kien-assembly-solidworks.json
    region: "thêm titleDe/descriptionDe/sectionDe/contentDe (và es/fr/ja/zh-CN) bằng npm run blog:translate:apply; sau đó chuẩn hoá các thẻ/attribute bị dịch sai"

why: |
  Chủ shop duyệt 18/12: dịch bài blog Count Part From Assembly sang các ngôn ngữ còn lại.
  Dry-run của scripts/translate-blog.mjs cho thấy đây là bài duy nhất còn thiếu bản dịch (20 field).
  Sau khi apply, kiểm tra HTML phát hiện công cụ dịch (Google/Lingva/MyMemory qua
  src/translate-service.mjs) làm hỏng một số attribute ở mọi ngôn ngữ:
  - href -> 'Std ef' (de) / 'hr ef' (es/fr/ja/zh)
  - loading -> 'Loading' (de), 'chargement' (fr), 'reading' (ja)
  - height="766" -> height="76 6"; src có dấu cách '/img/count-part-from- assembly/'
  - class -> 'span-Klasse' (de), 'クラス' (ja); một <figure> mất thẻ mở ở de ('__PH_5_')
  Đây là lỗi khôi phục placeholder khi văn bản dài bị chia khúc, không phải lỗi nguồn tiếng Việt.
  Đã sửa tay từng chỗ và kiểm chứng lại bằng script so khớp: cân bằng thẻ, số lượng
  từng attribute, và tập URL phải bằng bản tiếng Việt.

invariants_checked:
  - "không đổi giá, catalogue, route, R2, mail hay đơn hàng: chỉ thêm field dịch vào một file nội dung"
  - "không ghi đè bản dịch đã có: script chỉ dịch field thiếu"
  - "HTML sau dịch phải giữ nguyên cấu trúc: mọi thẻ cân bằng, đủ href/src/class/width/height/loading/alt/target/rel/aria-* so với bản Vi"
  - "không phát hành sản phẩm mới, không đăng bài lên kênh ngoài"

tests:
  baseline: "npm run blog:translate (dry-run) = chỉ bài này thiếu 20 field; targeted blog tests xanh trước khi sửa"
  negative_control: "script kiểm tra HTML tự viết bắt được lỗi thật: de thiếu <figure> mở, ja/zh mất class, fr/ja sai loading, zh sai src - đều là lỗi của bản dịch vừa sinh, sửa xong hết báo tags OK/attrs OK/urls OK"
  added: "không thêm test repo mới; dùng các gate sẵn có (test/blog, foreign-script, audit, case)"
  changed: "không sửa test nào"

risk:
  wrong_behavior: "HTML blog hỏng trên locale (ảnh 404, video không mở được) hoặc nội dung tiếng Việt lẫn vào script khác"
  detection: "so khớp thẻ/attribute/URL với bản Vi; foreign-script test; lint/audit/case; full npm test + build; sau deploy smoke /de/blog/... và /fr/blog/..."

verified:
  - cmd: "so khớp thẻ, attribute, URL giữa contentVi và 5 bản dịch"
    result: "PASS — tags OK, attrs OK, urls OK ở cả 5 ngôn ngữ"
  - cmd: "targeted blog + foreign-script + guide-links + seo"
    result: "PASS 70/70 (sau khi thêm JSON-LD của bài MouseWheel); audit 36 nhóm PASS"
  - cmd: "full npm test + npm run build"
    result: "PASS 1060/1060 (164 file); build PASS 311 deploy files"
  - cmd: "_Build/gbuild.ps1 -Project G:\\TRUNG SON\\backup\\SonVuDev-Upload -NonInteractive"
    result: "PASS exit 0 trên commit 4557aac1 (cây sạch)"
  - cmd: "live smoke sau deploy"
    result: "PASS — /de|es|fr|ja|zh-CN/blog/dem-linh-kien-assembly-solidworks trả 200 với tiêu đề đúng ngôn ngữ trên cả 3 origin (gcp/render/fly); 7 figure, src không có dấu cách"
