# ADR-0005 — Monetag bổ trợ AdSense, cùng cơ chế opt-in

- Status: Accepted (2026-12-14)
- Related: ADR-0004 (AdSense thay sponsor slots)

## Quyết định

Thêm Monetag làm mạng quảng cáo thứ hai, chạy song song AdSense, với ba ranh giới:

1. **Opt-in bằng env** `MONETAG_ZONE_ID` (số **Multitag zone id** trong thẻ head do dashboard phát — hiện `323952`; khác với `zoneId` nhúng trong `public/sw.js` là `12488060`). Khi trống/không phải số: không có script Monetag nào trong HTML, CSP không mở host mới — header byte-identical với trạng thái không quảng cáo.
2. **Không trên trang sản phẩm trả phí.** Trang free/blog/trang tĩnh được phép tải script; trang sản phẩm `price > 0` thì không — kế thừa lý do của ADR-0004: một script quảng cáo có thể chèn nội dung cạnh nút Mua hoặc thu thập tín hiệu chuyển đổi, làm hỏng trải nghiệm và rủi ro chính sách.
3. **Công bố trong quyền riêng tư** và thêm host vào allowlist/CSP có điều kiện — không tải script lén.
4. **Ba zone được chủ shop yêu cầu lắp hết ngày 14/12: In-Page Push (`MONETAG_IPP_ZONE_ID`, `nap5k.com`, zone `12488493`), Vignette (`MONETAG_VIGNETTE_ZONE_ID`, `n6wxm.com`, zone `12488500`) và SmartLink (`https://uplcm.com/4/12488501`, link ở trang giới thiệu).** Chủ shop được cảnh báo vignette là interstitial phủ giữa màn hình (loại đã chặn nút bấm khi dùng Multitag) và vẫn yêu cầu lắp; mỗi zone có env riêng để tắt độc lập ngay khi thấy chặn. Không dùng Push Notifications hay OnClick/MultiTag. Hai loader đều là file ngoài `public/monetag-ipp.js` / `public/monetag-vignette.js` (đoạn code dashboard là inline, CSP chặn inline), cùng quy tắc vị trí: trang free/blog/trang tĩnh, không bao giờ trang sản phẩm trả phí hay trang đơn hàng/thanh toán. SmartLink không thay nút Tải/Mua.
5. **CSP nới có phạm vi, không nới toàn site (quyết định 14/12).** Multitag fetch cấu hình từ domain xoay vòng (`6opo.com`, `e2ertt.com`, `vaimucuvikuwu.net` quan sát được) rồi mới chèn script/frame/image. Allowlist cố định `quge5.com` + `3nbf4.com` làm tag chết ở request đầu (headless Edge: `connect-src ... 6opo.com ... blocked`). Vì vậy response **có thẻ Monetag** mới nhận `https:` ở `script-src`/`connect-src`/`img-src`/`frame-src`; mọi response khác — nhất là trang sản phẩm trả phí/thanh toán — giữ nguyên CSP strict byte-for-byte. Dùng chính thẻ `monetagMeta()` làm marker nên tự đúng khi thẻ thay đổi. Test: `test/monetag-csp.test.js` (ba case, gồm negative-control).

## Lý do

Chủ shop muốn đa dạng hóa doanh thu quảng cáo từ lưu lượng hiện có; Monetag không thu phí tham gia và trả publisher (ngưỡng rút 5 USD/tuần). Tác động nhỏ, dễ đảo ngược: xóa env là tắt hoàn toàn. Không thay thế AdSense — AdSense vẫn giữ vị trí unit thủ công, Monetag là lớp bổ trợ tự tải theo zone.

## Hệ quả / rủi ro

- Thêm một request bên thứ ba làm chậm trang; cần đo Lighthouse/TBT sau khi bật và sẵn sàng tắt nếu gate xấu đi.
- Chính sách Monetag cấm tự click/bot/traffic trả tiền click — khi phát triển chỉ mở trang bình thường, không tự click để "thử thu nhập".
- Nếu Monetag yêu cầu `ads.txt`, thêm đúng dòng dashboard cung cấp trong một change riêng; không tự bịa id.
