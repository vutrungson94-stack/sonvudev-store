# Change plan — CSP chặn Multitag, quảng cáo không hiện (14/12/2026)

## task
Mở CSP **chỉ cho response có thẻ Monetag Multitag** để tag tải được cấu hình và chèn quảng cáo; giữ nguyên CSP nghiêm ngặt trên mọi trang khác, đặc biệt trang sản phẩm trả phí/thanh toán.

## scope
- `src/app.js` — middleware CSP (~447–488): dựng hai biến thể (strict + ad) từ cùng một mảng directive; chỉ override header khi `res.send` thấy thẻ `monetagMeta()` trong HTML. Không đổi logic env-gate hay nơi chèn thẻ.
- `test/monetag-csp.test.js` — test mới: trang có thẻ nhận CSP mở; trang trả phí và khi env trống vẫn nhận CSP strict; kiểm chứng bằng request thật qua `createApp()`.
- `docs/MONETAG-SETUP.md` — ghi rõ vị trí nút Installation check và lý do CSP phải mở `https:` ở trang free.
- `docs/ADR/0005-monetag-complement.md` — ghi quyết định nới CSP có phạm vi, không mở toàn site.

## why
Edge headless trên trang chủ báo dứt khoát:
`Connecting to 'https://6opo.com/88/323952?dmn=quge5.com' violates ... connect-src ... The action has been blocked.`
`Fetch API cannot load https://6opo.com/88/323952?dmn=quge5.com. Refused to connect because it violates the document's Content Security Policy.`
Tag `quge5.com/88/tag.min.js` tải được (200/114891 byte) nhưng phải fetch cấu hình từ domain động (`6opo.com`, `e2ertt.com`, `vaimucuvikuwu.net`) rồi mới chèn script/frame quảng cáo. CSP hiện chỉ cho `quge5.com` + `3nbf4.com` nên tag chết ngay bước đầu — đó là lý do "có thẻ trong HTML nhưng không thấy quảng cáo".

## invariants_checked
- ADR-0004/0005: thẻ quảng cáo vẫn chỉ phát sinh khi `MONETAG_ZONE_ID` là số; **trang trả phí không có thẻ** (`pages.js:3203` dùng `isFreeProduct`) nên cũng không nhận CSP nới — kiểm chứng bằng test.
- `test/ai-discovery.test.js`: `script-src 'self'` + nonce mỗi response + không `unsafe-inline` — giữ nguyên.
- Routing/i18n/cache/không đổi; chỉ header CSP trên response có thẻ.
- Không thêm domain cố định nào vào allowlist audit (dùng scheme `https:` có phạm vi, không gõ domain ngoài).

## tests
- existing: `test/monetag.test.js`, `test/ai-discovery.test.js`, `test/google-reviews.test.js`, `npm run audit` (allowlist).
- added: `test/monetag-csp.test.js` — (1) `/` có thẻ và CSP chứa `https:` ở script/connect/frame/img; (2) `/product/<paid>` không có thẻ và CSP KHÔNG chứa `https:`; (3) env trống thì `/` cũng strict.
- changed: none.

## risk
- **wrong_behavior**: CSP nới trên trang thanh toán → lỗ hổng. Phát hiện: test (2) + live smoke `curl -sI https://sonvudev.com/product/pc-cleanup`.
- **wrong_behavior**: marker không khớp HTML đã render → quảng cáo vẫn chết. Phát hiện: test (1) + edge headless lại sau deploy (không còn dòng `connect-src ... blocked`).
- **roll_back**: `git revert <sha>`, không `reset --hard`.

## baseline (trước khi sửa)
`npm run lint` PASS 329 · `npm run audit` PASS 36/0 · `npm run case` PASS 521 · `npm run workflow` PASS 16 · `npm test` PASS 158 file · headless Edge: 2 lỗi CSP chặn `6opo.com` ( repro ).
