# Change plan — 2026-12-13 — đọn đường chốt: header "Mua ngay" mở form mua

## task
Trên trang sản phẩm, làm cho nút header "Mua ngay / Buy now" mở thẳng form mua
của đúng sản phẩm đó, thay vì đẩy khách về lại danh sách `/#products`.

## why (bằng chứng)
`src/pages.js` `renderProductPage()` dòng ~3182 dựng:

```html
<a class="header-cta" href="${homePrefix}/#products">Buy now ↗</a>
```

Khách đã mở trang chi tiết và bấm "Buy now" ở header — ý định mua cao nhất —
nhưng bị đưa về grid sản phẩm, phải tìm lại và bấm lần nữa. Đây là rò rỉ
chuyển đổi đúng vào nút có label mua, và cũng là affordance gắn tên "Buy" mà
không đi theo luồng `/?buy=<id>` (vi phạm `docs/PURCHASE-LINK-RULES.md`).

## scope (3 file)
- `src/pages.js` — `renderProductPage()`: tính một cặp `buyHref`/`buyLabel` dùng
  chung cho cả header CTA lẫn nút mua chính (dùng lại logic `isFreeProduct`
  đã có, không thêm helper/module mới); header CTA nhận `rel="nofollow"`.
- `test/purchase-link-contract.test.js` — thêm assertions cho header CTA
  (VI + EN) và cho sản phẩm 0đ (header CTA đi `/free?product=`, không mở form trả tiền).
- file change-plan này.

Không đụng route, CSS, giá, catalog, feed, schema, i18n dictionary hay checkout
chunk. Không đổi `data/products.json` → `n/a (no catalog change)` cho §7.6.

## invariants_checked
- **Purchase links/flow**: mọi affordance mang tên "Buy/Mua" dùng `/?buy=<id>`
  và mở form; sản phẩm 0đ dùng `freeProductHref()`; header CTA có `rel="nofollow"`
  như các link `/?buy=` khác (AGENTS.md §4 / WORKFLOW.md §7.5 canonical URL).
- **Price flip**: cùng cờ `isFreeProduct` điều khiển nhãn + href ở mọi bề mặt,
  nên flip paid⇄free không để header CTA mang trạng thái cũ (`price-flip.test.js`).
- **i18n**: `homePrefix` giữ nguyên, nhãn lấy từ `copy.buyNow`/`freeLabel(lang)`.
- **Reuse (§4.2)**: tái dùng `freeProductHref`, `freeLabel`, `isFreeProduct` và
  chính giá trị buy href của nút mua chính — không viết helper mới.

## tests
- Có sẵn: `purchase-link-contract`, `price-flip`, `storefront-i18n`, `free-price`,
  `locale-buy-contract` — chạy targeted trước, full suite sau.
- Mới: header CTA (VI/EN) phải khớp `/?buy=<id>#products` và có `nofollow`;
  không được còn `href="/#products"`; sản phẩm 0đ phải đi `/free?product=`.
- Chạy negative-control: thử assertion với href cũ `/#products` trước khi sửa
  để chứng minh test bắt đúng lỗi (thay vì test tự nhận xanh).

## risk
Nếu nhầm sản phẩm 0đ vào `/?buy=`, khách thấy form thanh toán cho món miễn phí
→ rối luồng; bắt bằng assertions free-product. Nếu bỏ `nofollow`, `/?buy=` tạo
bản trùng homepage bị GSC phạt; bắt bằng regex `rel`. Merge chạy `gtest`/`gbuild`
và `npm test` trước push.

## verified (2026-12-13)
- Negative-control trước sửa: `repro-conversion.mjs` in ra
  `href="/#products"`, `opens /?buy= false`, `nofollow false` cho cả VI/EN/free.
  Sau sửa cùng lệnh: `/?buy=p-main#products`, `/en/?buy=p-main#products`,
  `/free?product=san-pham-mien-phi`, `nofollow true` ở cả ba. Script đã xoá.
- Targeted: purchase-link-contract 5/5, price-flip 8/8, free-price 6/6,
  locale-buy-contract 4/4, storefront-i18n 30/30.
- Full: lint 324 file PASS, audit 36 nhóm PASS, case 517 refs PASS,
  workflow 16 PASS, `npm test` **1015/1015** (155 file, tăng 1 test), exit 0.
- Không đụng catalog → `n/a (no catalog change)` cho §7.6; không cần live
  parity/ops:catalog. Không đụng route/security/payment chunk → không live smoke
  bắt buộc; đây là thay đổi href của một affordance đã có.
