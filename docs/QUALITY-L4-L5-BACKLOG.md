# Quality / L4–L5 backlog (evidence-based)

Đánh giá dựa trên **codebase + gate/test/build hiện tại**, không dựa vào tuyên bố trong MD. Mục tiêu: từng bước từ **L3 cao / tiệm cận L4** lên **L4**, tạo nền cho **L5 (Optimizing, mức tổ chức)**.

> Lộ trình nâng cấp chi tiết theo giai đoạn (kèm tiêu chí nghiệm thu đo được) nằm ở
> [`CMMI-L5-ROADMAP.md`](CMMI-L5-ROADMAP.md). File này giữ danh sách việc cụ thể;
> file kia giữ mức trưởng thành và thứ tự nâng cấp.

## Đã hoàn thành (đợt này)
- [x] **GSC merchant listings**: bổ sung `applicableCountry` + `returnMethod` trong `MerchantReturnPolicy` và `shippingDetails` (`OfferShippingDetails`, phí 0 cho sản phẩm số) cho `Product`/`Offer`; có contract test. Giữ nguyên quyết định **không** phát `AggregateRating`/sao (self-collected không đủ điều kiện rich result, test `review.test.js` chặn).
- [x] Phân biệt **CTA mua** (`/?buy=<PRODUCT_ID>` + `openPurchaseForm`) vs **khám phá/liên quan** (trang sản phẩm locale). Sửa blog “Sản phẩm liên quan” → trang sản phẩm.
- [x] Chuẩn hóa rewrite `/product/<slug>` trong nội dung blog: mặc định discovery → trang sản phẩm; CTA mua rõ ràng (`data-buy`/`data-purchase`/class buy/purchase/checkout, hoặc text mua rõ ràng) → checkout.
- [x] Contract tests: store grid, trang sản phẩm SSR (nút mua chính + sản phẩm khác), blog related + blog body intent.
- [x] Cập nhật `AGENTS.md §4.1`, `WORKFLOW.md`, `docs/PURCHASE-LINK-RULES.md`.
- [x] Gates xanh: lint/case/workflow/audit, `npm test` (568/74), `_Tests/gtest.ps1`, `_Build/gbuild.ps1`, `_Sync`.

## Đợt 2026-11-12 — GSC trùng lặp + nền L4/L5
- [x] **GSC trùng lặp**: `rel="nofollow"` cho mọi `/?buy=` (byte-identical với `/`),
      308 chuẩn hoá trailing slash `/x/` → `/x`. Test `test/trailing-slash.test.js`.
      RCA: `docs/rca/2026-11-12-gsc-duplicate-urls.md`; ADR: `docs/ADR/0001`.
- [x] **Coverage gate**: `npm run coverage` (lines 70 / branches 60 / functions 70;
      đo được 89,3 / 73,2 / 81,5). CI chạy sau `test`.
- [x] **Bỏ metric tự chứng nhận**: `defect-escape.mjs` báo `unknown`; `metrics.mjs`
      không đưa `null` về `0`.
- [x] **Quản trị**: `.github/CODEOWNERS`, `.github/pull_request_template.md`, `SECURITY.md`.
- [x] **ADR + RCA**: `docs/ADR/` (3), `docs/rca/` (template + 1 RCA).

## GSC / Merchant Center theo dõi
- **“Đã thu thập dữ liệu – hiện chưa được lập chỉ mục” (Crawled – currently not indexed), 0 trang bị ảnh hưởng**: không phải lỗi code; là tín hiệu Google đã crawl nhưng chưa chọn index. Theo dõi thêm trong GSC; nếu số trang tăng, kiểm tra canonical/noindex/nội dung mỏng/trùng lặp và internal links. Không “sửa” bằng cách thêm trang mỏng hoặc gỡ noindex sai.
- **“Cải thiện giao diện mục”**: `aggregateRating`/`review` là **tùy chọn**; codebase chủ động không phát star rating. Chỉ xem lại nếu có nguồn review đủ điều kiện và quyết định sản phẩm mới.
- **Merchant Center “Trình bày sai” / “Các phương thức kinh doanh không được chấp nhận”**: xem `docs/MERCHANT-CENTER-MISREPRESENTATION-REMEDIATION.md`. **Đợt 2026-11-14:** tìm thấy live Supabase lệch repo (claim “giảm 33% cho 100 khách đầu tiên”, badge “Ưu đãi sớm”, badge “Safe Edition v4.3” khi version 4.4) dù repo đã dọn claim; `npm run ops:catalog`/`:apply` chính là bước bị bỏ sót. Đã dọn claim ở products/blog/locales/seed, checkout hiển thị giá (giá/currency/quy đổi PayPal/cách nhận/hoàn tiền) trước nút thanh toán, một Offer duy nhất ở node `Product`, `deliveryTime` 0 ngày, danh tính “Doanh nghiệp cá nhân”. Postmortem: `postmortems/2026-11-14-gmc-misrepresentation.json`; RCA: `docs/rca/2026-11-14-gmc-misrepresentation.md`. Gate mới: quét claim product data/blog/locales + test checkout giá + invariant repo↔live (`WORKFLOW.md §7.6`, `AGENTS.md §4`). Chủ sở hữu phải: `npm run ops:catalog:apply` sau deploy, đối chiếu live, GSC “Validate fix”, chạy lại xác minh.

## P1 (tiếp theo, kỹ thuật)
- [ ] Contract test cho mọi locale route mua/khám phá trên `/product/:slug` và `/en/*`/`/<lang>/*` (khi có fixture đủ nhẹ). Khóa hành vi `?buy` handler client khi product không load kịp / không tồn tại (toast/fallback an toàn, không form sai).
- [ ] Audit nội dung blog mới: CTA mua phải dùng `data-buy`/`btn-buy`; PR/review checklist.
- [ ] Kiểm tra `public/related.js` (client fallback “other products”) dùng link mua hay discovery — phải khớp invariant discovery.

## P2 (governance / rủi ro)
- [x] **Permissions-Policy warnings** (`attribution-reporting`, `private-aggregation`, `join-ad-interest-group`, `run-ad-auction`, `browsing-topics`): app no longer emits those Chrome-unrecognized features; current app header `camera=(), microphone=(), geolocation=()`. Production `/free` verified no `permissions-policy` extras; `checks` `46862004698` green. Still check **Cloudflare/edge Transform Rules/Response Headers** if warnings reappear; only change policy intentionally.
- [x] **`ERR_BLOCKED_BY_CLIENT` cho `cloudflareinsights.com` beacon**: *đã xử lý 2026-11-10 — **bỏ hẳn beacon**, không còn `public/cf-beacon.js`.* Nó là 10 KB JavaScript bên thứ ba có polyfill `Array.prototype.at/findLast/includes` (Lighthouse: "Legacy JavaScript") và cache TTL 1 ngày ("Use efficient cache lifetimes"). RUM của chính shop (`public/quality.js` → `/api/quality`, `navigator.sendBeacon`) đếm lượt xem trên **cùng origin**, chống được proxy/VPN và trình chặn tracker. Muốn đưa lại: thêm tag vào `analyticsMeta()` (`src/pages.js`) + mở lại `static.cloudflareinsights.com` trong CSP (`src/app.js`) + `CF_WEB_ANALYTICS_TOKEN` trong env. Giá: hai cảnh báo Lighthouse quay lại.
- [x] **GA4 `www.googletagmanager.com/gtag/js` và `public/ga.js`**: *đã bỏ hẳn 2026-11-10.* 499 là mã "client đã đóng request" (nginx/Cloudflare dùng khi trình duyệt ngắt kết nối); request analytics phát trong lúc trang còn tải bị hủy khi khách bấm sang trang khác. Trì hoãn tới sau `load` không giải quyết được `ERR_BLOCKED_BY_CLIENT` của trình chặn tracker. `test/analytics-defer.test.js` giờ kiểm tra điều ngược lại: trang **không** nạp script bên thứ ba và CSP không mở cho `googletagmanager.com`. Đừng khôi phục `GA4_MEASUREMENT_ID` trong `.env.example` hay `docs/OWNER-CHECKLIST.md`.
- [ ] **Hardcode governance**: tập trung endpoint/CSP allowlist/brand defaults vào config có schema/contract test; giữ hardcode không thể dynamic an toàn. Thêm gate phát hiện secret-like/domain bypass mới khi có thiết kế rõ.
- [ ] **Orphan/dead-code (evidence-based)**: trước khi xóa, cần 3 tín hiệu — không có import/runtime path, không có contract build/test/public asset, có xác nhận owner. Ứng viên cần rà soát thêm (không xóa trong đợt này): log/build-report artifacts ngoài gitignore, script ít dùng, nhánh tương thích cũ. *Không có orphan “chắc chắn chết” được xác nhận an toàn ở đợt hiện tại.*

## P3 (L4/L5, tổ chức/quy trình)
- [ ] **Đa nền tảng toolchain**: `_Build/_Tests/_Sync` thiên PowerShell/Windows; bổ sung CI/harness tương đương Linux/macOS nếu mục tiêu enterprise đa nền tảng.
- [ ] **Đo lường L4**: baseline KPI (lead time, change failure rate, escaped defects, MTTR, flaky test rate, gate/build pass rate), lưu lịch sử có kiểm soát, ngưỡng cảnh báo.
- [ ] **Nền L5**: causal analysis sau defect escape, SPC/control limits cho quy trình chọn lọc, defect prevention actions có owner/date/evidence, tối ưu hóa dựa dữ liệu. Cần bằng chứng cấp tổ chức, không chỉ repo.

## Console errors (đã phân tích)
- `Loading the font 'data:font/woff2;base64,...' violates font-src 'self'`: current CSP `font-src 'self' data:` because `public/styles.css` inlines fonts `data:font/woff2`; if console still shows old `font-src 'self'`, hard refresh/production redeploy.
- `space-grotesk-latin.woff2 preloaded but not used`: external preload does not match inlined `@font-face src:data` on `public/styles.min.css`; it can remain a warning, but don't switch back to external-only fonts because CLS returns. `as=font`, `type=font/woff2`, `crossorigin` are correct.
- Extension `cai-dotnet-sdk-khong-admin` connection error: ngoài app, không ảnh hưởng nghiệp vụ; chỉ noise debug.
- Permissions-Policy unrecognized features: removed from app `src/app.js`; if warnings reappear, check Cloudflare/edge injection, not app code.
- `cloudflareinsights` beacon `ERR_BLOCKED_BY_CLIENT`: chỉ mất analytics trên client chặn; không ảnh hưởng mua hàng.

## Đợt 2026-11-14 — GMC trust + repo↔live parity (L5 một phần)

- [x] **Live↔repo parity được ghi vào quy trình**: `WORKFLOW.md §7.6` (product data/copy → `ops:catalog` → `ops:catalog:apply` → verify `GET /api/products`/trang/feed), `§7.5` no-regress, `AGENTS.md §4` invariant. Live stale + repo xanh = đỏ.
- [x] **Gate theo dữ liệu sống không chỉ theo file tĩnh**: quét claim trong product data/blog/seed; test checkout giá; test một Offer + deliveryTime.
- [x] **Causal analysis xảy ra thật**: postmortem + RCA cho sự cố GMC (8/8 sản phẩm, 100%, xác minh bị chặn), thay vì chỉ viết remediation checklist.
- [x] **Checkout minh bạch trước khi cam kết** (giá/currency/quy đổi/cách nhận/hoàn tiền) — điều kiện "Giá và điều kiện giao dịch không trung thực".
- [ ] **DORA/SLO/defect-escape đo thật**: vẫn `unknown`/`sampleSize` thấp; cần 30 ngày log edge + defect tracker thật. Không claim L4/L5 đạt khi chưa đo được.
- [ ] **Monthly review đọc trạng thái GMC/GSC**: owner chạy `npm run ops:catalog:apply` sau deploy + GSC Validate fix + xác minh lại; verification xanh mới đóng sự cố.


## Đợt 2026-11-14 — L5 batch 2 (đo lường, backup, build chắc chắn)

- [x] **DORA đo thật (90 ngày, 35 deploys)**: deploymentFrequency 2.72/tuần, leadTime 0.01 ngày, changeFailureRate 11.4%, mttr 1.3 ngày. Trước đó script báo 0 deploy vì thiếu thẻ; giờ dùng `for-each-ref`; baseline `metrics-baseline.json` đã cập nhật về số thật (loại `unknown → 0`).
- [x] **Deterministic build**: transparency `public/build-report.json` không còn wall-clock (`builtAt` = commit date) và bị loại khỏi `filesSha256` (nó là output của chính build nên không tồn tại fixed point). Hai build liên tiếp cùng source cho cùng `tree-sha256` (đã verify).
- [x] **Backup restore drill**: `scripts/backup-drill.mjs` — backup JSON parse được, `products`/`orders` Supabase khớp số dòng với live (read-only `Prefer: count=exact`), restore mô phỏng byte-identical, chạy `npm run backup:drill`. RUNBOOK §8 + PROCESS.md §10 (monthly review) đã ghi.
- [x] **Process SLOs**: `docs/PROCESS-SLO.md` — CI wall time, flaky test rate, gate/build pass rate, restore drill, MTTR, deploy success… kèm nguồn đo (hoặc `unknown`).
- [x] **Traceability matrix**: `docs/TRACEABILITY.md` — yêu cầu → test → release; defect-prevention loop (GSC/GMC RCA) có bằng chứng.
- [ ] Chưa làm (P1/P2 còn lại): tách `app.js` (dynamic import, cần wave riêng), E2E + axe gates, SPC ≥25 điểm, escape rate từ defect tracker thật, monthly review đọc SLO/GSC/GMC tự động.

## Đợt 2026-11-16 — đóng lỗ đo lường + L5 wave E2E/axe

- [x] **SLO ingest từ Render metrics**: `npm run slo:ingest` đọc
      `/metrics/http-requests?aggregateBy=statusCode` và `/metrics/http-latency`,
      ghi `logs/last-availability.json`, `logs/last-error-report.json`,
      `logs/last-latency.json`. `npm run slo:check` đọc lại. Có unit test cho
      phần tính (5xx, status label, đổi ms→s, max p95). Chưa chạy thật vì
      `RENDER_API_KEY`/`RENDER_SERVICE_ID` chưa có giá trị; khi có key, chạy
      `npm run slo:ingest` để lấp 5/7 chỉ số.
- [x] **DORA**: baseline mới 2.88 deploy/tuần, CFR 16.2% (6/37), MTTR 1.5 ngày;
      RCA `docs/rca/2026-11-16-dora-cfr-regression.md` ghi rõ CFR hiện là
      **proxy commit-prefix**, không phải sự cố production. Không đưa
      `dora:check` vào CI cho tới khi định nghĩa lại.
- [x] **Defect escape**: thêm label `caught-defect` + hai issue template
      (`escaped-defect.yml`, `caught-defect.yml`); `defect-escape.mjs` đếm cả
      hai nguồn. Hiện 0/0 → `escapeRate: null` (unknown, trung thực).
- [x] **SPC**: `metrics-trends.yml` chuyển sang **daily** (25 điểm trong 25
      ngày thay vì 25 tuần); `spc-control-chart.mjs` gắn `sufficient` và cảnh
      báo khi `n < 25` nhưng không fail CI (giới hạn thời gian, không phải lỗi).
- [x] **E2E purchase flow**: `npm run e2e:check` — server thật, tạo sản phẩm,
      trang vi/en, đặt đơn, đọc lại đơn, blog feed. Có trong `checks`.
- [x] **axe gate**: `npm run axe:check` — axe-core 4.10.2 qua npx, 0 violation
      trên `/`, `/en/`, `/blog` của fixture shop; `AXE_REQUIRE_CHROME=1` trong
      CI để thiếu Chrome là lỗi. Có trong `checks` (một Node leg).
- [x] **Render key/id**: `npm run render:service-id` liệt kê `srv-...` theo tên
      service; `scripts/render-service-id.mjs`.
- [ ] Còn lại (tính tới 2026-11-16): thêm 5 GitHub secrets (`RENDER_API_KEY`,
      `RENDER_SERVICE_ID`, `RESEND_API_KEY`, `SUPPORT_EMAIL`, `EMAIL_FROM`;
      `APP_URL` đã có), chạy `npm run slo:ingest` thật, chờ 25 điểm SPC, gắn label
      defect khi có sự cố, push để CI chạy E2E/axe, rồi tách `app.js`. Mục nào đã
      đóng từ 2026-11-29 xem đợt cuối file này.

## Đợt 2026-11-29 — archive thành dọn DB thật + nhất quán nguồn số liệu

Kế thừa đánh giá L4/L5 ngày 28/11. Không đổi verdict: vẫn **L4 một phần + cơ chế
L5-local**, chưa có SCAMPI và chưa có chu kỳ đo cải tiến đầy đủ.

- [x] **Archive đơn hàng có tác dụng thật**: `archive-orders.yml` phân trang hết
      `/api/admin/orders`, lọc theo `deliveredAt` (status "delivered" không tồn tại),
      đăng GitHub Release **trước**, rồi gọi `DELETE /api/admin/orders/:id` để xoá
      bản ghi Supabase — mục tiêu giảm 500 MB DB giờ mới được đáp ứng. Route admin,
      idempotent (404 lần 2), log audit `admin=… order=…`. Test: `test/order-archive.test.js`.
- [x] **SLO một nguồn**: `services/sonvudev-store.json` + `SLA.md` + artifact
      `metrics-service-catalog.json` căn về `scripts/lib/slo.mjs` / `docs/SLO.md`
      (99,5% availability, p95 400 ms, MTTR 4 giờ). `AGENTS.md` 35 nhóm audit,
      `PROCESS.md` 7 dependency / 35 nhóm audit — khớp `npm run audit`.
- [x] **Locale edge khớp app**: Worker dùng `zh-CN` thay vì `zh`, cùng registry
      `src/i18n-registry.mjs`; trang bảo trì localized không rơi về tiếng Việt.
- [x] **Dọn tài liệu analytics lỗi thời**: bỏ GA4 khỏi `.env.example` và
      `docs/OWNER-CHECKLIST.md`; `docs/SLO.md`, `docs/QUALITY-L4-L5-BACKLOG.md`,
      `docs/CMMI-L5-ROADMAP.md` ghi đúng thực tế: **không có script bên thứ ba**,
      RUM là `/api/quality` cùng origin. `test/analytics-defer.test.js` chặn tái phát.
- [x] **Gate sau đổi**: lint/audit/case/workflow/metrics/coverage/build xanh;
      `npm test` 735/735 (109 file); `_Tests/gtest.ps1`, `_Build/gbuild.ps1`,
      `_Sync -DryRun` xanh. Chi tiết: `docs/CHANGE-PLAN-2026-11-29-ARCHIVE-CONSISTENCY.md`.

## Đợt 2026-12-01 — fallback grid + mồi free + cơ chế quan sát (rev 1–3)

- [x] **Fallback grid** (`public/app.js`): fetch `/api/products` lỗi không còn xóa thẻ SSR; đánh dấu `document.body.dataset.catalogue = "degraded"` và toast nhẹ. Test `test/product-grid-fallback.test.js` (3 test).
- [x] **Mồi miễn phí** (`/free`, `/api/free-download`): landing SSR 7 locale, email + consent rõ ràng, presigned R2 URL, `free_leads` table với outbox fallback, email chào mừng qua Resend/outbox, rate limit riêng. Không đụng `/api/checkout` hay `/?buy=`.
- [x] **Báo cáo quan sát trung thực**: `scripts/lib/slo.mjs` có `summarizeSLOs()` (`ok/degraded/breach`); `sla-monitor.mjs` dùng chung; `car-gate.mjs` fail các CAR mới quá 14 ngày và grandfather 4 record legacy; CI chạy `slo:check`, `sla:check`, `car:check`, `artifact:budget`.
- [x] **Capacity/paid-ready**: `config/capacity.json` + `scripts/lib/capacity.mjs`, tier đang `free`, adapter Redis/queue/autoscale khai báo sẵn nhưng không gọi.
- [x] **Dọn artifact**: 29 zip release + 12 Lighthouse JSON thử nghiệm bị xóa, giữ `package-0.0.0-2147a47.*` và `lh-final.json`; `.gitignore` chặn tái xuất hiện.
- [x] **Blog ảnh**: bài USB capacity thêm 4 ảnh WebP (`public/img/spark-capacity-tester/SCT1..4.webp`) minh họa giao diện và các menu tùy chọn; ảnh chụp từ TrueCapacityTester (`src/images/SCT1..4.gif`, 766×832), chuyển sang WebP lossless (~209 KB/ảnh).

## Owner tasks còn mở (không làm bằng code)

- [ ] Gán label `escaped-defect`/`caught-defect` cho GitHub Issues và đóng 4 CAR Open + postmortem GMC.
- [ ] Apply `acquire_sweeper_lock()` lên Supabase và bật `ORDER_SWEEPER_LOCK_ENABLED=1`.
- [ ] GSC Validate fix, GMC verification, fix blog `/fr/`.
- [ ] Quyết định distribution/nurture cho free tool: email capture đã live, vẫn cần kênh phân phối + chuỗi email — việc chủ sở hữu.
- [ ] Rotate Cloudflare token đã bị in ra log ngày 2026-12-01 (Render/CI đọc giá trị mới sau khi roll).

## Đợt 2026-12-01 (sau handoff) — đã đóng bằng code

- [x] **L4 burn-rate/error budget**: `summarizeErrorBudget`, `npm run slo:burn-rate`, CI + metrics-trends; unknown/partial vẫn unknown.
- [x] **L5 CAR strictness**: `lintCarRecords`, `requireFields`, legacy grandfathered, car-gate bật.
- [x] **Scaling**: shared rate-limit nguyên tử (`rate_limit_touch` + fallback), Permissions-Policy mở rộng, CI wiring cho spc/defect/postmortem/golden/catalog.
- [x] **Free product flow**: `isFreeProduct`/`freeLabel` dùng chung; giá "Miễn phí/Free" + CTA `/free` ở grid/trang sản phẩm/related/OG; `?buy=<free-id>` redirect `/free`; `spark-capacity-tester-pro` set `price: 0`, `free: true`.
- [x] **GMC feed**: giá free = `0.00 VND`, cache route 60s thay vì 3600s.
- [x] **Repo → Supabase auto-sync**: job `sync-catalog` trên `main` chạy `ops:catalog:apply` → `catalog:parity` → `cache:purge`, đọc admin token từ Render (không dùng GitHub secret đã cũ), `deployed-site` đợi job này; `archive-orders.yml` cũng đọc từ Render. Rotation giữ nguyên trên Render.

## Vẫn còn mở sau 2026-11-29 (cập nhật 2026-12-01)

- [ ] MX `hello@sonvudev.com`, SMTP, code signing, upgrade Render/starter, xác minh GMC/GSC — việc chủ sở hữu. **Không cần GitHub secret `ADMIN_API_TOKEN` nữa** vì CI đọc từ Render.
- [ ] `npm run slo:ingest` thật (cần `RENDER_API_KEY`/`RENDER_SERVICE_ID`);
      5/7 SLO vẫn `unknown`; SPC `n=12` < 25; escape rate vẫn `null`.
- [ ] Tách `app.js` (dynamic import), invalidation tập trung giữa Fly/Render — làm wave riêng, có smoke mua hàng trên staging. (Shared rate-limit nguyên tử đã làm; restore drill đã chạy PASS.)
- [ ] SCAMPI độc lập + chủ dự án thứ hai ratify baseline — rào tổ chức, không phải code.
