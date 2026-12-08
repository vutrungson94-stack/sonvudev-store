# Change plan — 2026-12-08 — Sửa lead Supabase, tự dọn bản ghi cũ, exe không tự đóng console

task: "Ba việc: (1) sửa RecordFreeLead gửi consent=true vào Supabase (lỗi 'consent is not defined' làm mọi lead rơi vào outbox), (2) tự xóa lead/outbox cũ sau 90 ngày để giải phóng bộ nhớ, (3) giữ màn hình console lại khi chạy exe bằng double-click để khách đọc được thông báo 'đã cài từ trước'."

base: 8f8393a6

scope:
  - file: src/freebies.mjs
    region: "row.consent dùng true (entry.consent), không dùng biến consent không tồn tại"
  - file: test/free-lead-supabase-row.test.js
    region: "MỚI — stub fetch, khẳng định POST /rest/v1/free_leads có consent:true + product_slug + created_at"
  - file: src/config.js + .env.example + deploy env example + scripts/sync-render.mjs + test/deploy-env.test.js
    region: "FREE_LEAD_RETENTION_DAYS=90 (mặc định, tối thiểu 30 để khớp refund window)"
  - file: src/nurture.mjs + test/nurture.test.js
    region: "pruneLeads(): DELETE free_leads có created_at cũ hơn ngưỡng; dọn outbox JSONL tương tự; gọi từ tick"
  - file: ../DotnetSdkPortableUpdater/src/Program.cs
    region: "PauseOnInteractiveExit() trước return — chỉ khi Console.IsOutputRedirected=false"

why: "Log Render: '[free] lead store failed: consent is not defined' — mọi lead consent=true từ web đều rơi vào outbox dù Supabase đã cấu hình, nên không có email/session để đối chiếu khi hoàn tiền. Exe trả exit=2 'already installed' rồi đóng console ngay khi chạy bằng double-click, khách tưởng ứng dụng lỗi."

invariants_checked:
  consent: "chỉ ghi lead khi body.consent===true (validFreeRequest đã kiểm tra) — row gửi Supabase phải có consent:true"
  retention: "không xóa đơn hàng hay payment record; chỉ lead marketing và file outbox; ngưỡng >= 30 ngày (refund window)"
  no_false_pause: "exe chỉ dừng khi chạy tương tác; redirect output trong CI/test không bị treo"
  env_sync: "khóa retention được khai báo ở mọi nơi như các khóa khác"

verify:
  - "node --test test/free-lead-supabase-row.test.js test/nurture.test.js test/free-funnel.test.js"
  - "npm run lint/audit/case/workflow/test/build"
  - "POST /api/free-download lên apex -> leadVia='supabase'; SELECT free_leads thấy bản ghi"
  - "chạy exe không đối số từ Explorer -> hiện dòng 'Press any key' trước khi đóng"

verified:
  - cmd: "node --test test/free-lead-supabase-row.test.js test/nurture.test.js test/free-funnel.test.js test/data-driven-free.test.js"
    result: "PASS — 18 tests (gồm cả regression outbox: một tham chiếu tên biến cũ khiến ghi outbox rơi xuống unavailable, đã sửa)"
  - cmd: "npm run lint && npm run audit && npm run case && npm run workflow && npm test && npm run build"
    result: "PASS — lint 314 files; audit 36 groups 0 issues; case 498 refs; workflow 13; 965 tests/148 files; build 263 deploy files"
  - note: "Live: POST /api/free-download trên cả apex/Fly/Render trước khi sửa đều trả leadVia=outbox kèm log 'consent is not defined'; insert trực tiếp bằng service key thành công — lỗi nằm ở code, không phải quyền Supabase. Kiểm chứng lại leadVia=supabase + SELECT sau deploy."
