# AI Security Scan — Hệ thống quét lỗ hổng bảo mật & vá tự động

## Tổng quan

Hệ thống quét lỗ hổng bảo mật bằng AI cho SonVuDev Store, bao gồm:

1. **Quét tĩnh** (`scripts/security-scan.mjs`) — tìm hardcode secret, thiếu rate-limit, thiếu input validation, mã dangerous, thiếu security headers, CORS wildcard, dependency vulnerabilities.
2. **Phân tích AI** (`scripts/security-ai-analyze.mjs`) — dùng Gemini API để xác nhận thật/giả, phân loại severity P1-P4 theo SLA.md, đề xuất cách khắc phục.
3. **Vá tự động** (`scripts/security-auto-patch.mjs`) — áp bản vá an toàn (CORS wildcard, security headers, rate-limit plan, hardcode secret plan, dependency vuln plan).
4. **Điều phối** (`scripts/security-orchestrator.mjs`) — chạy luồng quét → phân tích → vá, xuất báo cáo.
5. **Lịch chạy** (`.github/workflows/security-scan.yml`) — mỗi ngày 02:00 UTC, mỗi push/PR, và trên yêu cầu.

## Chạy cụcuero

```bash
# Quét only (xem kết quả, không sửa gì)
node scripts/security-scan.mjs

# Quét + phân tích AI (xem phân loại, không sửa)
node scripts/security-orchestrator.mjs

# Quét + phân tích + vá tự động (áp bản vá an toàn, chỉ preview nếu không --apply)
node scripts/security-orchestrator.mjs --apply

# Chỉ xem preview JSON của kết quả quét
node scripts/security-scan.mjs --json
```

## Scripts npm

```bash
npm run security:scan        # node scripts/security-scan.mjs
npm run security:ai:analyze  # node scripts/security-ai-analyze.mjs --scan
npm run security:auto-patch  # node scripts/security-auto-patch.mjs --analyzed <file>
npm run security:run         # node scripts/security-orchestrator.mjs --apply
```

## Severity (theo SLA.md)

| Mức | Định nghĩa | Thời gian phản hồi | Thời gian khắc phục |
|-----|------------|-------------------|-------------------|
| P1 (Critical) | Dịch vụ không hoạt động, không thanh toán được, chẻ secret/thanh toán | ≤ 15 phút | ≤ 1 giờ |
| P2 (High) | Tính năng quan trọng bị giảm sút, thiếu security headers, CORS wildcard | ≤ 1 giờ | ≤ 4 giờ |
| P3 (Medium) | Lỗi nhỏ, thiếu rate-limit, dependency vuln trung bình | ≤ 4 giờ | ≤ 1 ngày |
| P4 (Low) | Lỗi giao diện, văn bản sai | ≤ 1 ngày | ≤ 3 ngày |

## Nguyên tắc an toàn

- **Chỉ đọc**: security-scan.mjs chỉ đọc file, không ghi vào `src/` trừ khi `--apply` qua orchestrator.
- **Không gửi secret lên AI**: Gemini chỉ nhận aggregated findings (tên check, severity, file, dòng, mẫu mã ngắn). Không gửi secret, token, PII, số thẻ.
- **Auto-patch保守**: chỉ áp bản vá đơn giản, rõ ràng, không thay đổi hành vi nghiệp vụ. Các lỗi phức tạp tạo change-plan để review thủ công.
- **Mọi vá tạo commit riêng**, có thể revert. Không bao giờ force-push trên `main`.
- **Gemini không cấu hình**: nếu `GEMINI_API_KEY` chưa thiết lập, dùng quy tắc xác định (deterministic fallback) thay vì bỏ lỡ kiểm tra.

## Báo cáo

Sau mỗi lần chạy, xuất ra:
- `security-scan-report.json` — kết quả quét + phân tích chi tiết (JSON).
- `security-patch-report.md` — bản tóm tắt đã vá / cần review (Markdown).

Các file này được upload làm artifact trong GitHub Actions (retention 30 ngày).

## Integration với gate hiện có

Hệ thống này **không thay thế** gate bảo mật hiện tại:
- `npm run audit` (36 nhóm static check) — vẫn chạy trên mọi build.
- `codeql.yml` (tuần 1 lần, JavaScript/TypeScript).
- `secret-scanning.yml` (gitleaks, mỗi push/PR).
- `security-policy.md` (vòng đời sự� cố: phát hiện → phân loại → khắc phục → postmortem).

Hệ thống AI là lớp bổ sung: quét thường xuyên hơn (hàng ngày), phân loại bằng AI, và vá tự động những gì an toàn.

## Cảnh báo

- Auto-patch chỉ áp dụng khi `--apply` được truyền. Mặc định là preview-only.
- Nếu có P1 chưa xử lý sau khi chạy orchestrator, process exit code = 1 (làm fail CI workflow).
- Không auto-patch payment/PayPal routes — mọi thay đổi liên quan thanh toán phải review thủ công.
