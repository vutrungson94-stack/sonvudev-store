task: "Cải thiện khả năng tìm thấy của bài hướng dẫn MouseWheel VBA: dữ liệu có cấu trúc cho mọi bài blog, tiêu đề giữ từ khoá VBA, liên kết nội bộ và ngày cập nhật mới"

tier: "T2 — đổi renderer blog (HTML head của mọi bài) + nội dung i18n; chạy targeted, full suite, build, _Build trước push, smoke live sau deploy"

scope:
  - file: src/blog.js
    region: "blogStructuredData() mới: JSON-LD @graph gồm BlogPosting (headline, description, image, datePublished/dateModified, inLanguage, mainEntityOfPage, author/publisher trỏ #organization) + BreadcrumbList (brand → Blog → bài); chèn vào <head> sau hreflang; '<' được escape để tiêu đề không đóng được script"
  - file: src/blog-posts/con-lan-chuot-vba.json
    region: "titleVi ngắn hơn giữ 'VBA' trong <title> 70 ký tự (Con lăn chuột trong VBA: ListBox, ComboBox, Frame); thêm 1 đoạn liên kết tới bài sua-loi-excel-macro trước H2 kết luận ở cả 7 ngôn ngữ; modified=2026-12-18"
  - file: test/blog.test.js
    region: "test mới: đúng 1 khối ld+json, BlogPosting headline/inLanguage/datePublished/mainEntityOfPage, BreadcrumbList 3 mục, không khai FAQPage khi bài không có FAQ có cấu trúc"

why: |
  Chủ shop báo 18/12: /blog/con-lan-chuot-vba đang giảm traffic (ảnh GSC: 2 click, -50%).
  Hai click là mẫu quá nhỏ để kết luận xu hướng; phần cải thiện được là những thiếu sót
  đo được bằng code:
  - Mọi trang blog không có JSON-LD: search engine phải đoán tiêu đề, ngày, ngôn ngữ, tác giả.
    Trang sản phẩm đã có schema.org, blog thì chưa.
  - <title> bị cắt ở ranh giới từ theo ngân sách 70 ký tự trừ hậu tố " — Hướng dẫn | SonVuDev";
    tiêu đề cũ dài 61 ký tự nên mất đúng "Frame trong VBA" - từ khoá chính không còn trong title.
  - Nội dung không có liên kết nội bộ nào ngoài YouTube và aside sản phẩm; bài Excel macro
    liên quan không được trỏ tới.
  - modified đứng ở 10/12 dù đã có bản dịch mới.
  Không bịa số liệu traffic hay thứ hạng; chỉ sửa các thiếu sót trên rồi đo lại sau.

invariants_checked:
  - "không đổi giá, catalogue, route, R2, mail, đơn hàng"
  - "JSON-LD chỉ khai những gì trang đã in: headline là title đang hiển thị, ngày lấy từ post, không bịa rating/lượt xem/FAQ"
  - "không thêm script bên thứ ba hay request; ld+json là text server-render"
  - "tiêu đề đổi chỉ ở bài này; không đổi logic cắt tiêu đề chung"

tests:
  baseline: "node --test blog + blog-and-ai-i18n + foreign-script + guide-links + seo = 70/70 PASS trên cây trước khi thêm test"
  negative_control: "test ld+json mới đỏ trên code cũ vì renderBlogPost cũ không có khối application/ld+json (blocks.length = 0)"
  added: "test/blog.test.js: BlogPosting + BreadcrumbList đúng ngôn ngữ, headline, ngày, URL; de dùng titleDe"
  changed: "không sửa test cũ"

risk:
  wrong_behavior: "JSON-LD sai kiểu/không parse được, tiêu đề bị cắt mất nghĩa, hoặc nội dung dịch lẫn liên kết sai"
  detection: "test parse JSON thật và so từng trường; audit/case; full npm test + build; sau deploy kiểm tra live /blog/con-lan-chuot-vba có ld+json và title mới"

verified:
  - cmd: "node --test blog + blog-and-ai-i18n + foreign-script + guide-links + seo"
    result: "PASS 70/70"
  - cmd: "npm run audit"
    result: "PASS 36 nhóm, 0 vấn đề"
  - cmd: "full npm test + npm run build"
    result: "PASS 1061/1061 (164 file); build PASS 311 deploy files"
  - cmd: "_Build/gbuild.ps1 -Project G:\\TRUNG SON\\backup\\SonVuDev-Upload -NonInteractive"
    result: "PASS exit 0 trên commit 7dfbcca8"
  - cmd: "live smoke sau deploy"
    result: "PASS — /blog/con-lan-chuot-vba: title giữ 'VBA', BlogPosting + BreadcrumbList 3 mục, liên kết tới bài Excel macro; /de: inLanguage=de"
