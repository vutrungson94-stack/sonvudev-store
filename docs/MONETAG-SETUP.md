# Hướng dẫn bật Monetag (bổ trợ AdSense) — ADR-0005

> Code đã sẵn sàng ở trạng thái **env-gated**: khi `MONETAG_ZONE_ID` trống,
> site không tải script Monetag nào và CSP giữ nguyên như không có quảng cáo.

## 0. Cách làm giống nhau trên máy công ty và máy nhà

- **Không có bước nào phụ thuộc vào ổ đĩa của riêng máy nào.** Mã nguồn, test và
  tài liệu này nằm trong repo `sonvudev-store`; env cấu hình nằm trên **Render**
  (cloud), không nằm trong `.env` của từng máy. Vì vậy hai máy làm cùng một
  thao tác, cùng một kết quả.
- **Trước khi sửa trên máy nào:** chạy _Sync MultiRepo pull từ thư mục chứa các
  repo (hoặc `git pull --ff-only` trong `sonvudev-store`) để lấy commit mới nhất.
  **Sau khi commit/push:** chạy _Sync lại trên máy kia. Nếu máy kia đang có file
  sửa dở, _Sync sẽ bỏ qua repo đó theo thiết kế — hãy commit/stash trước rồi sync.
- **Chỉ đặt env trên Render** (`sonvudev-store` → Environment → `MONETAG_ZONE_ID`),
  lưu để service restart; `env-sync` tự lan sang Fly/GCP. Không cần sửa file env
  thủ công trên máy nhà, và tuyệt đối không commit giá trị zone id vào git nếu
  bạn muốn đổi nhanh sau này (zone id là giá trị public, nhưng đặt ở env là một
  điểm thay đổi duy nhất).
- **Kiểm chứng bằng URL public** `https://sonvudev.com/...` — giống hệt khi chạy
  từ công ty hoặc từ nhà. Kết quả `curl`/browser ở mục 3 là bằng chứng chung;
  không dùng kết quả "chạy trên máy tôi" làm bằng chứng deploy.
- Nếu máy nhà cần chạy full test suite với `.env` thật, lấy `.env` từ Render bằng
  quy trình sync env sẵn có của repo — không gõ lại biến bằng tay (bài học cũ:
  env-gated key thiếu trong TEST_ENV làm test đỏ dù CI xanh).
- **Các workflow GitHub Actions cũng chạy theo nguyên tắc này:** `checks.yml`
  (lint/audit/case/workflow/test/build/deploy), `metrics-trends.yml` (đo SLO/SPC/
  defect) và `growth-operator.yml` (kế hoạch) đều chạy trên runner của GitHub,
  không phải trên máy nhà hay máy công ty. Hai máy cùng push vào một `main`,
  cùng thấy một lịch sử run, một issue kế hoạch và một trang live. Không cần
  bật workflow thủ công trên từng máy; chỉ `gh run list` / mở tab Actions là
  kết quả giống hệt ở cả hai nơi. Nếu một máy lỡ push commit cũ, máy kia sync
  sẽ thấy ngay qua `git status` — đó là lý do luôn sync trước khi sửa.

## 1. Tài khoản & xác minh website (việc của chủ shop)

1. Đăng ký đăng nhập Monetag (miễn phí; nhận tiền từ advertiser, không trả phí tham gia).
2. Vào **Websites** → **Add your website URL**: điền **`sonvudev.com`** (không `https://`, không `/` cuối, không `www.` — đúng canonical của shop).
3. Xác minh bằng **Site Folder / Uploading file** (cách đơn giản nhất ở đây). Với shop này Monetag sinh ra **`sw.js`** (service worker chứa `domain` + `zoneId`), không phải `.txt`:
   - Bấm **Download file**, lấy file do Monetag sinh (tên dạng `<chuỗi>.txt`).
   - Đặt file đó vào **`sonvudev-store/public/<tên-file>`** — `public/` là root web của ứng dụng Express, được serve tại `https://sonvudev.com/<tên-file>`. **Không đặt ở gốc repo**, không ghi đè file xác minh khác đã có trong `public/` (ví dụ `b7a6c1f50f87fccc06de45c4a5738a0d.txt`).
   - Commit + push file đó (cả hai máy thấy y hệt sau khi _Sync). Kiểm chứng: `curl -s https://sonvudev.com/<tên-file>` phải trả đúng nội dung file sau khi deploy xong; nếu chưa thấy, đợi deploy/Cache purge rồi thử lại.
   - Quay lại Monetag bấm **Verify**. **Giữ file này vĩnh viễn** — Monetag ghi rõ Multitag cần nó để hoạt động, xoá sau khi verify sẽ làm site mất xác minh.
   - Nếu bạn chọn "Other options" (DNS/meta tag) thay vì file, gửi nội dung chính xác cho AI để đặt đúng chỗ — đừng dán thủ công vào head không kiểm chứng.

## 2. Tạo zone và lấy Zone ID

4. Sau khi site được xác minh: chọn site đó → nút **+ Create new** → chọn định dạng (ví dụ **OnClick** cho popunder/interstitial, hoặc **Display Ads**).
5. Với **Multitag**, dashboard phát 2 thứ khác nhau (đây là điểm dễ nhầm nhất):
   - Thẻ `<head>`: `<script src="https://quge5.com/88/tag.min.js" data-zone="323952" async data-cfasync="false"></script>` → **323952 là Multitag zone id**, dùng cho `MONETAG_ZONE_ID`.
   - File `sw.js` tải về chứa `domain: 3nbf4.com` và `zoneId: 12488060` (một trong bốn zone lẻ, ở đây là Push Notifications) → giữ nguyên làm service worker ở root web; **không lấy số này làm env**.
   - Bốn zone lẻ hiển thị trong dashboard (`12488057` OnClick, `12488058` In-Page Push, `12488059` Vignette, `12488060` Push Notifications) nằm trong Multitag; không cần đặt env riêng cho từng zone.

## 3. Đặt env (Render là nguồn sự thật)

6. Render → service `sonvudev-store` → Environment → thêm:
   `MONETAG_ZONE_ID=<số zone id>`
   Lưu → service restart. `env-sync` (15 phút/lần) tự mang sang Fly/GCP.
7. Kiểm chứng sau deploy:
   - `curl -s https://sonvudev.com/ | grep quge5.com` → thấy `data-zone="323952"` (trang chủ/blog/trang free).
   - `curl -s https://sonvudev.com/product/pc-cleanup | grep quge5.com` → **không có kết quả** (trang trả phí cấm script quảng cáo).
   - `curl -s https://sonvudev.com/sw.js` → trả đúng nội dung file vừa tải (zoneId 12488060).
   - `curl -sI https://sonvudev.com/ | grep -i content-security-policy` → `script-src` có `https://quge5.com` và `https://3nbf4.com` chỉ khi env đã đặt. Ngoài ra phải có **token `https:` đứng riêng** trên trang có thẻ (trang chủ/blog/free) — Multitag fetch cấu hình từ domain xoay vòng (`6opo.com`, `e2ertt.com`...), thiếu token này thì quảng cáo không bao giờ hiện dù thẻ vẫn nằm trong HTML. Trang trả phí **không được có** token `https:` (CSP strict).
   - Nếu Monetag yêu cầu `ads.txt`, thêm đúng dòng dashboard cung cấp trong change riêng — không tự bịa.

8. **Installation check**: trong dashboard Monetag mở **Websites** → chọn dòng `sonvudev.com` → ở dòng site (hoặc trong trang chi tiết site, gần danh sách zone / nút **Get tag**) tìm nút **Check installation / Installation check** rồi bấm. **Đã bấm 14/12/2026: hiện “✓ Installed correctly”** cho Multitag (thẻ `quge5.com` zone `323952` + `sw.js` zone `12488060`).

9. **Trạng thái chốt 14/12: Multitag TẮT; cả 3 zone còn lại ĐƯỢC LẮP theo yêu cầu chủ shop.** IPP zone `12488493` (“Magnificent tag”) qua `MONETAG_IPP_ZONE_ID` + `public/monetag-ipp.js` (`nap5k.com/tag.min.js`). Vignette zone `12488500` (“Amazing tag”) qua `MONETAG_VIGNETTE_ZONE_ID` + `public/monetag-vignette.js` (`n6wxm.com/vignette.min.js`) — **đây là interstitial phủ giữa màn hình**, chủ shop đã được cảnh báo và yêu cầu lắp; tắt riêng bằng env nếu nó chặn nút. SmartLink zone `12488501` (“Bright tag”) URL `https://uplcm.com/4/12488501` đặt ở link tự nguyện “Ủng hộ tác giả” trên trang `/about`, không thay nút Tải/Mua.
10. **Bối cảnh Multitag (đã tắt cùng ngày) vì nó phủ quảng cáo lên cả nút bấm, chặn chuyển trang trên điện thoại.** Multitag gộp 4 định dạng xâm lấn (OnClick, In-Page Push, Vignette, Push Notifications) và không thể chọn lọc từ phía code. Cách tắt đã làm: xoá env `MONETAG_ZONE_ID` trên Render (API DELETE; API không nhận giá trị rỗng) + `flyctl secrets unset` + deploy + purge. Kiểm chứng live: trang chủ và trang free không còn thẻ `quge5`, CSP strict trở lại. `public/sw.js` vẫn giữ (vô hại khi không có tag; cần nếu bật lại). **Điều kiện bật lại:** chủ shop tắt các format xâm lấn trong dashboard hoặc tạo zone **Display Ads** riêng và gửi tag mới; sau đó đặt lại env và kiểm chứng trên điện thoại. **Quyết định chủ shop 14/12 (bản cuối, thay bản “chỉ banner hoặc link”): dùng In-Page Push (IPP) + Display Ads (banner) + SmartLink (direct link). Không dùng vignette, push notifications hay OnClick/MultiTag.** IPP là overlay nên phải thử trên điện thoại thật sau khi bật; nếu đè nút thì tắt IPP trước, giữ banner. SmartLink chỉ gắn ở vị trí tự nguyện (ví dụ “Ủng hộ tác giả”), không bao giờ thay nút Tải/Mua thật. Máy nào đã lỡ đăng ký push thì cần tắt thông báo/huỷ subscription trên trình duyệt. Nếu giao diện không hiện nút đó, mở từng zone → **Get tag** → tab cài đặt cũng có mục kiểm tra cài đặt. Chụp màn hình gửi AI nếu nhãn khác; **không tự click vào quảng cáo để thử thu nhập** (vi phạm chính sách). Lưu ý: bước này chỉ xác nhận thẻ/script được nhận diện — quảng cáo có hiện ngay hay không còn phụ thuộc fill của mạng theo khu vực/thiết bị.

## 4. Tiền & rủi ro

- Monetag trả publisher, ngưỡng rút tối thiểu **5 USD/tuần** (theo trang chủ); participate không mất phí.
- Chính sách cấm tự click/bot/traffic trả tiền click: khi thử nghiệm chỉ mở trang như người dùng bình thường, **không tự click để thử thu nhập**.
- AdSense vẫn chạy song song, unit thủ công giữ nguyên. Nếu Lighthouse/TBT xấu đi sau khi bật, tắt bằng cách xóa env — không cần sửa code.
