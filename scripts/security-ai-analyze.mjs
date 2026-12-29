// Security AI Analyzer — phân tích kết quả quét bảo mật bằng Gemini.
//
// Chỉ gửi aggregated findings (tên check, severity, file, dòng, mẫu mã ngắn) lên Gemini.
// KHÔNG gửi secret, PII, token, số thẻ. Gemini trả về phân loại thật/giả, severity P1-P4,
// và đề xuất cách vá. Nếu không có GEMINI_API_KEY thì chạy deterministic fallback.
//
//   node scripts/security-ai-analyze.mjs --findings <file-json>  # phân tích findings từ scanner
//   node scripts/security-ai-analyze.mjs --scan                  # chạy scan + phân tích luân phiên
import { readFile, writeFile } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { env, isConfigured } from "../src/config.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const findingsFlag = process.argv.indexOf("--findings");
const scanFlag = process.argv.indexOf("--scan");
const findingsFile = findingsFlag > -1 ? process.argv[findingsFlag + 1] : null;
const doScan = scanFlag > -1;

// Severity mapping theo SLA.md (P1 Critical → P4 Low)
export function mapSeverity(severity) {
  const s = String(severity || "").toLowerCase();
  if (s === "critical" || s === "p1") return "P1";
  if (s === "high" || s === "p2") return "P2";
  if (s === "medium" || s === "moderate" || s === "p3") return "P3";
  if (s === "low" || s === "p4") return "P4";
  return "P3";
}

// --- Deterministic fallback (không cần Gemini) ---
function deterministicAnalyze(findings) {
  return findings.map((f) => ({
    ...f,
    aiConfirmed: true,
    aiConfidence: "medium",
    aiSeverity: mapSeverity(f.severity),
    aiReason: `Quy tắc xác định: ${f.check} severity ${f.severity} → ${mapSeverity(f.severity)}`,
    aiRemediation: suggestRemediation(f),
    aiAutoFixable: f.autoFixable && isSafeToAutoFix(f),
  }));
}

function suggestRemediation(f) {
  switch (f.check) {
    case "hardcodedSecret": return "Di chuyển giá trị vào biến môi trường, đọc qua src/config.js (env wins over file).";
    case "missingRateLimit": return "Thêm rate-limit middleware cho endpoint (xem src/rate-limit.js, reuse createRateLimiter).";
    case "missingSecurityHeaders": return "Thêm header thiếu vào src/server.js (CSP, HSTS, X-Content-Type-Options, Referrer-Policy).";
    case "corsWildcard": return "Thay wildcard (*) bằng danh sách origin cụ thể từ APP_URL.";
    case "dependencyVuln": return "Cập nhật package lên phiên bản không bị lỗ hổng (npm audit fix).";
    case "codePattern": return "Xem lại mẫu mã dangerous (eval, innerHTML, SQL concat, tắt verifyWebhook).";
    default: return "Xem lại tìmings theo tài liệu bảo mật (assets/policies/security-policy.md).";
  }
}

function isSafeToAutoFix(f) {
  // Chỉ các lỗi đơn giản, rõ ràng, có test coverage mới được auto-fix.
  const safeChecks = ["missingRateLimit", "missingSecurityHeaders", "corsWildcard", "hardcodedSecret"];
  return safeChecks.includes(f.check);
}

// --- Gemini analysis ---
function buildPrompt(findings) {
  const safe = findings.map((f) => ({
    check: f.check,
    severity: f.severity,
    file: f.file,
    line: f.line,
    detail: f.detail,
    evidence: f.evidence ? String(f.evidence).slice(0, 200) : "",
    autoFixable: f.autoFixable,
  }));
  return [
    "Bạn là chuyên viên bảo mật ứng dụng web (AppSec) cho SonVuDev Store (Node.js/Express).",
    "Dưới đây là danh sách kết quả quét bảo mật tĩnh (aggregated findings).",
    "NHIỆM VỤ: (1) Xác nhận mỗi finding là lỗ hổng THẬT hay FALSE POSITIVE; (2) Phân loại severity P1(P critical)–P4(P low) theo SLA.md; (3) Đề xuất cách khắc phục ngắn gọn; (4) Đánh giá có thể TỰ ĐỘNG VÁ an toàn không (chỉ những lỗi đơn giản, rõ ràng, không thay đổi hành vi nghiệp vụ).",
    "QUAN TRỌNG: KHÔNG bao giờ yêu cầu hoặc in ra secret, token, API key, mật khẩu, số thẻ, PII của khách hàng. Chỉ nhận tên file, dòng, loại lỗi.",
    "Trả về JSON mảng, mỗi phần tử: {id, confirmed: boolean, confidence: 'high'|'medium'|'low', severity: 'P1'|'P2'|'P3'|'P4', reason: string, remediation: string, autoFixable: boolean}.",
    "Dữ liệu findings: " + JSON.stringify(safe, null, 2),
  ].join("\n");
}

export async function analyzeWithGemini(findings) {
  if (!isConfigured.gemini) {
    return deterministicAnalyze(findings);
  }
  try {
    const { GoogleGenerativeAI } = await import("@google/generative-ai");
    // package.json không có @google/generative-as dependency. Dùng fetch REST thay vì cài dependency mới.
    const apiKey = env.gemini.apiKey;
    const model = env.gemini.model || "gemini-flash-latest";
    const prompt = buildPrompt(findings);
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    });
    if (!resp.ok) {
      console.warn(`[security-ai-analyze] Gemini trả về ${resp.status}, dùng fallback quy tắc xác định.`);
      return deterministicAnalyze(findings);
    }
    const data = await resp.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const jsonText = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
    let parsed;
    try { parsed = JSON.parse(jsonText); } catch {
      // Fallback: cố gắng trích xuất mảng JSON từ trong text
      const m = text.match(/\[[\s\S]*\]/);
      parsed = m ? JSON.parse(m[0]) : deterministicAnalyze(findings);
    }
    if (!Array.isArray(parsed)) return deterministicAnalyze(findings);
    return parsed.map((item, idx) => {
      const base = findings[idx] || {};
      return {
        ...base,
        aiConfirmed: item.confirmed !== false,
        aiConfidence: item.confidence || "medium",
        aiSeverity: mapSeverity(item.severity || base.severity),
        aiReason: item.reason || `Gemini phân tích: ${base.check}`,
        aiRemediation: item.remediation || suggestRemediation(base),
        aiAutoFixable: item.autoFixable === true && isSafeToAutoFix(base),
      };
    });
  } catch (error) {
    console.warn(`[security-ai-analyze] Lỗi gọi Gemini: ${error.message}, dùng fallback quy tắc xác định.`);
    return deterministicAnalyze(findings);
  }
}

export async function runAnalyze(findings) {
  const analyzed = await analyzeWithGemini(findings);
  // Đảm bảo mọi finding đều có trường ai-*
  return analyzed.map((f) => ({
    ...f,
    aiConfirmed: f.aiConfirmed !== undefined ? f.aiConfirmed : true,
    aiConfidence: f.aiConfidence || "medium",
    aiSeverity: f.aiSeverity || mapSeverity(f.severity),
    aiReason: f.aiReason || `Quy tắc: ${f.check}`,
    aiRemediation: f.aiRemediation || suggestRemediation(f),
    aiAutoFixable: f.aiAutoFixable !== undefined ? f.aiAutoFixable : isSafeToAutoFix(f),
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    let findings;
    if (findingsFile && existsSync(findingsFile)) {
      findings = JSON.parse(await readFile(findingsFile, "utf8"));
    } else if (doScan) {
      const { runScan } = await import("./security-scan.mjs");
      findings = await runScan();
    } else {
      console.error("Cần --findings <file-json> hoặc --scan");
      process.exit(2);
    }
    const result = await runAnalyze(findings);
    console.log(JSON.stringify(result, null, 2));
    const unconfirmed = result.filter((f) => !f.aiConfirmed).length;
    const p1 = result.filter((f) => f.aiSeverity === "P1").length;
    const autoFixable = result.filter((f) => f.aiAutoFixable).length;
    console.error(`[security-ai-analyze] analyzed=${result.length} confirmed=${result.length - unconfirmed} P1=${p1} autoFixable=${autoFixable}`);
    process.exit(p1 > 0 ? 1 : 0);
  })();
}
