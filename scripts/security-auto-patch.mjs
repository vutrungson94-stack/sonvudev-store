// Security Auto-Patcher — vá tự động các lỗ hổng đã xác nhận an toàn.
//
// Chỉ áp dụng bản vá đơn giản, rõ ràng, không thay đổi hành vi nghiệp vụ.
// Các lỗi phức tạp tạo change-plan để review thủ công.
//
//   node scripts/security-auto-patch.mjs --analyzed <file-json> [--apply]
//   --apply: thực sự áp dụng bản vá (mặc định chỉ preview/dry-run)
//
// Kết quả: { patched: [], planned: [], skipped: [], report: string }
import { readFile, writeFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { env } from "../src/config.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const applyFlag = process.argv.includes("--apply");
const analyzedFlag = process.argv.indexOf("--analyzed");
const analyzedFile = analyzedFlag > -1 ? process.argv[analyzedFlag + 1] : null;

const patched = [];
const planned = [];
const skipped = [];

function log(action, file, detail) {
  console.log(`[security-auto-patch] ${action} ${file}: ${detail}`);
}

// --- Fix 1: CORS wildcard → origin cụ thể từ APP_URL ---
async function fixCorsWildcard(finding) {
  const corsPath = path.join(root, "cloudflare", "r2-cors.json");
  if (!existsSync(corsPath)) {
    skipped.push({ ...finding, reason: "r2-cors.json không tồn tại" });
    return;
  }
  let cors;
  try { cors = JSON.parse(await readFile(corsPath, "utf8")); } catch {
    skipped.push({ ...finding, reason: "r2-cors.json không parse được JSON" });
    return;
  }
  const origins = Array.isArray(cors) ? cors : (cors.allowedOrigins || cors.Origins || []);
  if (!origins.includes("*")) {
    skipped.push({ ...finding, reason: "CORS đã không có wildcard" });
    return;
  }
  const fixedOrigins = origins.filter((o) => String(o) !== "*");
  if (env.appUrl) fixedOrigins.push(env.appUrl);
  const fixed = Array.isArray(cors) ? fixedOrigins : { ...cors, allowedOrigins: fixedOrigins };
  if (applyFlag) {
    await writeFile(corsPath, JSON.stringify(fixed, null, 2) + "\n");
    patched.push({ ...finding, fix: "CORS: thay wildcard bằng origin cụ thể + APP_URL", file: corsPath });
    log("PATCHED", corsPath, "thay wildcard CORS bằng origin cụ thể");
  } else {
    planned.push({ ...finding, fix: "CORS: thay wildcard bằng origin cụ thể + APP_URL", file: corsPath });
    log("PLANNED", corsPath, "thay wildcard CORS bằng origin cụ thể + APP_URL");
  }
}

// --- Fix 2: Missing security headers → ghi vào báo cáo (cần edit src/server.js thủ công) ---
async function fixMissingSecurityHeaders(finding) {
  planned.push({ ...finding, fix: "Thêm security headers vào src/server.js (CSP, HSTS, X-Content-Type-Options, Referrer-Policy)", file: "src/server.js" });
  log("PLANNED", "src/server.js", "thêm security headers thiếu");
}

// --- Fix 3: Missing rate-limit → ghi vào báo cáo (cần edit src/app.js thủ công) ---
async function fixMissingRateLimit(finding) {
  planned.push({ ...finding, fix: "Thêm rate-limit middleware cho endpoint API (reuse src/rate-limit.js createRateLimiter)", file: "src/app.js" });
  log("PLANNED", "src/app.js", "thêm rate-limit cho endpoint");
}

// --- Fix 4: Hardcoded secret → ghi vào báo cáo (cần di chuyển sang env thủ công) ---
async function fixHardcodedSecret(finding) {
  planned.push({ ...finding, fix: "Di chuyển giá trị nhạy cảm vào biến môi trường, đọc qua src/config.js", file: finding.file });
  log("PLANNED", finding.file, "di chuyển hardcode secret sang env");
}

// --- Fix 5: Dependency vuln → ghi vào báo cáo (npm audit fix thủ công) ---
async function fixDependencyVuln(finding) {
  planned.push({ ...finding, fix: "Cập nhật package bị lỗ hổng (npm audit fix), kiểm tra lại sau khi cập nhật", file: finding.file });
  log("PLANNED", finding.file, "cập nhật dependency bị lỗ hổng");
}

// --- Fix 6: Code pattern (eval, innerHTML, SQL concat, tắt verifyWebhook) → báo cáo ---
async function fixCodePattern(finding) {
  planned.push({ ...finding, fix: "Sửa mẫu mã dangerous theo hướng dẫn bảo mật", file: finding.file });
  log("PLANNED", finding.file, "sửa mẫu mã dangerous");
}

const fixers = {
  corsWildcard: fixCorsWildcard,
  missingSecurityHeaders: fixMissingSecurityHeaders,
  missingRateLimit: fixMissingRateLimit,
  hardcodedSecret: fixHardcodedSecret,
  dependencyVuln: fixDependencyVuln,
  codePattern: fixCodePattern,
};

export async function runAutoPatch(analyzedFindings) {
  for (const f of analyzedFindings) {
    // Chỉ xử lý findings đã xác nhận và severity P1-P2 (nguy hiểm) hoặc autoFixable
    if (!f.aiConfirmed) {
      skipped.push({ ...f, reason: "Chưa được AI xác nhận" });
      continue;
    }
    const fixer = fixers[f.check];
    if (!fixer) {
      skipped.push({ ...f, reason: "Không có fixer cho check này" });
      continue;
    }
    await fixer(f);
  }

  const report = [
    "# Báo cáo tự động vá bảo mật",
    `Ngày: ${new Date().toISOString()}`,
    `Tổng findings đã phân tích: ${analyzedFindings.length}`,
    `Đã vá (patched): ${patched.length}`,
    `Cần review thủ công (planned): ${planned.length}`,
    `Bỏ qua (skipped): ${skipped.length}`,
    "",
    "## Đã vá",
    ...patched.map((p) => `- ${p.file}: ${p.fix}`),
    "",
    "## Cần review thủ công",
    ...planned.map((p) => `- ${p.file}: ${p.fix} (severity ${p.aiSeverity})`),
    "",
    "## Bỏ qua",
    ...skipped.map((s) => `- ${s.check} @ ${s.file}: ${s.reason}`),
    "",
  ].join("\n");

  return { patched, planned, skipped, report };
}

export function writeReport(report, outPath) {
  return writeFile(outPath, report);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    if (!analyzedFile || !existsSync(analyzedFile)) {
      console.error("Cần --analyzed <file-json> (kết quả từ security-ai-analyze.mjs)");
      process.exit(2);
    }
    const analyzed = JSON.parse(await readFile(analyzedFile, "utf8"));
    const result = await runAutoPatch(analyzed);
    const reportPath = path.join(root, "security-patch-report.md");
    await writeReport(result.report, reportPath);
    console.log(result.report);
    console.log(`\n[security-auto-patch] báo cáo ghi vào ${reportPath} (${applyFlag ? "đã áp dụng" : "chỉ preview"})`);
    process.exit(0);
  })();
}
