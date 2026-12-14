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
5. Zone vừa tạo có **Zone ID dạng số** (ví dụ `9449495`) trong danh sách zone/script mẫu. Đây là giá trị cần dùng; `data-sdk` luôn là `show_<Zone ID>`. Tại thời điểm 14/12/2026, file `sw.js` do Monetag phát cho shop đã chứa sẵn `zoneId: 12487921` (và `domain: 3nbf4.com`) — dùng chính số này làm `MONETAG_ZONE_ID`; không tạo zone khác.

## 3. Đặt env (Render là nguồn sự thật)

6. Render → service `sonvudev-store` → Environment → thêm:
   `MONETAG_ZONE_ID=<số zone id>`
   Lưu → service restart. `env-sync` (15 phút/lần) tự mang sang Fly/GCP.
7. Kiểm chứng sau deploy:
   - `curl -s https://sonvudev.com/ | grep libtl.com` → thấy `data-zone="<id>"` (trang chủ/blog/trang free).
   - `curl -s https://sonvudev.com/product/pc-cleanup | grep libtl.com` → **không có kết quả** (trang trả phí cấm script quảng cáo).
   - `curl -sI https://sonvudev.com/ | grep -i content-security-policy` → `script-src` có `https://libtl.com` chỉ khi env đã đặt.
   - Nếu Monetag yêu cầu `ads.txt`, thêm đúng dòng dashboard cung cấp trong change riêng — không tự bịa.

## 4. Tiền & rủi ro

- Monetag trả publisher, ngưỡng rút tối thiểu **5 USD/tuần** (theo trang chủ); participate không mất phí.
- Chính sách cấm tự click/bot/traffic trả tiền click: khi thử nghiệm chỉ mở trang như người dùng bình thường, **không tự click để thử thu nhập**.
- AdSense vẫn chạy song song, unit thủ công giữ nguyên. Nếu Lighthouse/TBT xấu đi sau khi bật, tắt bằng cách xóa env — không cần sửa code.
