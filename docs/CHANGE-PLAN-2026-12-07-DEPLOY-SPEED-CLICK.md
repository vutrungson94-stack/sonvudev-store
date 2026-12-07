# Change plan — 2026-12-07 — deploy GCP nhanh hơn + đếm click quảng cáo first-party

rev: 1

task: "Hai phần: (1) rút ngắn deploy-gcp bằng npm cache mount trong Dockerfile và chỉ prune khi đĩa sắp đầy (giữ layer cache thay vì xoá mỗi lần); (2) chuyển mọi link sponsor qua redirect first-party /go có ghi click — miễn phí, không mạng quảng cáo bên thứ ba, attribution Shopee CPS không đổi."

base: f6446d5d

scope:
  - file: Dockerfile
    region: "cả hai stage npm ci thêm --mount=type=cache,target=/root/.npm"
  - file: .github/workflows/checks.yml
    region: "deploy-gcp: chỉ prune khi dung lượng trống < 3GiB (df avail), ngược lại bỏ qua để giữ builder/layer cache; flock chain giữ nguyên trong nhánh prune"
  - file: src/lib/sponsors.mjs
    region: "sponsorHref(slot): /go?u=<encoded url>&s=<slug?> cho slot hợp lệ; appendSponsorClick(file, entry): append JSONL best-effort, xoay file ở 1MB (-> .1)"
  - file: src/pages.js
    region: "renderSponsorAd + renderSponsorPicks dùng sponsorHref thay href thô; picks giữ slug khi map"
  - file: src/app.js
    region: "route GET /go: chỉ redirect 302 tới URL thuộc cấu hình sponsor hiện tại (so URL đã chuẩn hoá), ngoài danh sách => 404; ghi click {t,u,s,ref-path} vào dataDir/sponsor-clicks.jsonl best-effort; Cache-Control no-store"
  - file: src/robots.js
    region: "thêm /go vào ROBOTS_DISALLOW kèm lý do (endpoint đếm click, không index, crawler không được làm bẩn số đếm)"
  - file: WORKFLOW.md
    region: "mục sponsor §7.5: ghi href đi qua /go đếm click"
  - file: test/provenance.test.js + test/checks-workflow.test.js + test/sponsor-ad.test.js + test/free-context.test.js
    region: "assertion cache mount, prune có điều kiện, href /go; test tích hợp /go 302 đúng URL đã cấu hình / 404 URL lạ / có dòng log click"

why: |
  Deploy: log run #518 cho thấy deploy-gcp 6m21s gồm npm run build trong VM
  3m39s, npm ci runtime 60s tải lại 96 gói mỗi lần (không cache mount), còn
  prune chạy trước mỗi build lại xoá builder cache nên layer cache không
  bao giờ trúng. Chia shard không áp dụng được: deploy là một chuỗi tuần tự
  trên MỘT VM (khoá -> build -> thay container); chạy song song các job
  deploy chính là cuộc đua khoá đã gây fail run #516.
  Click: link Shopee affiliate hiện tại không có cách nào biết lượt click vì
  href đi thẳng ra ngoài. Redirect first-party /go cho phép đếm click bằng
  log của chính site (không phí, không script bên thứ ba, CSP không đổi) —
  và là điều kiện cần để về sau bán vị trí theo click trực tiếp nếu muốn.
  Trung thực: đếm được click không tự tạo doanh thu click; tiền theo click
  chỉ có khi có bên trả theo click (hợp đồng trực tiếp hoặc mạng CPC).
  Qua /go vẫn tới đúng link affiliate nên hoa hồng CPS không đổi.

invariants_checked:
  sponsor_rules: "vẫn first-party text link, rel=sponsored nofollow noopener, nhãn Quảng cáo; /go chỉ redirect tới URL đã cấu hình (không phải open redirect); không lưu IP/UA trong log click"
  no_third_party: "không thêm script/pixel/network quảng cáo nào; /go là route của chính site"
  deploy: "cache mount là cú pháp BuildKit chuẩn (Fly/VM docker hiện đại đều hỗ trợ); prune có điều kiện vẫn chạy khi đĩa < 3GiB trống và vẫn flock"
  robots: "/go vào ROBOTS_DISALLOW một chỗ duy nhất (robots.js) — seo-check đọc cùng hằng số"

tests:
  existing: "sponsor/free-context/provenance/checks-workflow đang PASS ở base (riêng đợt sponsor-scope)"
  added: "assertion cache mount + prune có điều kiện + href /go; tích hợp /go trong free-context (302/404/log)"
  red_first: "sửa test trước, chạy targeted để chứng minh đỏ, rồi mới sửa code"

risk:
  wrong_behavior: "/go bị lạm dụng làm open redirect hoặc log phình vô hạn"
  detection: "route so khớp chính xác với danh sách URL đã cấu hình sau chuẩn hoá URL; ngoài danh sách 404; log xoay ở 1MB; ghi thất bại (fs read-only) vẫn redirect bình thường (best-effort, access log còn ghi request)"

verified:
  - cmd: "gh run view 47742185496 (run #518) jobs + log job deploy-gcp 146376741221"
    result: "Run xanh toàn bộ. deploy-gcp 6m21s theo pha: prune ~15s, deps npm ci 8s, npm run build trong VM 3m39s, runtime npm ci 60s tải lại 96 gói. Shard 7/8 còn 40-44s (trước là 2m12s) — cân bằng shard đợt trước giữ nguyên hiệu quả."
  - cmd: "node --test provenance/checks-workflow/sponsor-ad/sponsor-context/sponsor-rotation/free-context (trước khi sửa)"
    result: "ĐỎ đúng thiết kế: thiếu cache mount, href thô chưa qua /go, thiếu test /go. Một lỗi tự gây: import env trùng trong app.js (đã có ở line 6) — sửa bỏ trùng; và đường dẫn log trong test thiếu thư mục data con của store.dataDir — sửa test cho khớp định nghĩa store."
  - cmd: "sau sửa: targeted 6 file; npm test; npm run build; lint/audit/case/workflow"
    result: "Targeted 36/36 (provenance 3, checks-workflow 7, sponsor-ad 5, sponsor-context 8, sponsor-rotation 7, free-context 7); full suite 141 file xanh; build PASS 257 files; lint 303, audit 36/0, case 476 (thêm 1 tham chiếu /go mới), workflow 13."
  - note: "Shard không áp dụng cho deploy: một VM, một chuỗi tuần tự khoá->build->thay container; song song hoá chỉ tạo lại cuộc đua khoá của run #516. Phần build 3m39s còn lại chỉ giảm mạnh bằng cách build image trên CI rồi VM pull (GHCR) — việc lớn hơn, làm đợt riêng sau khi đợt này ổn định."
  - correction: "2026-12-07 (run #520): cache mount làm deploy-gcp fail ngay ('the --mount option requires BuildKit') vì VM build bằng legacy builder. Đã gỡ mount khỏi Dockerfile (provenance test giờ cấm mount cho tới khi VM có BuildKit) và nâng patcher gcp-prune lên V4 (thêm export DOCKER_BUILDKIT=1 + in docker --version khi maintain). Mount chỉ gắn lại sau khi maintain V4 chạy xanh trên VM và một lượt deploy-gcp dùng mount thành công. Cập nhật cùng ngày: maintain V4 đã cài lên VM thành công (run 47750209094, 'SVD guard V4 inserted and syntax OK', Docker 20.10.24) — mount được gắn lại ở commit kế tiếp và lượt deploy-gcp ngay sau đó là bằng chứng cuối."
