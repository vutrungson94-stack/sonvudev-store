# Change plan — 2026-12-07 — độ chính xác của bộ đo (L4 §5.5 + vòng L5)

rev: 1

task: "Cải thiện phần L4/L5 sửa được bằng code: độ chính xác của chính bộ đo (measurement reliability), bằng test tự nghi ngờ (negative control + order-independence + re-measurement) viết trước khi sửa, theo lộ trình docs/CMMI-L5-ROADMAP.md §5.5/§6. Không đổi hành vi sản phẩm/thanh toán/catalogue, không hạ gate, không tự chứng nhận."

base: 3a4860be (working tree clean sau khi restore 3 file metrics bị gate chạy thử làm bẩn)

scope:
  - file: scripts/lib/dora.mjs
    region: "MỚI — pure functions cho DORA (pattern giống scripts/lib/spc.mjs): `isFailedReleaseSubject`, `daysToNextTag`, `meanDaysToNextTag`, `changeFailureRateOf`"
  - file: scripts/dora-metrics.mjs
    region: "dùng lib ở trên thay cho FIX_RE lỏng + vòng MTTR lỗi; thêm `changeFailureRateBasis`/`mttrBasis` vào metrics-dora.json để người đọc không nhầm proxy commit-subject với số sự cố production"
  - file: scripts/lib/slo.mjs
    region: "`coverageOf`: coverageDays không finite/âm => partialWindow=true (trước đây NaN so sánh ra false => chứng nhận được trên metadata rác); `measureSLOs`: evidence percentage ngoài [0,100] hoặc latency âm => value null (unknown); `summarizeErrorBudget`: giá trị bất khả (âm, % >100) => status unknown thay vì ok"
  - file: scripts/lib/spc.mjs
    region: "`hasSteadyTrend`: 7 ĐIỂM tăng/giảm liên tục (6 khoảng) theo đúng rule đã document trong spc-control-chart.mjs:13, thay vì 7 khoảng = 8 điểm như code hiện tại"
  - file: scripts/metrics.mjs
    region: "`changeFailureRate` và `deploymentFrequency`: null giữ nguyên null thay vì ép 0 (nhất quán với leadTimeDays dòng 193 và escapeRate dòng 206 đã ghi lý do); sửa comment định nghĩa CFR sai ở dòng 178 ('test run was red' → đúng định nghĩa trong dora-metrics.mjs)"
  - file: test/dora-metrics.test.js
    region: "MỚI — test nghi ngờ chính nó: MTTR lấy tag KẾ TIẾP bất kể thứ tự input (shuffle), không có tag sau => loại khỏi mẫu, rỗng => null; subject 'fixture:' không tính failed, 'fix(ci):' có tính"
  - file: test/spc-control-chart.test.js
    region: "thêm: đúng 7 điểm tăng => true, 6 điểm => false, một bước bằng phẳng phá chuỗi, giảm dần 7 điểm => true"
  - file: test/burn-rate.test.js
    region: "thêm: availability 101% và errorRate -1% là evidence bất khả => unknown, không phải ok"
  - file: test/slo-partial-window.test.js
    region: "thêm: coverageDays là chuỗi rác/'abc' hoặc âm => partialWindow=true + status unknown; availability 150 => value null"
  - file: metrics-dora.json, metrics-dora-history.json
    region: "regenerate bằng `npm run dora:metrics` sau khi sửa (số MTTR/CFR mới là kết quả đo lại, ghi trong verified)"
  - file: docs/CHANGE-PLAN-2026-12-07-L4-L5-ACCURACY.md
    region: "plan này + verified"

why: |
  L4 §5.5 (roadmap): một metric phải có độ chính xác đo được — số đúng được
  tính lại ra đúng số cũ, và số hỏng phải thành unknown chứ không thành xanh.
  Bốn lỗi tìm thấy bằng cách đọc code như một kẻ nghi ngờ:
  1. DORA MTTR (scripts/dora-metrics.mjs:110-118): `allTags` sắp newest-first
     nên `allTags.find(other => other.date > t.date)` trả tag MỚI NHẤT, không
     phải tag kế tiếp — MTTR bị thổi lên (đang báo 10,11 ngày trong khi deploy
     cách nhau <1 ngày).
  2. DORA FIX_RE `/^(fix|hotfix|bug)/i` lỏng: subject 'fixture: ...' cũng bị
     tính là release hỏng; đồng thời lệch với basis của defect-escape proxy
     `^(fix|hotfix|bug):`.
  3. SLO (scripts/lib/slo.mjs coverageOf): coverageDays rác (NaN) làm
     partialWindow=false → một cửa sổ không đo được lại chứng nhận được breach/ok.
     Evidence % ngoài [0,100] (vd availability 150) được đọc như số thật.
  4. SPC: document ghi "7 steadily increasing points" nhưng code cần 7 khoảng
     tăng = 8 điểm — tín hiệu đến muộn một điểm so với rule đã công bố.
  5. metrics.mjs:194 ép CFR null→0 (đọc thành "hoàn hảo") trong khi chính file
     này ở dòng 193/206 ghi lý do không được làm thế với leadTime/escapeRate.

invariants_checked:
  checkout: "không đổi route/payment/catalogue/i18n; chỉ scripts đo lường + test + docs"
  metrics: "không metric tự chứng nhận — hướng sửa là unknown thay vì 0/100/ok; không hạ ngưỡng; không đổi tên field metrics-dora.json (thêm field basis, giữ field cũ cho metrics.mjs/slo-timeline)"
  spc_trends: "không bump SCHEMA trends: việc siết regex chỉ loại false-positive của subject không-conventional, tagged history dùng convention fix(scope):/fix: nên chuỗi CFR không bị thay instrument"
  i18n: "không đổi"
  repo_live_parity: "n/a (không đổi catalog)"

tests:
  existing: "baseline trước đợt (cùng phiên): lint PASS 301 file, audit 36 nhóm/0, case 472 refs PASS, workflow 13 PASS, npm test 923/923 (140 file)"
  added: [test/dora-metrics.test.js, các test mới trong spc-control-chart/burn-rate/slo-partial-window]
  changed: "none — không test cũ nào bị yếu hoá; test MTTR/SPC cũ vẫn giữ nguyên và vẫn phải xanh"
  red_first: "test mới viết trước, chạy targeted để chứng minh đỏ đúng vì lỗi thật, rồi mới sửa code"

risk:
  wrong_behavior: "MTTR/CFR regenerate khác hẳn số cũ khiến trend trông như 'cải tiến đột ngột'"
  detection: "basis fields ghi rõ định nghĩa; số mới là số đúng của cùng định nghĩa cũ (chỉ sửa lỗi tính), ghi rõ trong verified + CMMI roadmap KPI nếu cần; spc:check/slo:check chạy lại đối chiếu"

# WHAT THIS WAVE DOES NOT CLAIM (giới hạn trung thực):
- Không tạo được dữ liệu 30 ngày/SPC n>=25/escape-rate thật — những phần đó là thời gian + vận hành, không phải code.
- CFR vẫn là commit-subject PROXY (đã ghi basis), không phải số sự cố production. Sửa ở wave này chỉ làm proxy đó tính đúng và tự nhận là proxy.
- Không claim L4/L5 đạt. Wave này đóng một mắt xích của vòng L5 §6: đo lại bộ đo bằng nghi ngờ có hệ thống, sửa nguyên nhân gốc, đo lại để đối chiếu.

verified:
  - cmd: "node --test (targeted: dora/spc/burn-rate/slo-partial/slo-aggregate/benchmark) trước khi sửa"
    result: "ĐỎ 5/35 đúng như dự đoán: SPC 7-điểm (2), burn-rate evidence 101% (1), coverageDays rác (1), availability 150% (1). Repro logic MTTR cũ: tag hỏng ngày 1, tag kế tiếp ngày 2, mới nhất ngày 11 => cũ cho 10 ngày, đúng là 1."
  - cmd: "npm run dora:metrics (đo lại sau khi sửa)"
    result: "MTTR 10,11 ngày -> 0,13 ngày (45 mẫu; giả thuyết 'find trên list newest-first thổi MTTR' được xác nhận bằng số). CFR 29,08% -> 29,30% (46/157, cửa sổ trôi 141->157 tag) — siết regex không đổi phân loại trên convention thật. metrics-baseline.json re-record bằng `npm run metrics:update` (hành động có chủ đích theo đúng hướng dẫn của gate khi CFR proxy nhích vì cửa sổ thời gian); build sau đó PASS."
  - cmd: "npm test"
    result: "PASS — 936/936, 141 file (baseline đầu đợt: 923/923, 140 file; +13 test mới)"
  - cmd: "npm run coverage"
    result: "PASS — lines 86,20 / branches 75,09 / functions 82,40 (ngưỡng 70/60/70)"
  - cmd: "npm run lint / audit / case / workflow"
    result: "PASS — lint 303 file; audit 36 nhóm/0; case 475 refs/318 file; workflow 13"
  - cmd: "npm run build"
    result: "PASS — 251 deploy files, provenance commit 3a4860be"
  - cmd: "npm run spc:check / defect:check / car:check / slo:burn-rate"
    result: "spc exit 0 (chỉ WARNING n<25 như baseline); defect unknown như baseline; car PASS; burn-rate overall=unknown (dữ liệu thật chưa đủ, không bịa)"
  - cmd: "_Tests/gtest.ps1 -Project SonVuDev-Upload (từ backup root)"
    result: "FAIL ở JavaScriptSyntax của .cache/patch-*.mjs — BASELINE có từ trước, không thuộc wave này: .cache/ bị .gitignore (dòng 93), mọi file đều dated 04-Dec-26, không có file nào trong diff. Lint của repo (303 file, loại .cache) PASS. Không xoá scratch của phiên cũ trong wave này."
  - note: "metrics-slo.json KHÔNG đổi trong wave: slo:check chạy local (thiếu logs/last-availability.json runtime) cho unknown trung thực và đã restore file committed vốn do CI đo. Không claim L4/L5 đạt."
  - note: "Vòng L5 (roadmap §6.2) của wave: giả thuyết MTTR bị thổi bởi lỗi chọn tag -> đo lại bằng test nghi ngờ (đổi thứ tự list) -> sửa nguyên nhân gốc trong lib dùng chung -> đo lại 10,11d -> 0,13d. Giữ nguyên thay đổi vì số đo sau sửa khớp hành vi thật (release cách nhau <1 ngày)."
