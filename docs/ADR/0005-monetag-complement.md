# ADR-0005 — Monetag bổ trợ AdSense, cùng cơ chế opt-in

- Status: Accepted (2026-12-14)
- Related: ADR-0004 (AdSense thay sponsor slots)

## Quyết định

Thêm Monetag làm mạng quảng cáo thứ hai, chạy song song AdSense, với ba ranh giới:

1. **Opt-in bằng env** `MONETAG_ZONE_ID` (số **Multitag zone id** trong thẻ head do dashboard phát — hiện `323952`; khác với `zoneId` nhúng trong `public/sw.js` là `12488060`). Khi trống/không phải số: không có script Monetag nào trong HTML, CSP không mở host mới — header byte-identical với trạng thái không quảng cáo.
2. **Không trên trang sản phẩm trả phí.** Trang free/blog/trang tĩnh được phép tải script; trang sản phẩm `price > 0` thì không — kế thừa lý do của ADR-0004: một script quảng cáo có thể chèn nội dung cạnh nút Mua hoặc thu thập tín hiệu chuyển đổi, làm hỏng trải nghiệm và rủi ro chính sách.
3. **Công bố trong quyền riêng tư** và thêm host vào allowlist/CSP có điều kiện — không tải script lén.

## Lý do

Chủ shop muốn đa dạng hóa doanh thu quảng cáo từ lưu lượng hiện có; Monetag không thu phí tham gia và trả publisher (ngưỡng rút 5 USD/tuần). Tác động nhỏ, dễ đảo ngược: xóa env là tắt hoàn toàn. Không thay thế AdSense — AdSense vẫn giữ vị trí unit thủ công, Monetag là lớp bổ trợ tự tải theo zone.

## Hệ quả / rủi ro

- Thêm một request bên thứ ba làm chậm trang; cần đo Lighthouse/TBT sau khi bật và sẵn sàng tắt nếu gate xấu đi.
- Chính sách Monetag cấm tự click/bot/traffic trả tiền click — khi phát triển chỉ mở trang bình thường, không tự click để "thử thu nhập".
- Nếu Monetag yêu cầu `ads.txt`, thêm đúng dòng dashboard cung cấp trong một change riêng; không tự bịa id.
