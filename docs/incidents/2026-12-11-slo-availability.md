# Postmortem: cửa sổ availability tháng 11/2026 (503 ngày 17–20/11, 502 ngày 25–28/11)

Viết hồi cứu ngày 2026-12-11 theo `docs/INCIDENT-TEMPLATE.md`, từ dữ liệu
Cloudflare GraphQL Analytics (`httpRequestsAdaptiveGroups`, cùng nguồn với
`scripts/slo-ingest.mjs --cloudflare`) truy vấn lại trong lượt làm việc này.
Mẫu yêu cầu điền trong 48 giờ sau sự cố; hai cửa sổ đã kết thúc ngày 28/11 nên
bản này là ghi nhận chậm — ghi rõ để không giả vờ là ghi nhận tức thời.

## Thông tin cơ bản

- **Mã incident**: INC-20261117-01 (hai đợt liên quan, ghi chung một hồ sơ truy nguyên SLO)
- **Mức độ**: P1 (đốt ngân sách lỗi SLO availability của tháng)
- **Bắt đầu (UTC)**: 2026-11-17 (bucket đầu tiên có dữ liệu edge: 10:25Z)
- **Phát hiện (UTC)**: hồi cứu 2026-12-11 qua ingest Cloudflare; trước đó
  `metrics-slo.json` của bot đã ghi `degraded` theo ngày nhưng không có
  postmortem hay xử lý cửa sổ lỗi nào được ghi nhận.
- **Khắc phục (UTC)**: không xác định được một mốc khắc phục duy nhất; từ
  2026-11-29 đến hết 2026-12-11 số 5xx bằng 0 mỗi ngày (13 ngày liên tiếp).
- **Kéo dài**: đợt 1: 17–20/11; đợt 2: 25–28/11 (theo ngày UTC, độ phân giải ngày)
- **Người chỉ huy sự cố**: không ghi nhận (xử lý hồi cứu 11/12)
- **Người tham gia**: phân tích hồi cứu bằng agent trên máy chủ shop, 11/12/2026
- **Kênh liên lạc**: issue #16 của repo, file kế hoạch đa kênh trong repo wakeup

## Ảnh hưởng

- Request lỗi 5xx theo ngày (UTC, Cloudflare adaptive — số đã làm tròn/sampling):
  đợt 1: 600 + 900 + 1.100 (503) và 500 (500) ≈ 3.100 trên ≈15.800 request;
  đợt 2: 1.500 + 1.900 + 600 + 1.300 (502) = 5.300 trên ≈10.300 request.
  Tỉ lệ lỗi theo ngày lên tới 69% (18/11) và 60% (25/11).
- Người mua bị ảnh hưởng: **chưa xác định** — dữ liệu edge không cho biết phiên
  mua nào; không truy vấn hệ thống đơn hàng trong lượt này nên không suy diễn.
- Đơn hàng bị ảnh hưởng: **không rõ** (chưa đo).
- Phương thức thanh toán bị ảnh hưởng: không rõ (chưa đo).
- Dữ liệu bị mất hoặc lộ: không ghi nhận.
- SLO bị đốt: availability đo được 93,5829% trên 130.900 request, phủ
  24,25 ngày (`partialWindow`, trạng thái `unknown` đúng kỷ luật của
  `slo-partial-window`). Tính theo tỉ trọng request, tỉ lệ lỗi 6,42% gấp
  khoảng 12,8 lần ngân sách 0,5% của mục tiêu 99,5%. Đây là ước lượng
  trọng-số-request, không phải phút downtime đồng hồ.

## Dấu hiệu và phát hiện

- Cảnh báo nào báo trước? Không có bằng chứng về cảnh báo tức thời trong hai
  cửa sổ; `metrics-slo.json` do bot ghi nhận dần cho thấy `degraded`.
- Thời gian từ lúc xảy ra tới lúc phát hiện: ~3 tuần (phát hiện hồi cứu qua
  phân tích 11/12).
- Nếu phát hiện muộn: thiếu cảnh báo theo tỉ lệ 5xx theo cửa sổ ngắn — SLO
  chỉ được nhìn ở cửa sổ 30 ngày và ở dạng snapshot degraded, không có
  ngưỡng báo sớm theo giờ/ngày như SLO.md đã định nghĩa (availability
  < 99,7% trong 24h).

## Dòng thời gian (UTC)

| Giờ | Sự kiện | Người thực hiện |
| --- | --- | --- |
| 2026-11-17 10:25 | Bucket edge đầu tiên xuất hiện trong dữ liệu (điểm bắt đầu coverage 24,25 ngày) | — |
| 2026-11-17..20 | 503 chiếm 40–69% request mỗi ngày; riêng 20/11 có thêm 500 | — |
| 2026-11-21..24 | 0 lỗi 5xx | — |
| 2026-11-25..28 | 502 chiếm 42–60% request mỗi ngày | — |
| 2026-11-28..30 | Chuỗi commit về GCP origin, origin-balancer và guidance vận hành trong git log | Chủ shop / agent |
| 2026-11-29..12-11 | 0 lỗi 5xx mỗi ngày trong dữ liệu ngày; 48h gần nhất 0 lỗi theo từng giờ | — |
| 2026-12-11 | Chạy lại ingest Cloudflare 30 ngày trên máy chủ shop thứ hai (sau khi hợp nhất token từ Render); phân rã theo ngày/giờ/path; viết postmortem này | Agent (lượt wakeup) |

Ghi cả hành động không hiệu quả: giả thuyết đầu tiên trong lượt phân tích
11/12 là "lỗi đang bùng phát hôm nay" vì số cộng dồn giữa hai snapshot buổi
sáng và buổi chiều lệch nhau lớn. Phân rã theo ngày bác bỏ giả thuyết đó:
chênh lệnh chủ yếu do sampling thích ứng của Cloudflare và cửa sổ trượt.
Bài học: không bao giờ suy diễn cửa sổ lỗi từ hai số cộng dồn ở hai thời điểm.

## Nguyên nhân gốc

Đã chứng minh được từ dữ liệu edge:

- Lỗi tập trung thành hai cửa sổ theo cụm ngày và theo mã: 503 trong
  17–20/11 (edge không có origin khỏe để chuyển request) rồi 502 trong
  25–28/11 (edge nhận kết nối/kết quả không hợp lệ từ origin). Đây là lỗi
  đường-origin/edge, không phải lỗi nghiệp vụ lan đều: 21–24/11 và từ
  29/11 trở đi bằng 0. Riêng ngày 20/11 có 500 (khoảng 500 request) là tín
  hiệu tầng ứng dụng nhỏ đi kèm.
- Path lỗi nhiều nhất: `/api/health` (360 × 503), `/` (220), sau đó là các
  path quét dò lỗ hổng quen thuộc (`/.env`, `/backup.sh`, `/src/keys.py`,
  `/credentials.xml`...) cũng nhận 502/503 trong cửa sổ origin chết —
  phần này làm phình số đếm nhưng không đổi kết luận hai cửa sổ.
- Giai đoạn này trùng thời điểm chuyển đổi hạ tầng nhiều origin
  (edge proxy bắt đầu có dữ liệu từ 17/11; các commit về GCP origin và
  origin-balancer tập trung 28–30/11). Sự cố deploy ngày 06/12 được ghi
  trong AGENTS.md cho thấy cùng một lớp cơ chế: balancer có thể ưu tiên
  origin Render khi còn "sống" dù deploy mới nằm ở Fly.

Chưa xác định được (ghi rõ để lần sau không lặp lại việc đoán):

- Cơ chế cụ thể của từng đợt (process chết, deploy dở, origin bị loại khỏi
  vòng quay, hay kết hợp) — log origin tháng 11 không còn trên máy này
  (Render app log free chỉ giữ vài giờ; lượt ingest render-logs 11/12 chỉ
  phủ 0,151 ngày).
- Đơn hàng/người mua bị ảnh hưởng thực tế (chưa truy vấn hệ thống đơn).

### Năm câu hỏi "vì sao"

1. Vì sao availability tụt xuống 93,58%? Vì 5xx dồn trong hai cửa sổ
   17–20/11 và 25–28/11 thay vì phân tán.
2. Vì sao dồn cục bộ? Vì edge nhận 503/502 khi origin không khỏe trong
   đúng các khoảng đó.
3. Vì sao origin không khỏe đúng các khoảng đó? Vì hệ thống đang trong
   giai đoạn chuyển đổi nhiều origin (edge proxy mới có dữ liệu từ
   17/11; việc ổn định origin-balancer/GCP diễn ra cuối tháng 11) —
   cơ chế chi tiết từng đợt chưa xác định được vì log origin đã hết hạn.
4. Vì sao không phát hiện sớm? Vì chỉ có snapshot SLO cửa sổ 30 ngày ở
   trạng thái degraded, không có cảnh báo theo tỉ lệ 5xx ngắn hạn và
   không có postmortem trong 48 giờ.
5. Nguyên nhân hành động được: thiếu hai lớp — (a) cảnh báo cửa sổ ngắn
   theo đúng ngưỡng sớm trong SLO.md, (b) lưu giữ log origin đủ dài để
   truy nguyên nhân. Hai việc này nằm ở mục Hành động khắc phục.

## Điều đã làm đúng

- Từ 29/11, sau chuỗi ổn định origin cuối tháng 11, hệ thống sạch lỗi
  13 ngày liên tiếp qua cả dữ liệu ngày lẫn từng giờ trong 48h gần nhất.
- Bot metrics ghi `degraded`/`unknown` trung thực thay vì tự chứng nhận
  100% (đúng invariant trong AGENTS.md) — số liệu chưa bị làm đẹp.
- Endpoint `/api/health` có owner-view giúp đối chiếu trạng thái cấu hình
  khi truy vết mà không cần đụng dữ liệu nhạy cảm.

## Hành động khắc phục

| Hành động | Loại | Người | Hạn | Trạng thái |
| --- | --- | --- | --- | --- |
| Thêm cảnh báo khi availability 24h < 99,7% hoặc 5xx theo giờ vượt ngưỡng sớm của SLO.md, gửi về kênh chủ shop đang dùng | Phát hiện | Chủ shop | 2026-12-18 | **Đã xong (13/12)**: commit `daff211` đưa cột cảnh báo sớm của SLO.md vào `scripts/lib/slo.mjs` (`evaluateSloEarlyWarnings`) và trường `earlyWarnings` trong `metrics-slo.json` hằng ngày; commit `bd987b6` nối phần gửi vào email Resend hiện có qua `scripts/growth-mail.mjs` trong workflow `growth-operator` (chủ shop chọn kênh này 13/12) — chỉ mức `critical` mới gửi mail, mức `warning` chỉ nằm trong `metrics-slo.json` để tránh spam |
| Lưu giữ access log origin tối thiểu 30 ngày (export định kỳ khỏi Render/GCP) để truy nguyên nhân khi có cửa sổ lỗi mới | Phát hiện | Chủ shop | 2026-12-25 | Hoãn theo quyết định chủ shop 13/12: dùng Cloudflare GraphQL (giữ 30 ngày, phân rã theo ngày/giờ/path trong một truy vấn) khi có đợt lỗi mới, chưa dựng hạ tầng lưu log origin |
| Để metrics-trends ingest hằng ngày tới khi coverage ≥ 30 ngày, chỉ khi đó mới kết luận SLO tháng (giữ nguyên trạng partial cho tới lúc đó) | Đo lường | Bot hằng ngày + chủ shop đối soát cuối tháng | 2026-12-17 (dự kiến đủ cửa sổ) | Đã đủ cửa sổ 18/12/2026 (xem phụ lục 18/12): cửa sổ quan sát 29,986 ngày đạt ngưỡng đủ của `slo.mjs`; kết luận tháng là breach đã chứng nhận cho cửa sổ 18/11–18/12 do hai đợt tháng 11 |
| Viết postmortem hồi cứu này từ dữ liệu Cloudflare thật | Ứng phó | Agent + chủ shop duyệt | 2026-12-11 | Đã xong |

## Bài học

- Điều gì sẽ làm sự cố này **không thể** xảy ra lần nữa? Không có biện
  pháp nào trong lượt này đảm bảo việc đó; hai hành động phát hiện ở trên
  biến sự cố lặp lại thành sự cố được nhìn thấy trong vài giờ thay vì
  vài tuần.
- Điều gì sẽ làm nó **nhỏ hơn** nếu xảy ra lần nữa? Cảnh báo cửa sổ ngắn
  (availability 24h < 99,7%) để xử lý origin trước khi đốt hết ngân sách lỗi.
- Điều gì sẽ làm đội **phát hiện nhanh hơn**? Phân rã 5xx theo ngày/giờ/path
  ngay khi snapshot chuyển degraded — việc này chỉ mất một truy vấn
  GraphQL như lượt 11/12, khi log origin còn giữ được dữ liệu.

## Phụ lục

- Nguồn số: Cloudflare GraphQL `httpRequestsAdaptiveGroups`
  (`requestSource=eyeball`, cửa sổ 30 ngày tới 2026-12-11T16:25Z):
  130.900 request, 8.400 lỗi 5xx, availability 93,5829%, errorRate 6,4171%,
  coverage 24,25 ngày từ 2026-11-17T10:25Z. Số đếm của dataset thích ứng là
  ước lượng đã làm tròn theo bucket, có thể nhiễu giữa các lần chạy.
- Lệnh tái lập: `npm run slo:ingest:cloudflare:30d` rồi `npm run slo:check`
  trong repo store (token/zone lấy từ `.env`, nguồn chuẩn là env của Render).
- Cập nhật 2026-12-13 (lượt wakeup #16, dry-run không ghi bằng chứng):
  134.290 request, 6.800 lỗi 5xx, availability 94,94%, coverage 25,865 ngày
  (`partialWindow`, từ 2026-11-17T10:25Z tới 2026-12-13T07:10Z). Số lỗi cộng
  dồn không tăng so với snapshot 12/12 (6.800 trên 134.050 request) — trong độ
  nhiễu sampling thích ứng của Cloudflare, không có bằng chứng về đợt 5xx mới.
  Cửa sổ đủ 30 ngày vào khoảng 17/12; hai đợt lỗi tháng 11 lần lượt ra khỏi
  cửa sổ 30 ngày từ ~17/12 (503) và ~25/12 (502), nên availability đo được sẽ
  tự hồi phục nếu chuỗi sạch lỗi tiếp tục — kết luận SLO tháng chỉ được rút
  khi coverage đủ, đúng kỷ luật `slo-partial-window`. Kế hoạch thay đổi:
  `docs/CHANGE-PLAN-2026-12-13-SLO-POSTMORTEM-UPDATE.md`.
- Cập nhật 2026-12-18 (lượt wakeup #16, ingest thật + khoan theo ngày ×
  edge × origin): 164.450 request, 6.130 lỗi 5xx, availability 96,2724%,
  errorRate 3,7276%, coverage 29,986 ngày (18/11/2026T01:50Z–18/12/2026T01:30Z)
  — đạt ngưỡng cửa sổ đủ 95% (28,5 ngày) trong `scripts/lib/slo.mjs` nên hai
  chỉ số thành breach đã chứng nhận. Phân rã: 502 ← origin 0 ngày 25–28/11
  (1.480+1.300+1.290+630, cộng 20 ngày 24/11), 503 ← origin 503 ngày 18–19/11
  (660+510), 500 ngày 20/11 (240); **0 lỗi 5xx từ 29/11 đến 18/12/2026 —
  20 ngày sạch liên tiếp**, không có đợt lỗi mới. Trước khi đăng ký corrective,
  `npm run slo:check` exit 1 (`BREACH: availability, errorRate`) — snapshot
  bot cuối cùng trong git là 15/12, khớp thời điểm coverage vượt ngưỡng đủ.
  Đã đăng ký corrective cho availability/errorRate trong
  `metrics-slo-corrective.json` (trỏ về bản postmortem này và issue #16);
  `slo:check` về exit 0 ở trạng thái degraded và `metrics-slo.json` vẫn giữ
  nguyên giá trị breach). Kế hoạch thay đổi:
  `docs/CHANGE-PLAN-2026-12-18-SLO-AVAILABILITY.md`. Cụm 503 ra khỏi cửa sổ
  30 ngày từ 18–20/12 và cụm 502 từ 25–28/12; nếu chuỗi sạch lỗi tiếp tục,
  cửa sổ đo được sẽ tự hồi phục — chỉ kết luận khi số đo thật tới.
- Cập nhật 2026-12-19 (lượt wakeup #16, ingest thật + khoan theo ngày ×
  edge × origin): ingest Cloudflare 30 ngày ghi 172.640 request, 5.110 lỗi
  5xx, availability 97,0401%, errorRate 2,9599%, coverage 29,990 ngày
  (2026-11-19T05:25Z–2026-12-19T05:10Z) — vẫn là breach đã chứng nhận, cửa
  sổ đủ. Drill chạy trước đó vài phút (cùng truy vấn; số đếm thích ứng có
  nhiễu giữa các lần chạy) cho 172.140 request, 4.980 lỗi 5xx,
  availability 97,1070%, phân rã: 503 ngày 19/11 (10), 500 ngày 20/11 (240),
  502 origin=0 các ngày 24–28/11 (20+1.480+1.300+1.290+630), và một bucket
  mẫu edge=503 origin=0 count=10 ngày 18/12/2026 — điểm khác duy nhất so
  với drill 18/12, vốn kết thúc lúc 01:30Z nên chưa thấy bucket này. Ngoài
  bucket mẫu 10 request đó, không có đợt lỗi mới: toàn bộ lỗi còn lại trong
  cửa sổ đều thuộc hai đợt tháng 11; cụm 502 ra khỏi cửa sổ 30 ngày khoảng
  25–28/12. `slo:check` exit 0 ở trạng thái degraded với corrective đã đăng
  ký từ 18/12 — lượt này chỉ cập nhật câu drill trong
  `metrics-slo-corrective.json` cho khớp số đo hôm nay và làm mới
  `metrics-slo.json`; dueDate 2026-12-25 giữ nguyên. Kế hoạch thay đổi:
  `docs/CHANGE-PLAN-2026-12-19-SLO-AVAILABILITY.md`.
- Release đang chạy tại thời điểm sự cố: không xác định được hồi cứu
  (không còn log deploy tháng 11 trên máy phân tích).
- `deploy/canary.sh status` tại thời điểm sự cố: không ghi nhận.
