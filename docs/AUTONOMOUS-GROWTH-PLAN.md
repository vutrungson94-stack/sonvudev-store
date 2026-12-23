# AUTONOMOUS-GROWTH-PLAN — đánh giá L5, mở rộng, và hệ thống AI tự vận hành kiếm tiền

> Tài liệu này là **bản kế hoạch gốc** mà mọi phiên AI (bất kỳ model/agent nào) đọc đầu tiên
> khi được đánh thức. Nó trả lời 4 câu hỏi của chủ shop (2026-12-11):
> mức L5 thật, khả năng mở rộng, tối ưu lưu trữ/tốc độ (mở max tốc độ tải file),
> và làm sao AI "tự thức dậy" kiếm tiền + tự thêm/bớt kế hoạch.

## 0. Sự thật về "tự đánh thức" (đọc trước, không vòng vo)

AI không tự chạy khi không có tiến trình nào gọi nó — kể cả tôi. Thứ chạy 24/7
thay cho "cái đồng hồ báo thức" là **GitHub Actions cron**, và nó đã có sẵn trong
repo: `env-sync` (15 phút), `auto-heal` (30 phút), `keep-awake`, `metrics-trends`
(hằng ngày), `slo-monitor`, `seo-demand` (hằng tháng), `mongo-backup`,
`archive-orders`. Đợt này thêm mảnh còn thiếu: **`growth-operator`** (hằng ngày
01:00 ICT) tính lại kế hoạch từ số đo thật và cập nhật một issue theo dõi duy nhất.
Phiên AI nào mở ra cũng đọc issue đó + `docs/growth-state.json` trước khi làm việc.

Giới hạn cứng, không thương lượng:

- AI **không tự đặt giá, không tự phát hành sản phẩm, không tự bật quảng cáo,
  không tự bán phần mềm của bên thứ ba**. Việc nào dính tiền/pháp lý đều có cờ
  `approvalRequired` và dừng ở chủ shop (xem §4).
- AI chỉ kiếm được tiền qua các kênh đã có thật (mục 3). Không có kênh nào trong
  repo này "tự tạo khách" — lưu lượng vẫn đến từ Google/GMC/IndexNow như cũ.

## 1. Đánh giá mức độ L5 (CMMI) — đo bằng chứng, không bằng lời tự nhận

Số liệu dưới đây chạy lại ngày 2026-12-11 trên cây hiện tại (không copy từ MD cũ):

| Bằng chứng | Kết quả đo |
|---|---|
| Test suite | **1009/1009 PASS**, 155 file test (`npm test`, gồm test mới cho cơ chế oversize-reviewed) |
| Lint / audit / case / workflow | PASS (324 file JS, 36 nhóm audit, 516 tham chiếu case) |
| Build đóng gói artifact | PASS (`packaged into publish-output/node`, minify JS −48 KB) |
| Metrics ratchet | PASS — không chỉ số nào lùi (test 974→981, deps 9, escape copies giữ nguyên 2) |
| Coverage gate | lines 70 / branches 60 / functions 70 (đo lịch sử 89,3/73,2/81,5) |
| SLO | **Chưa đạt**: availability **94,69%** (128.010 request, coverage 23,8/30 ngày, ingest tươi 11/12) < 99,5%; cửa sổ 7 ngày gần nhất chỉ 2 lỗi/57.062 request — lỗi thuộc cửa sổ cũ trước 04/12, chờ cửa sổ trôi |
| Defect escape | **Đang tracking thật**: 1 escaped (#17) / 1 caught (#18) = **50%** (mẫu n=2, trên ngưỡng 5%) kèm CAR-20261211-01 tới 25/12 — số đầu tiên là xấu, ghi nguyên trạng |
| SPC | `sampleSufficient=false` (n<25) — chưa đủ điểm để kết luận in/out of control |
| Repo ↔ live parity | 10/10 sản phẩm khớp repo↔live (đã chạy `ops:catalog:apply` 11/12 cho copy PC Cleanup); `/api/health` ok đúng HEAD, checks run 48765244578 hoàn toàn xanh kể cả deployed-site |

**Verdict (trung thực, khớp `docs/CMMI-L5-ROADMAP.md`):**

- **L2 đạt, L3 đạt vững** (quy trình chuẩn hoá bằng gate, có bằng chứng máy chạy).
- **L4: có hình thức + đo lường thật một phần** — DORA/SLO/SPC/coverage đều có script
  và dữ liệu đang tích lũy; defect-escape đã có dữ liệu thật (50%, n=2, kèm CAR)
  nhưng SLO chưa đủ cửa sổ 30 ngày và < mục tiêu, escape rate trên ngưỡng.
  Chưa được gọi là L4 đạt.
- **L5: nền đã dựng** (ADR, RCA, postmortem GMC thật, tối ưu dựa trên số đo như đợt
  này), **chưa có chu kỳ tối ưu đo được ở cấp tổ chức** — và CMMI L5 vốn đòi bằng
  chứng tổ chức (nhiều người/quy trình), không chỉ một repo một người + AI.

Nói thẳng: ai bảo "đã L5 rồi" là sai. Việc cần làm để lên L4 thật nằm ngay trong
kế hoạch ở §5 (SLO đủ 30 ngày và ≥99,5%, escape rate về ≤5% khi mẫu đủ lớn,
SPC ≥25 điểm) — và `growth-operator` tự giữ các việc đó trên kế hoạch cho tới khi
số liệu đạt. Cập nhật tối 11/12: defect tracker đã có dữ liệu (xem bảng trên);
hai việc còn treo là cửa sổ SLO và mẫu SPC.

## 2. Mở rộng quy mô, lưu trữ, tốc độ

### Kiến trúc mở rộng (đã có, đo thật)

- App Node **stateless** (đơn hàng ở Supabase, file ở R2) đứng sau Cloudflare Worker
  `origin-balancer`: 3 origin miễn phí **Fly + Render + GCP**, chọn origin bằng hash
  IP+path, failover khi 5xx/429/suspend, cache stale 30 ngày khi cả 3 chết.
  Muốn mở rộng = thêm origin vào `ORIGINS`, không cần máy to hơn.
- Số đo live 2026-12-11: trang chủ **HIT 92–120 ms** (edge, Brotli, 137 KB),
  `/api/products` **HIT 117 ms** so với MISS 765–1674 ms ở origin, `/free` HIT 88 ms.
- Trần thật hiện nay không phải CPU mà là **quota free**: Fly 256 MB suspend khi
  hết credit, Render 750 h/tháng rồi suspend, GCP e2-micro đĩa 10 GB phải prune
  (`gcp-prune` 6 giờ/lần). Khi doanh thu thật xuất hiện, nâng 1 origin lên bản trả
  tiền nhỏ là đủ — không phải tái kiến trúc.

### Lưu trữ

- Catalog trên R2 tổng **213,0 MB** (10 sản phẩm) — chi phí không đáng kể, R2 miễn
  phí egress. Lãng phí lớn nhất vẫn là **PC Cleanup Pro 131.034.598 byte (125,0 MB)
  chứa runtime cả 3 nền tảng** (đã đóng gói lại ngày 15/12 sau khi sửa lỗi Run
  selected; bản trước 134.698.270 byte) — khách Windows tải cả bản macOS/Linux.
  Việc `oversize-file:pc-cleanup` (P1) trong kế hoạch là tách từng nền tảng; chủ
  shop đã chọn giữ một slug all-platforms nên tín hiệu này vẫn mở.
- DB: Supabase giữ đơn; `archive-orders` chuyển đơn đã giao xuống GitHub Release
  rồi mới xoá khỏi DB. Lead `/free` được prune sau 90 ngày (`src/nurture.mjs`).

### Tốc độ tải file — đã mở max (đợt này)

File **không đi qua máy chủ 256 MB**: trình duyệt tải thẳng từ Cloudflare R2 bằng
URL ký riêng (range/resume được, R2 không tính phí egress). Tốc độ byte đã tối đa
về kiến trúc từ trước; nút thắt còn lại là **thời hạn link và trần phát hành link**:

| Hạn chế cũ | Mới | File |
|---|---|---|
| `R2_DOWNLOAD_URL_TTL_SECONDS` mặc định 600 s (file 128 MB trên mạng chậm đứt giữa chừng, resume hết hạn) | **3600 s** | `src/config.js`, `.env.example`, `deploy/sonvudev-store.env.example` |
| Free download: 5/IP + 3/email /15 phút (cả văn phòng/NAT dùng chung bị chặn nhầm) | **20/IP + 10/email** | `src/config.js` |
| Phát hành link tải trả phí: 20/IP/15 phút | **60/IP** | `src/rate-limit.js` |

**Việc chủ shop phải làm để production nhận giá trị mới (2 phút):** code mặc định
chỉ áp cho host chưa đặt biến. Production đang ghim 600/5/3 trên Render (nguồn env).
Vào Render → service `sonvudev-store` → Environment, sửa 3 biến trên thành
3600/20/10 rồi lưu (service restart). `env-sync` (15 phút/lần) sẽ tự mang sang Fly/GCP.
Không dùng `render:sync:apply` lúc này: dry-run 2026-12-11 cho thấy nó còn đẩy kèm
18 biến khác (GEO/ORDER/OTEL + `MOMO_DEEP_LINK`) chưa từng được sync — ngoài phạm vi đợt này.

## 3. Các kênh kiếm tiền đã có thật trong repo (không phải hứa hẹn)

1. **Bán phần mềm**: 6 sản phẩm trả phí (99k–499k VND), PayPal + chuyển khoản/VietQR
   (đang `true` ở `/api/health`), giao file R2 tự động.
2. **Phễu free → Pro**: 4 sản phẩm 0đ (`/free`) lấy email → nurture 3 thư (+2/+5/+7
   ngày, `src/nurture.mjs`, dừng khi mua) → upsell bản trả phí. Đây là cỗ máy lead
   duy nhất chạy không cần người.
3. **Google Merchant Center**: danh sách mua sắm miễn phí từ `/merchant-feed.tsv`
   (hồ sơ giá/phí vận chuyển 0đ/đổi trả đã đúng quy cách GMC) → lưu lượng mua hàng.
4. **Slot sponsor bán trực tiếp**: code sẵn sàng (`SPONSORS_JSON`), đăng nhãn
   "Quảng cáo" đúng luật; tiền chỉ chảy khi chủ shop tự đàm phán được khách thuê slot.
5. **AdSense**: đã gắn sẵn sau biến env `ADSENSE_CLIENT`/`ADSENSE_SLOT` (**đang trống**
   = không tải script nào). Muốn bật: tạo tài khoản AdSense, điền 2 biến trên Render,
   xác minh trang `legal.privacy` đã có sẵn — không sửa code.

## 4. Luật vận hành cho mọi AI phiên sau (quy trình đánh thức)

1. Đọc file này + issue `Growth operator — autonomous plan (auto)` + `docs/growth-state.json`.
2. Làm việc **P0 trước**, theo loop bắt buộc trong `AGENTS.md` (baseline → change-plan → implement → fix-until-green → verify). Không hạ ngưỡng gate.
3. Việc `approvalRequired` (đặt giá, phát hành, bật AdSense, bán slot, xử lý phần mềm bên thứ ba): **dừng ở chủ shop**, trình bằng chứng + phương án, không tự làm.
4. Mỗi lần fix lỗi thật: tạo issue `caught-defect`/`escaped-defect` theo template — đây là cách duy nhất lấp số `escapeRate=null` (§1).
5. Kế hoạch tự điều chỉnh: `scripts/growth-operator.mjs` chạy hằng ngày; việc nào hết
   tín hiệu sẽ tự rụng khỏi issue (ghi ở mục "Đã rụng"). Thêm việc mới = thêm luật
   vào script + test cho luật đó, không thêm việc bằng tay vào issue.
6. Ứng viên mở rộng (`expansion:*`) chỉ rụng khi chủ shop ghi
   `GROWTH_REVIEWED=expansion:baos,...` (biến env của workflow) sau khi đã xác minh
   bản quyền/phạm vi — đặc biệt File Copy Accelerator và USB Format Utility (chứa
   Rufus của bên thứ ba): **không bao giờ bán binary không phải của mình**.
7. Chạy theo **chuẩn tiết kiệm token** trong `WORKFLOW.md` §4: đọc chọn lọc theo
   owner, giao việc dò rộng cho subagent free mạnh nhất rồi tự xác minh, test mục
   tiêu trước và full suite một lần cuối trước commit. Không cắt bước kiểm chứng
   (baseline, negative-control, live smoke) để tiết kiệm token.

## 5. Kế hoạch hiện tại (sinh tự động — xem `docs/growth-state.json`)

Chạy lần đầu 2026-12-11: **0 × P0, 2 × P1, 6 × P2** — đến tối cùng ngày kế hoạch đã thu gọn còn **0 × P0, 1 × P1, 5 × P2** (xem `docs/growth-state.json` là nguồn sự thật hiện hành; phần dưới giữ lịch sử các việc đã rụng):

- P1 `oversize-file:pc-cleanup` — tách PC Cleanup Pro theo nền tảng (≈128 MB → ~45 MB/bản). Cập nhật 2026-12-11 (rev 2): chủ shop quyết **không chia slug** — giữ một sản phẩm `pc-cleanup` với file all-platforms, thay vào đó bổ sung nội dung hỗ trợ Windows/macOS/Linux + cách chạy từng nền tảng lên mọi trang liên quan (products.json VI/EN, overlay 5 locale, blog trụ `lam-sach-pc`). Zip từng nền tảng đã đóng local (SHA-256 trong `docs/CHANGE-PLAN-2026-12-11-PC-CLEANUP-SPLIT.md`) chỉ còn là phương án dự phòng nếu sau này đổi quyết định. Tín hiệu oversize được ghi nhận chấp nhận bằng `GROWTH_REVIEWED=oversize-file:pc-cleanup` trong workflow growth-operator để việc rụng khỏi kế hoạch (cơ chế reviewed theo slug ở `scripts/growth-operator.mjs`, có test) — fileSize giữ nguyên, không hạ ngưỡng MB.
- P1 `slo-below-target` — availability 94,49% < 99,5%: truy cửa sổ lỗi trong Cloudflare GraphQL (đây cũng là điều kiện để lên L4 thật).
- P2 `slo-partial-window`, `spc-measuring`, `defect-unknown` — tiếp tục đo, không claim.
- P2 `expansion:file-copy-accelerator`, `expansion:usb-format-utility` — **đã rụng 2026-12-11**: chủ shop xác nhận đây không phải sản phẩm của mình nên không mang đi bán (File Copy Accelerator là TeraCopy của Code Sector đóng gói lại — license freeware chỉ cho dùng cá nhân; USB Format Utility chứa Rufus bên thứ ba). Quyết định ghi ở `GROWTH_REVIEWED` trong `.github/workflows/growth-operator.yml` cùng `expansion:baos` (BAOS/BCTC là ứng dụng cá nhân, không bán). Rụng khỏi danh sách ứng viên bán không cấm viết bài hướng dẫn các công cụ này ở kênh nội dung nếu chủ shop muốn — chỉ cấm đóng gói/bán binary không phải của mình.
- P2 `expansion:toolchain-build/sync` — **quyết định 2026-12-22 của chủ shop: CHỈ bán bản UI (GTest, GBuild, GSync, GToolchain), KHÔNG bán bản CLI `_Tests`/`_Build`/`_Sync`**. GTest UI đã niêm yết (9 SKU, 1 bộ cài + mã license ký riêng theo đơn) nên `expansion:toolchain-tests` đã rụng qua `GROWTH_REVIEWED`; chỉ còn GBuild/GSync là ứng viên UI chờ chủ shop duyệt hướng và bảng giá (`docs/TOOLCHAIN-PRODUCTIZATION-PLAN.md`). Không phát hành sản phẩm mới khi chưa được duyệt.

Ứng viên ứng dụng hữu ích tiếp theo (sau khi qua được cửa xác minh ở trên):
FireList/đóng gói lại Spark cho macOS/Linux (tiền thân đã có, thị trường rộng hơn Windows).
BAOS/BCTC **không** phải ứng viên bán: đó là ứng dụng cá nhân của chủ shop và loại trừ vĩnh viễn khỏi catalog (quyết định 2026-12-11). TeraCopy (thư mục File Copy Accelerator) và Rufus (trong USB Format Utility) cũng vậy: phần mềm của hãng khác, không phải sản phẩm của chủ shop — không đóng gói bán trong bất kỳ trường hợp nào.

## 6. Change-plan của chính đợt thay đổi này (theo WORKFLOW.md)

- **task**: Mở max tải file (TTL/giới hạn) + dựng hệ thống growth-operator tự điều chỉnh kế hoạch.
- **scope**: `src/config.js`, `src/rate-limit.js`, `.env.example`,
  `deploy/sonvudev-store.env.example`, `scripts/growth-operator.mjs` (mới),
  `test/growth-operator.test.js` (mới), `.github/workflows/growth-operator.yml` (mới),
  `docs/growth-state.json` (mới, sinh tự động), `.gitignore`, file này.
- **why**: Link 600 s đứt giữa chừng file lớn; trần 5/IP chặn NAT hợp lệ; chưa có
  cơ chế kế hoạch tự thêm/bớt việc cho phiên AI sau.
- **invariants_checked**: không đụng route/i18n/buy-flow/catalog; không đổi URL nào;
  số đo không đạt thì báo `null`/chưa đo, không báo 0 (script growth tuân theo);
  workflow không ghi tên miền tay (audit FAIL nếu có — đã sửa sang secret `SHOP_URL`).
- **tests**: baseline trước sửa 1000/1000 PASS; thêm 6 test growth-operator
  (mỗi luật có test bắn + test rụng). Gate parity env bắt được file mẫu thứ hai
  (`deploy/…env.example`) — đã đồng bộ, không nới gate.
- **risk**: TTL dài hơn làm link bị chia sẻ sống lâu hơn 1 giờ — chấp nhận được vì
  vẫn cần đơn đã trả tiền mới phát hành link; trần free cao hơn vẫn chặn scrape.
  Phát hiện: `npm test` trên production-equivalent sau push.
- **verified**: lint/audit/case/workflow PASS; `npm test` 1006/1006; `npm run build`
  PASS; `npm run metrics` PASS; growth run thật: 8 việc (0 P0/2 P1/6 P2) như §5.

## 7. Cập nhật 2026-12-11 (đợt 2) — trạng thái xong/chưa xong theo thực tế

Nhịp chủ shop: công ty thứ 7→thứ 6 (thứ 7 có lúc nghỉ), ở nhà lúc mở máy nhà —
mọi cron chạy trên GitHub Actions lúc **01:00 ICT**, không phụ thuộc máy nhà.
Mail tiến độ gửi qua Resend (khóa đọc từ Render lúc chạy) **chỉ khi** có P0,
kế hoạch thay đổi, hoặc chạy thủ công — thư ghi rõ việc `[CẦN BẠN XÁC NHẬN]`.

| Hạng mục | Trạng thái | Bằng chứng |
|---|---|---|
| 3 biến tải file trên Render (3600/20/10) | **[xong]** chủ shop đã đặt 2026-12-11 | `env:check` thấy Render đã có giá trị mới, đứng chờ env-sync lan sang Fly |
| Mở max tốc độ tải (code + file mẫu env) | **[xong]** | commit `d15d0d28`, live đã serve commit này |
| `_Tests` hygiene crash + secret-scan chặn oan | **[xong]** | `_Tests` commit `9e52246`; `gtest -Project` SonVuDev exit 0 |
| `gtest.config.json` cục bộ ở SonVuDev | **[xong]** | ignore fixture credential giả; `.env` gitignored tự được scanner bỏ qua |
| Mail báo tiến độ qua Resend | **[xong]** (cơ chế) | bước mail trong `growth-operator.yml`; gửi khi P0/đổi kế hoạch/chạy tay |
| AdSense | **[đang chạy — chủ shop quyết định GIỮ, 2026-12-11]** | Cả `ADSENSE_CLIENT` lẫn slot đã có giá trị thật trên Render và đang serve; `ads.txt` khớp publisher, privacy đã có mục AdSense (v7). **Auto Ads đã bật trong dashboard (14/12: cả Tự động tối ưu hóa và Quảng cáo tự động ĐANG BẬT; preview ghi lớp phủ 3/3, trong trang 1/2)** — lệch kế hoạch chọn lọc 11/12 (In-page tắt đợt đầu), để yên ~7 ngày lấy số liệu rồi mới quyết tinh chỉnh tần suất. Code đã chặn loader trên trang trả phí, kiểm chứng trực tiếp 14/12: trang sản phẩm trả phí VI/EN không có AdSense, bài hướng dẫn có. |
| PC Cleanup một slug + hướng dẫn nền tảng | **[xong]** theo rev 2 | Giữ một sản phẩm `pc-cleanup` (không chia slug), đã bổ sung hỗ trợ Windows/macOS/Linux + cách chạy từng nền tảng lên description/requirements VI+EN, overlay 5 locale và blog trụ `lam-sach-pc`, đồng bộ live qua `ops:catalog:apply` và đối chiếu trực tiếp từng trang (commit `0723a144`). Việc `oversize-file:pc-cleanup` đã rụng bằng cơ chế reviewed (xem §5). |
| Truy vết SLO < 99,5% | **[chưa]** P1 | Việc `slo-below-target` còn trên issue; đây cũng là cửa lên L4 thật. Cập nhật 2026-12-11: ingest Cloudflare 30 ngày tươi cho availability 94,69% (128.010 request, 6.800 lỗi 5xx, coverage 23,8 ngày) nhưng cửa sổ **7 ngày gần nhất chỉ 2 lỗi/57.062 request (~100%)** — toàn bộ lỗi nằm trong cửa sổ cũ trước 04/12 (outage hết credit Fly/Render suspend tháng 11, nay đã có failover 3 origin). Việc tự rụng khi cửa sổ 30 ngày trôi qua vùng lỗi và đo lại ≥99,5% — không claim đạt trước khi số đo đạt. |
| Đo đủ SLO 30 ngày / SPC ≥25 | **[đang]** tích lũy | `slo-partial-window`, `spc-measuring` tự giữ trên kế hoạch tới khi đạt (SLO đủ 30 ngày ~17/12 nếu không phát sinh lỗi mới) |
| Defect tracker có dữ liệu | **[xong — đã đo]** | escapeRate tracking từ 11/12: 1 escaped (#17) / 1 caught (#18) = 50% (n=2), kèm CAR-20261211-01 hạn 25/12 trong `metrics-slo-corrective.json`; việc `defect-unknown` đã rụng khỏi kế hoạch. Hạ tỉ lệ cần tích lũy caught-defect thật khi sửa defect trong tương lai — không tạo issue khống để pha loãng số. |
| Thương mại hoá UI toolchain (GTest / GBuild / GSync / GToolchain) | **[GTest đã live; 3 bản còn lại chờ duyệt]** | Quyết định 22/12/2026: **chỉ bán bản UI, không bán CLI `_Tests`/`_Build`/`_Sync`**. GTest đã niêm yết 9 SKU với license ký theo đơn, trial 30 ngày; GBuild/GSync/GToolchain còn chờ chủ shop duyệt hướng + bảng giá. Giai đoạn 0 của 3 repo CLI đã xong phần lớn (LICENSE/CHANGELOG/SelfTest/CI đa nền tảng; standalone smoke `_Build`/`_Sync`), ký số/installer vẫn hoãn chờ chi phí. |

Quy tắc: mục **[xong]** được phép quay lại **[chưa]** bất cứ khi nào tín hiệu đo
được xấu đi (ví dụ SLO tụt, gate đỏ lại) — growth-operator tự thêm lại việc
mà không cần sửa tay.

## 8. Cập nhật 2026-12-19 — trạng thái kế hoạch hiện tại

- **Kế hoạch tự điều chỉnh (issue #16, bản 01:00 ICT 19/12):** P0=0; P1 `slo-below-target`
  (availability 96,5292% — snapshot `metrics-slo.json` 18/12); P2 `expansion:toolchain-build`,
  `expansion:toolchain-sync`, `expansion:toolchain-tests` (đều `approvalRequired` — chờ chủ shop duyệt)
  và `spc-measuring` (đang tích luỹ); `slo-partial-window` đã rụng vì cửa sổ 30 ngày đã đủ.
- **SLO availability:** coverage 29,997 ngày; dry-run Cloudflare 19/12: 172.190 request,
  4.980 lỗi 5xx, availability **97,11%** (cửa sổ 19/11–19/12). 5xx giảm từ 6.800 (11/12) /
  6.130 (18/12) khi cụm 503 tháng 11 ra khỏi cửa sổ; cụm 502 còn tới ~25/12. Drill 18/12:
  0 lỗi 5xx từ 29/11. Breach đang được quản lý: `metrics-slo.json` 18/12 ghi availability
  status=breach nhưng overall=degraded, unresolvedBreachCount=0; corrective INC-20261117-01
  hạn 25/12 (quyết định lưu log ≥30 ngày phía chủ shop vẫn tới hạn này).
- **Growth operator (commit `6ea81b6`):** breach đã có corrective trên file (`status=breach` +
  `overall=degraded`) thì không xếp lại P1 `slo-below-target` mỗi lượt; breach chưa quản lý vẫn P1.
  Với dữ liệu hiện tại, kế hoạch sau bản sửa còn **4 việc: P0=0, P1=0, P2=4**
  (`expansion:toolchain-build/sync/tests`, `spc-measuring`), rụng `slo-below-target` +
  `slo-partial-window`. Issue #16 sẽ tự làm mới ở lượt cron kế tiếp sau khi commit lên main.
- **Toolchain:** đủ 4 repo private, khớp máy (21/21 repo GitHub ↔ máy): `GTest` (`8f4d41a`),
  `GBuild` (đổi tên từ `gbuild-ui` 19/12, skeleton `a4544a5`), `GSync` (`e9c8be4`),
  `GToolchain` (`27a15c8`). Thứ tự: **GTest trước** (nối UI vào engine C#), rồi mới tới
  `GBuild`/`GSync`/`GToolchain` — 3 repo sau đang trong hàng đợi, chưa scaffold code
  (xem `docs/TOOLCHAIN-EXPANSION-AND-UI-PLAN.md` §4).
