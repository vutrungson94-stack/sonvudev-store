# Sponsor outreach — bán slot quảng cáo trực tiếp trên SonVuDev (bản nháp để gửi)

> Trạng thái: **[chưa]** — hạ tầng kỹ thuật đã sẵn (`SPONSORS_JSON`, slot trên
> trang free 0đ + bài guide, gắn nhãn "Quảng cáo", `rel="sponsored nofollow"`),
> chưa có khách thuê. File này là bộ hồ sơ để chủ shop gửi đi; giá thuê do chủ
> shop điền và duyệt. Không bao giờ bịa advertiser hay số liệu lưu lượng —
> nếu chưa có số, gửi nguyên trạng "shop đang tăng trưởng, giá khởi điểm thấp".

## Inventory đang bán được

- Trang sản phẩm miễn phí (4 sản phẩm: Spark Capacity Tester, PC Cleanup Free,
  MouseWheel for VBA, .NET SDK Portable Updater) — slot cạnh khối tải free.
- Bài hướng dẫn sử dụng (hot nhất: kiểm tra USB giả / dung lượng thật) — slot
  cạnh khối PASS/FAIL và mục "chọn nhanh" cuối bài.
- Tối đa 5 link hiển thị theo ngữ cảnh khi đủ slot; xoay theo ngày.
- Không quảng cáo trên trang trả phí (giữ trải nghiệm khách đã mua) — nói rõ
  điều này với khách thuê: slot chỉ ở trang free/guide, đúng vị trí người dùng
  đang tìm công cụ.

## Mẫu thư chào (tiếng Việt — gửi cho shop phụ kiện USB/thẻ nhớ, phần mềm tại VN)

> Chào [Tên shop],
>
> Tôi là Vũ Trung Sơn, chủ SonVuDev (sonvudev.com) — shop bán phần mềm tiện ích
> Windows (kiểm tra USB giả, dọn PC/RAM, công cụ Excel/VBA...). Trang của tôi có
> các trang tải công cụ miễn phí và bài hướng dẫn kiểm tra USB thật/giả được tìm
> kiếm nhiều trên Google.
>
> Tôi mở bán vị trí quảng cáo cố định trên các trang đó: banner dạng thẻ có nhãn
> "Quảng cáo" rõ ràng, link về shop của bạn, không đặt trên trang bán hàng trả
> phí. Giá khởi điểm: [CHỦ SHOP ĐIỀN: ___đ/tháng], thanh toán chuyển khoản trước,
> đổi nội dung link/text bất cứ lúc nào bằng một email.
>
> Nếu bạn quan tâm, tôi gửi ảnh chụp vị trí thực tế trên trang để bạn xem trước.
> Cảm ơn bạn đã đọc.
> — Vũ Trung Sơn, SonVuDev — [SUPPORT_EMAIL công khai của shop]

## Mẫu thư chào (English — for overseas accessory/tool sellers)

> Hello [Name],
>
> I run SonVuDev, a small software shop whose free Windows utilities (real USB
> capacity checker, PC cleanup, VBA tools) draw steady search traffic. I'm
> opening clearly-labelled sponsor placements on the free download pages and
> usage guides only — never on paid product pages.
>
> Starting rate: [OWNER TO FILL: ___/month], paid upfront by bank transfer or
> PayPal; you can change the target URL or text with one email. Happy to send
> screenshots of the exact placements before you decide.
>
> — Vu Trung Son, SonVuDev

## Luật vận hành (đã có trong code, nhắc lại để không phá)

- Slot trống = không render gì. Chỉ bật khi có khách thật đã trả tiền.
- Nội dung slot: tên + một dòng mô tả + link `https://` của khách thuê. Cấm
  pixel/script theo dõi của bên thứ ba — trang vẫn giữ tuyên bố privacy "không
  gửi dữ liệu khách cho mạng quảng cáo".
- Ghi nhận lượt click tự động trong `data/sponsor-clicks.jsonl` (không lưu IP/UA)
  để báo cáo cho khách thuê cuối kỳ.
- Giá và điều khoản: chủ shop quyết; AI chỉ soạn hồ sơ, không tự đàm phán giảm giá.
