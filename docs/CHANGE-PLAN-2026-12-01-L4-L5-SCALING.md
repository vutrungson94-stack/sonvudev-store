# Change plan — 2026-12-01 — cải tiến L4/L5 + mở rộng (safe code-only wave)

rev: 1

task: "Cải tiến mức L4 (đo lường đúng, burn-rate/error-budget) và L5 (defect-prevention CAR đủ trường, chống paperwork) + mở rộng (shared rate-limit nguyên tử, fail-safe), chỉ bằng code, không đổi hành vi sản phẩm/thanh toán/catalogue, không hạ gate, không tự chứng nhận."

scope:
  - file: scripts/lib/slo.mjs
    region: "thêm `summarizeErrorBudget(measurements, options)` — L4 burn-rate/error-budget, honest (unknown≠ok, partial window≠certified, basis==='window', không bịa số)"
  - file: scripts/burn-rate.mjs
    region: "mới — `npm run slo:burn-rate`, đọc metrics-slo.json hoặc đo từ bằng chứng, `--json/--strict/--warn/--alert/--min-coverage-days`, fail chỉ khi `alert` xác nhận + `--strict`"
  - file: package.json
    region: "script `slo:burn-rate`"
  - file: test/burn-rate.test.js
    region: "mới — negative-control cho budget math, unknown, partial, insufficient-history, overall ranking"
  - file: scripts/lib/car.mjs
    region: "thêm `lintCarRecords` (L5: record Open MỚI sau cutover bắt buộc owner + dueDate + rootCause + prevention [+evidence]); `checkCarRecords` `ok` gồm `incomplete` CHỈ khi `requireFields`; legacy grandfathered; không phá API cũ"
  - file: scripts/car-gate.mjs
    region: "bật `requireFields:true`; in `incomplete`; không hạ ngưỡng"
  - file: test/car-l5.test.js
    region: "mới — L5 strictness, aliases, legacy, opt-in"
  - file: src/rate-limit.js
    region: "mở rộng (scaling): `touch` atomic; memory `touch` in-process; Supabase `touch`→RPC `rate_limit_touch`; `tooMany` ưu tiên `touch`, **fail-safe fallback** read-modify-write khi `touch` lỗi/thiếu; không đổi ngưỡng"
  - file: supabase/schema.sql
    region: "thêm `public.rate_limit_touch(text,bigint,integer)` (lock row FOR UPDATE, lọc window, append, upsert, trả count) service-role only; additive"
  - file: test/rate-limit-atomic.test.js
    region: "mới — memory touch, dùng touch, fallback, schema contract"
  - file: .github/workflows/checks.yml
    region: "thêm step `npm run slo:burn-rate` (không `|| true`, không `--strict`); CAR gate đã bật `requireFields` qua script"
  - file: docs/CHANGE-PLAN-2026-12-01-L4-L5-SCALING.md
    region: "plan này + verification"

why: |
  L4: roadmap §3.1 đòi cảnh báo khi >50% error budget; hiện chỉ có slo/sla, chưa có burn-rate, và cần giữ honesty (unknown/partial không đọc thành ok). L5 §6 đòi defect-prevention có owner/date/evidence; CAR gate hiện chỉ kiểm overdue 14 ngày, không bắt buộc prevention/rootCause/owner. Scaling: shared rate-limit qua Supabase đang read-modify-write không nguyên tử → 3 origin có thể vượt ngưỡng khi đồng thời; thêm `touch` atomic + fallback an toàn.

invariants_checked:
  checkout: "không đổi route/payment/catalogue/buy-flow; rate-limit semantic không đổi ngưỡng, chỉ nguyên tử hơn + fallback"
  metrics: "không metric tự chứng nhận; null/unknown vẫn null/unknown; không hạ ngưỡng; CAR legacy grandfathered; không `|| true`; không `continue-on-error`"
  i18n: "không đổi"
  repo_live_parity: "n/a (không đổi catalog)"

tests:
  existing: "baseline: lint/audit/case/workflow PASS, npm test 783/783 (120 file), coverage 85,55/73,82/82,13"
  added: [test/burn-rate.test.js, test/car-l5.test.js, test/rate-limit-atomic.test.js]
  changed: "none — không test nào bị yếu hoá; strictness là opt-in + gate bật"

risk:
  wrong_behavior: "burn-rate báo alert giả; CAR chặn record legacy; rate-limit chặn nhầm"
  detection: "negative-control test; burn-rate không `--strict` ở CI; CAR grandfather legacy; rate-limit fallback không hard-fail; không đổi ngưỡng"

# WHAT THIS WAVE DOES NOT CLAIM (honest L4/L5 + scaling boundary):
- Không tạo dữ liệu 30 ngày; SPC n<25; 5/7 SLO `unknown`; escape `null`; CFR proxy; SCAMPI; dự án thứ hai; owner secrets; GMC/GSC; Render restore. Các phần này KHÔNG phải code.
- `rate_limit_touch` RPC + `supabase/schema.sql` là additive; **chưa apply lên Supabase live, chưa kiểm chứng Postgres thật** (không có kết nối/credential). Code có fallback an toàn nếu RPC thiếu. Owner phải `npm run db:migrate:apply` + test trên staging.
- `slo:burn-rate` ở CI KHÔNG `--strict`; không claim L4 đạt khi dữ liệu chưa đủ.

verified:
  - cmd: "npm test"
    result: "PASS — 807/807, 123 file; baseline trước đợt: 783/783, 120 file"
  - cmd: "npm run lint / audit / case / workflow"
    result: "PASS — lint 270; audit 35 nhóm 0 vấn đề; case 491/285; workflow 9"
  - cmd: "npm run slo:burn-rate"
    result: "chạy; honest aggregate=degraded + unknown (dữ liệu hiện có chưa đủ); không `--strict` ở CI"
  - cmd: "npm run car:check"
    result: "PASS; legacy grandfathered; incomplete=0; requireFields bật ở car-gate"
  - cmd: "npm run coverage"
    result: "PASS — 85,77 / 73,87 / 81,81 (ngưỡng 70/60/70); 807/807"
  - cmd: "npm run build"
    result: "PASS — audit/case/metrics/provenance; 235 deploy files"
  - cmd: "_Tests/gtest.ps1 -Project . -NonInteractive"
    result: "PASS exit 0; 807/807, 123 file"
  - cmd: "_Build/gbuild.ps1 -Project . -NonInteractive"
    result: "PASS exit 0; security/SAST/policy; artifact"
  - note: "KHÔNG claim L4/L5 đạt; KHÔNG claim `rate_limit_touch` đã apply/verify trên Supabase live; fallback an toàn; owner cần db:migrate:apply + test staging."

## Addendum 2026-12-01 — các wave sau plan gốc

Các wave tiếp theo trong ngày vẫn đi chung nguyên tắc của plan này (không hạ gate, không tự chứng nhận, bằng chứng bằng lệnh chạy được):

- **Free product flow:** `isFreeProduct`/`freeLabel` là nguồn duy nhất cho giá và luồng mua. `price: 0`/`free: true` → "Miễn phí/Free" trên grid, trang sản phẩm, related, OG; CTA và `?buy=` deep link → `/free`; paid vẫn `/?buy=<id>` → PayPal/MoMo. `spark-capacity-tester-pro` đã set `price: 0`, `free: true`.
- **GMC feed:** dùng cùng cờ free (`0.00 <currency>`), TTL edge route `/merchant-feed.tsv` giảm 3600 → 60s. Live feed đã trả `0.00 VND`.
- **Auto catalogue sync:** job `sync-catalog` (`checks.yml`) chạy `ops:catalog:apply` → `catalog:parity` → `cache:purge` trên `main`, trước `deployed-site`. PR là no-op. `archive-orders.yml` dùng cùng cơ chế đọc token.
- **Token rotation:** `rotate-admin-token.yml` giữ nguyên, vẫn xoay/verify/rollback trên Render. CI không còn đọc GitHub secret `ADMIN_API_TOKEN` (bị cũ gây 401 lần đầu); cả hai job đọc token từ Render bằng `gha-read-render-secret.mjs --required`.
- **Verification cuối ngày:** `npm test` 824/824 (126 file); lint 274; audit 35 nhóm/0; case 498/289; workflow 9; `npm run build` PASS; `_Tests`/`_Build` exit 0; `npm run catalog:parity` PASS trên live (8 sản phẩm). Không claim L4/L5 đạt.