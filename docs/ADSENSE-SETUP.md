# Hướng dẫn bật Google AdSense — từng bước (cho chủ sở hữu)

Code đã sẵn sàng và chạy theo biến môi trường: chưa đặt `ADSENSE_CLIENT`/`ADSENSE_SLOT`
thì site không tải quảng cáo nào cả. Bạn chỉ cần tạo tài khoản, lấy hai giá trị
này rồi đặt vào cả ba origin. Toàn bộ quá trình tạo tài khoản là **miễn phí** —
bạn không trả phí tham gia; nhà quảng cáo trả cho bạn theo click/hiển thị.

## Bước 1 — Tạo tài khoản Google AdSense

1. Vào `https://www.google.com/adsense/` → **Bắt đầu (Get started)**.
2. Đăng nhập bằng tài khoản Google của bạn; chọn quốc gia (Việt Nam), đồng ý điều khoản.
3. Điền thông tin thanh toán sau khi được duyệt (xem bước 5) — không cần điền ngay.

## Bước 2 — Thêm website và chờ duyệt

1. Trong AdSense: **Sites (Trang web)** → **Add site** → nhập `sonvudev.com` → **Save**.
2. Google hướng dẫn một trong hai cách xác minh/quét site (thường là đặt đoạn mã
   hoặc file `ads.txt` — xem bước 3). Site cần: tên miền riêng (đã có), nội dung
   hoàn chỉnh (đã có), trang chính sách bảo mật công khai (đã có ở `/privacy`,
   nay đã thêm mục Google AdSense).
3. Quá trình duyệt thường mất vài ngày đến 2 tuần. Trong thời gian này **chưa đặt
   env** — quảng cáo chưa hiện là bình thường.

## Bước 3 — Kích hoạt ads.txt (code đã làm sẵn)

Sau khi có Publisher ID dạng `ca-pub-1234567890123456`, site sẽ tự phát
`https://sonvudev.com/ads.txt` với dòng:

```
google.com, pub-1234567890123456, DIRECT, f08c93a3f0eee8fa3d8b9b22b53e0da1467808f3231e59e4d7b24dae17524a849
```

Đối chiếu dòng này với đoạn AdSense hiển thị trong dashboard (mục **Sites →
ads.txt**) để chắc chắn khớp ký tự cuối. Chưa đặt env thì `/ads.txt` trả 404 —
đó là trạng thái đúng trước khi có tài khoản.

## Bước 4 — Tạo ad unit lấy Slot ID

1. Trong AdSense: **Ads (Quảng cáo) → By ad unit (Theo đơn vị quảng cáo) →
   Display ads (Quảng cáo hiển thị)**.
2. Đặt tên, giữ **Responsive (Tự động thích ứng)** → **Create (Tạo)**.
3. Sao chép **Ad unit ID** (dãy số, ví dụ `1234567890`) — đây là `ADSENSE_SLOT`.
   Một slot duy nhất dùng cho mọi vị trí trên site (trang sản phẩm free, bài
   guide, blog index) theo thiết kế hiện tại.

## Bước 5 — Đặt env trên cả ba origin

Đặt hai biến này ở **Render, Fly và GCP** (đặt xong trên Render, chạy
`npm run env:sync:auto` từ máy dev như các khóa env khác sẽ đồng bộ sang
Fly/GCP vì hai khóa đã có trong danh sách ALLOWED của `scripts/sync-render.mjs`):

```
ADSENSE_CLIENT=ca-pub-...   (Publisher ID của bạn)
ADSENSE_SLOT=<số slot ở bước 4>
```

Sau khi đặt, mở `https://sonvudev.com/free?product=mousewheel-vba`
(khuyến nghị cửa sổ ẩn danh): thấy khối quảng cáo là xong. Mở DevTools
Console — nếu có lỗi bị CSP chặn nhắc tới `googlesyndication`, chụp lại gửi tôi.

## Bước 6 — Hoàn tất thanh toán và CMP (EEA)

1. Điền thông tin thanh toán trong AdSense khi được yêu cầu (ngưỡng nhận tiền
   tối thiểu và xác minh danh tính theo quy định từng nước).
2. Người dùng ở châu Âu: bật **Google-certified CMP** trong AdSense
   (**Privacy & messaging**) để hiện hộp đồng ý cookie đạt chuẩn — bắt buộc
   nếu muốn quảng cáo cá nhân hoá cho khách EEA.

## Quy tắc sống còn — đừng phá tài khoản

- **Không bao giờ tự click quảng cáo của chính mình**, kể cả click thử để kiểm
  tra. Google phát hiện và khoá tài khoản vĩnh viễn, không kháng cáo được.
  Muốn kiểm tra vị trí hiển thị thì chỉ xem, không click.
- Không viết chữ kêu gọi người đọc click quảng cáo ("click ủng hộ"...) trên
  trang — cũng là nguyên nhân bị khoá.
- Quảng cáo chỉ đặt ở trang sản phẩm **miễn phí**, bài hướng dẫn và trang
  chung — trang sản phẩm trả phí không đặt quảng cáo (đã khóa trong code).

## Kỳ vọng thực tế

Thu nhập phụ thuộc lưu lượng và giá click của từ khóa tiếng Việt (thường thấp hơn
tiếng Anh nhiều lần). Ở lưu lượng hiện tại, AdSense sẽ cho doanh thu nhỏ nhưng
đều đặn theo click thật; nó thay thế hoa hồng affiliate cũ chứ không cộng thêm.
Nếu sau vài tuần số liệu trong dashboard AdSense cho thấy CPC quá thấp, quay lại
đặt `ADSENSE_CLIENT` rỗng là tắt hẳn — site trở về trạng thái không quảng cáo,
không cần sửa code.
