# Change plan — 2026-12-07 — deploy-gcp chờ khóa VM đủ lâu (run #516)

rev: 1

task: "Sửa nguyên nhân run checks #516 fail ở deploy-gcp: lượt chờ khóa deploy trên VM tăng từ 6×30s lên 16×30s và concurrency group của job bỏ hậu tố ref. Kèm assertion khoá chặt trong checks-workflow.test.js để không tái phạm."

base: 489da0cb

scope:
  - file: .github/workflows/checks.yml
    region: "deploy-gcp: concurrency group deploy-gcp-${ref} -> deploy-gcp (một VM, một deploy tại một thời điểm bất kể ref); vòng chờ khóa `for attempt in 1..6` -> $(seq 1 16), thông điệp /16; comment ghi bài học run #516"
  - file: test/checks-workflow.test.js
    region: "trong test GCP deploy: assert seq 1 16 và group deploy-gcp tĩnh"

why: |
  Run 47739221229 (#516, commit db67196b) fail duy nhất ở deploy-gcp:
  log cho thấy VM giữ khóa deploy liên tục qua cả 6 lượt chờ 30s
  (03:02:20 -> 03:05:21, "VM giu khoa deploy lien tuc qua 6 lan thu").
  Một lượt deploy giữ khóa mất ~6,5 phút (đo ở run GMC: step 6m28s),
  nên ngân sách chờ 3 phút hết trước khi khóa được nhả — job fail dù
  không có lỗi deploy nào. Chạy lại cùng commit cũng có thể fail tiếp
  nếu cron 30 phút trên VM vừa bắt đầu deploy. 16×30s = 8 phút chờ,
  vẫn vừa trong timeout 20 phút của job kể cả khi phải deploy lại từ đầu.

invariants_checked:
  single_flight: "flock -n + exit 75 giữ nguyên; chỉ tăng ngân sách chờ ở CI, không đổi ngữ nghĩa khóa phía VM"
  verify_container: "bước verify GIT_COMMIT giữ nguyên — chờ lâu không tạo xanh giả"
  needs_graph: "không đổi needs/timeout của deploy-gcp (20 phút đủ cho 8 phút chờ + ~6,5 phút deploy)"

tests:
  existing: "checks-workflow.test.js đang PASS ở base với assertion flock/GIT_COMMIT/chmod 777"
  added: "assertion seq 1 16 + group tĩnh (đổi expectation có chủ đích theo chính đợt sửa này)"
  verify: "npm run workflow; node --test test/checks-workflow.test.js; quan sát run checks sau push (deploy-gcp không fail vì hết lượt chờ)"

risk:
  wrong_behavior: "chờ 8 phút mỗi lần khóa kẹt thật (deploy treo) làm job lâu hơn trước khi fail"
  detection: "timeout job 20 phút vẫn chặn; log mỗi lượt chờ có timestamp nên nhìn thấy khóa kẹt thật khác với khóa đang được deploy bình thường"

verified:
  - cmd: "gh run view 47739221229 --json jobs + log job deploy-gcp (146367359826) qua API"
    result: "Nguyên nhân gốc xác nhận từ log: 6 lượt chờ khóa đều SX 'deploy/prune dang chay, bo qua (locked)' rồi fail 'VM giu khoa lien tuc qua 6 lan thu' — không có lỗi build/deploy nào trong log. Các job còn lại của run #516 đều success."
  - cmd: "npm run workflow; node --test test/checks-workflow.test.js"
    result: "PASS — 13 workflow parse sạch; checks-workflow 7/7 với assertion mới (seq 1 16 + group tĩnh)."
  - note: "Đợt sửa này đi cùng commit với đợt sponsor-scope (cùng một lần _Sync) để run CI kế tiếp kiểm chứng cả hai thay đổi trên main."
