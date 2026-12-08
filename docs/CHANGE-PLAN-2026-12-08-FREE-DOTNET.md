# Change plan — 2026-12-08 — Chuyển .NET SDK Portable Updater sang miễn phí

task: "Đặt price: 0 cho dotnet-sdk-portable-updater trong data/products.json (nguồn chân lý), để sản phẩm vào /free, có unit AdSense trên trang sản phẩm và rời feed GMC; mọi surface khác tự derives từ isFreeProduct."

base: b2574923

scope:
  - file: data/products.json
    region: "dotnet-sdk-portable-updater: price 149000 -> 0, free:true, priceUsd 6 -> 0 (khớp hai sản phẩm free hiện có)"
  - file: docs/CHANGE-PLAN-2026-12-08-FREE-DOTNET.md
    region: "plan này"

copy_pass:
  - "data/products.json: shortDescription/description/features/SEO/disclaimer KHÔNG nhắc giá, giảm giá, mua hay thanh toán — đã quét; không sửa"
  - "src/blog-posts/cai-dotnet-sdk-khong-admin.json: contentVi/En/De/Es/Fr/Ja/ZhCN và description* KHÔNG có '149.000'/giá/mua/buy/purchase/price — đã quét"
  - "public/locales/*.json product.copy.dotnet-sdk-portable-updater.*: chỉ mô tả tính năng, không giá — đã quét"
  - "src/ai-summaries.json: không giá"
  - "CTA blog tự derive qua productUrl()/freeProductHref() theo isFreeProduct — không hardcode link mua"

why: "Chủ sở hữu chọn .NET SDK Portable Updater làm sản phẩm thứ ba để miễn phí: ngách riêng (máy bị khóa Admin), không phải mồi upsell của 2 magnet hiện tại, có sẵn guide; đổi lại feed GMC mất 1 item (6 -> 5) và không có doanh thu trực tiếp từ sản phẩm này."

invariants_checked:
  one_flag: "chỉ đổi flag trong catalogue; src/pages.js isFreeProduct điều khiển grid, product page, /free, feed và OG image — không thêm danh sách hardcode"
  gmc: "feed chỉ chứa sản phẩm !isFreeProduct && price>0; Google không nhận price 0 cho phần mềm nên item này phải rời feed (đúng như 2 sản phẩm free hiện nay)"
  nurture: "RELATED_PAID_SLUG không trỏ tới dotnet; leads từ magnet mới rơi về pc-cleanup ở bước 2 — không cần sửa src/nurture.mjs"
  parity: "npm run ops:catalog dry-run -> diff; CI sync-catalog apply + catalog:parity + edge purge; verify /api/products khớp repo"

tests:
  existing: "test/price-flip.test.js (render cả hai trạng thái), test/free-funnel.test.js, test/free-context.test.js, test/merchant-policy.test.js"
  verify: "lint/audit/case/workflow + npm test + build; sau CI: GET /api/products, /free?product=dotnet-sdk-portable-updater, /merchant-feed.tsv, /product/dotnet-sdk-portable-updater"
  gmc_owner: "chủ sở hữu bấm Fetch now trong GMC rồi xác nhận 5 item ở trạng thái đã phê duyệt"

risk:
  wrong_behavior: "live vẫn trả 149000 do cache catalogue/edge"
  detection: "catalog:parity + kiểm tra feed và /free với cache-bust query; edge purge tự động trong sync-catalog"

verified:
  - cmd: "npm run ops:catalog (dry-run, token admin mới đọc từ Render)"
    result: "PASS — 8 local / 8 live, 8 PATCH dự kiến, không sản phẩm nào mất id/slug; .NET SDK có đúng một PATCH"
  - cmd: "npm run lint && npm run audit && npm run case && npm run workflow && npm test && npm run build"
    result: "PASS — lint 311 files; audit 36 groups 0 issues; case 494 refs; workflow 13; 957 tests/145 files; build 263 deploy files"
  - live_2026_12_08: "CI run 48004386750 (deploy-gcp + sync-catalog success). GET /api/products: dotnet price=0, active, 3 sản phẩm free. catalog:parity PASS — 8 active products khớp repo. /merchant-feed.tsv: 5 item, không còn dotnet. /free?product=dotnet-sdk-portable-updater&v=cd6e3ae7: hero đúng, 1 thẻ aria/card cho dotnet, adsbygoogle hiện. /product/dotnet-sdk-portable-updater: CTA /free?product=... thay nút mua."
  - note: "GMC Fetch now do chủ sở hữu bấm trong Merchant Center — tôi không có quyền truy cập tài khoản. Cần xác nhận 5 item vẫn ở trạng thái đã phê duyệt sau fetch."
