# 0004 — Google AdSense thay thế sponsor slots affiliate

| Trường | Giá trị |
| --- | --- |
| Trạng thái | Accepted (2026-12-07) |
| Liên quan | 0002 (không analytics bên thứ ba), `src/pages.js` (`renderAdSenseUnit`, `adsenseMeta`), `src/app.js` (CSP, `/ads.txt`), `WORKFLOW.md` §7.5 mục Sponsor, `docs/ADSENSE-SETUP.md` |

## Bối cảnh

Từ 2026-12-01 site đặt sponsor slots first-party: link affiliate Shopee
scoped theo sản phẩm (USB cho Spark, chuột cho MouseWheel) — thu nhập theo
đơn hàng hoàn tất (CPS), không theo click. Ngày 2026-12-07 chủ sở hữu quyết
định chuyển hẳn sang mạng quảng cáo trả theo click (Google AdSense), thay
toàn bộ sponsor slots, và là người trả không tốn phí tham gia (nhà quảng cáo
trả cho publisher theo click/hiển thị).

## Quyết định

1. **Mạng duy nhất: Google AdSense**, chạy opt-in bằng env:
   `ADSENSE_CLIENT=ca-pub-<publisher-id>`, `ADSENSE_SLOT=<ad-unit-id>`.
   Chưa đặt (hoặc đặt sai định dạng) thì không script quảng cáo nào được tải,
   CSP không mở domain AdSense nào, và không khối quảng cáo nào render —
   trạng thái riêng tư mặc định của site giữ nguyên cho tới khi chủ sở hữu
   tạo tài khoản được duyệt và đặt env trên từng host.
2. **Thay toàn bộ sponsor slots**: các vị trí accessory/official/picks trên
   trang sản phẩm free và bài guide gộp thành **một** ad unit responsive ở
   vị trí official (sau khối nội dung, trước FAQ). Blog index/bài thường và
   placeholder trang tĩnh dùng cùng unit. Trang sản phẩm trả phí không đặt
   quảng cáo (như trước đây không đặt sponsor).
3. **Hệ thống affiliate first-party giữ lại trong code nhưng không render**:
   `SPONSORS_JSON`/`SPONSOR_*`, slug scoping, `/go` click counter vẫn hoạt
   động nếu cấu hình lại (cho giao dịch trực tiếp sau này); mặc định triển
   khai mới không còn đường nào gọi tới chúng từ bề mặt trang.
4. **`/ads.txt`** được server phát động (dòng `google.com, pub-<id>, DIRECT, …`)
   khi đã cấu hình, để không phải hardcode publisher id vào repo.

## Hệ quả

- CSP mở thêm 4 host AdSense **chỉ khi** `ADSENSE_CLIENT` được đặt (script,
  frame, img, connect). Lighthouse vẫn báo cáo byte bên thứ ba nhưng gate
  không fail vì bên thứ ba (đã thiết kế như vậy).
- Chính sách bảo mật phải kê khai Google AdSense là bên thứ ba xử lý cookie
  quảng cáo (đã thêm vào §5). Người dùng EEA cần CMP đạt chứng nhận của
  Google nếu muốn quảng cáo cá nhân hoá — việc bật/tắt nằm trong dashboard
  AdSense của chủ sở hữu.
- Rủi ro tài khoản: cấm tự click quảng cáo của chính mình và cấm kêu gọi
  người khác click — Google khoá tài khoản vĩnh viễn khi phát hiện. Hướng
  dẫn vận hành nằm ở `docs/ADSENSE-SETUP.md`.
- Doanh thu/AdSense không xuất hiện cho tới khi tài khoản được duyệt và env
  được đặt trên từng origin; khoảng trống doanh thu giữa affiliate cũ và
  AdSense mới là chủ đích của quyết định này.
