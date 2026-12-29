// Security scanner — quét tĩnh mã nguồn và dependency để tìm lỗ hổng bảo mật.
//
// Chỉ ĐỌC file, không ghi gì vào src/. Kết quả xuất ra JSON có thể tiêu thụ
// bởi security-ai-analyze.mjs (AI phân loại thật/giả) và security-auto-patch.mjs (vá tự động).
//
//   node scripts/security-scan.mjs           # quét toàn bộ repo, in JSON findings
//   node scripts/security-scan.mjs --json    # cùng, chỉ in JSON (không log nhịp)
//   node scripts/security-scan.mjs --root <dir>  # quét thư mục khác (dùng test)
//
// Mỗi finding: { id, check, severity, file, line, detail, evidence, autoFixable }
import { readFile, readdir } from "node:fs/promises";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { env, isConfigured } from "../src/config.js";
import { walkProjectFiles } from "./lib/files.mjs";
import { stripComments } from "./lib/source.mjs";

const rootFlag = process.argv.indexOf("--root");
let root = rootFlag > -1 ? path.resolve(process.argv[rootFlag + 1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jsonOnly = process.argv.includes("--json");

const findings = [];
const fail = (check, severity, file, detail, evidence, autoFixable = false) => {
  findings.push({ id: `${check}-${findings.length + 1}`, check, severity, file, line: 0, detail, evidence, autoFixable });
};
const failAt = (check, severity, file, line, detail, evidence, autoFixable = false) => {
  findings.push({ id: `${check}-${findings.length + 1}`, check, severity, file, line, detail, evidence, autoFixable });
};

// Tokens đánh dấu giá trị nhạy cảm có thể bị hardcode. Không bao giờ ghi giá trị
// thực vào findings — chỉ ghi tên file và dòng để developer xem lại.
const SECRET_PATTERNS = [
  { name: "apiKey", re: /(?:api[_-]?key|apikey)\s*[:=]\s*["']([^"']{8,})["']/gi },
  { name: "secretKey", re: /(?:secret[_-]?key|secretkey)\s*[:=]\s*["']([^"']{8,})["']/gi },
  { name: "privateKey", re: /(?:private[_-]?key|privatekey)\s*[:=]\s*["']([^"']{16,})["']/gi },
  { name: "accessToken", re: /(?:access[_-]?token|accesstoken)\s*[:=]\s*["']([^"']{16,})["']/gi },
  { name: "password", re: /(?:password|passwd|pwd)\s*[:=]\s*["']([^"']{6,})["']/gi },
  { name: "bearerToken", re: /Bearer\s+["']?([A-Za-z0-9\-_.]{20,})["']?/gi },
  { name: "mongodbUri", re: /mongodb(?:\+srv)?:\/\/[^\s"']+/gi },
  { name: "supabaseKey", re: /(?:SUPABASE|supabase)[_-]?(?:service[_-]?)?(?:role[_-]?)?(?:key|KEY)\s*[:=]\s*["']([^"']{16,})["']/gi },
  { name: "paypalSecret", re: /(?:PAYPAL|paypal)[_-]?(?:client[_-]?)?(?:secret|SECRET)\s*[:=]\s*["']([^"']{16,})["']/gi },
  { name: "resendKey", re: /(?:RESEND|resend)[_-]?(?:api[_-]?)?(?:key|KEY)\s*[:=]\s*["']([^"']{16,})["']/gi },
];

// Các endpoint /api/* cần rate-limit hoặc xác thực. Được liệt kê từ src/app.js.
const API_ROUTES_RE = /app\.(?:post|get|patch|put|delete)\(\s*"(\/api\/[^"]+)"/g;

// Các mẫu lỗi bảo mật phổ biến trong mã nguồn JavaScript/Node.
const CODE_PATTERNS = [
  { name: "sqlConcat", re: /(?:SELECT|INSERT|UPDATE|DELETE|DROP)[\s\S]{0,80}?\$\{/g, severity: "P2", detail: "Câu SQL ghép chuỗi/template literal — rủi ro SQL injection", autoFixable: false },
  { name: "evalUsage", re: /\beval\s*\(/g, severity: "P2", detail: "Sử dụng eval() — rủi ro thực thi mã", autoFixable: false },
  { name: "innerHTML", re: /\.innerHTML\s*=/g, severity: "P3", detail: "Gán innerHTML trực tiếp — rủi ro XSS", autoFixable: false },
  { name: "documentWrite", re: /\bdocument\.write\s*\(/g, severity: "P3", detail: "Sử dụng document.write() — rủi ro XSS", autoFixable: false },
  { name: "disableSecurity", re: /(?:verifyWebhook|verifySignature)\s*[:=]\s*false/gi, severity: "P1", detail: "Tắt xác thực webhook/chữ ký bên thứ ba", autoFixable: false },
  { name: "noRateLimit", re: /app\.(?:post|get)\s*\(\s*"\/api\/(?!health|products|lookup)/g, severity: "P3", detail: "Endpoint API có thể thiếu rate-limit — cần xem lại", autoFixable: true },
];

const EXCLUDED_DIRS = new Set(["node_modules", ".git", ".cache", ".gbuildcache", "publish-output", "release", "logs", "data", "build-reports", "postmortems", "prove-otel-data-NlAWyN"]);

const EXCLUDED_FILES = new Set([
  "scripts/security-scan.mjs",
  "scripts/security-ai-analyze.mjs",
  "scripts/security-auto-patch.mjs",
  "scripts/security-orchestrator.mjs",
]);

const SOURCE_EXT = /\.(mjs|js|ts|tsx|jsx|json|env)$/i;

// Đọc toàn bộ src/app.js để biết route nào đã có rate-limit.
let appSource = "";
let routesWithRateLimit = new Set();
async function loadAppRoutes() {
  const appPath = path.join(root, "src", "app.js");
  if (existsSync(appPath)) {
    appSource = await readFile(appPath, "utf8");
    for (const match of appSource.matchAll(API_ROUTES_RE)) {
      routesWithRateLimit.add(match[1]);
    }
  }
}

// Kiểm tra route có được bao bởi rate-limit middleware không (xem xét cả route handler cùng block).
function routeHasRateLimit(route) {
  const idx = appSource.indexOf(`"${route}"`);
  if (idx < 0) return false;
  // Lấy đoạn từ đầu route đến hết handler (tìm đến dấu ';' hoặc '}' đóng gần nhất đơn giản).
  const window = appSource.slice(Math.max(0, idx - 200), idx + 400);
  return /(?:rateLimiter|throttle|tooManyAttempts|checkoutThrottled|freeDownloadThrottled|healthThrottled|searchQueryThrottled|licenseThrottled|downloadThrottled|adminThrottled)/.test(window);
}

// --- Scan 1: Hardcoded secrets trong source (loại trừ config.js, .env, test fixtures) ---
async function scanHardcodedSecrets() {
  const files = [];
  for (const dir of ["src", "scripts", "public", "deploy", "cloudflare", "supabase"]) {
    const full = path.join(root, dir);
    if (!existsSync(full)) continue;
    for (const abs of await walkProjectFiles(full)) {
      const rel = path.relative(root, abs).replaceAll("\\", "/");
      if (!SOURCE_EXT.test(rel)) continue;
      if (EXCLUDED_FILES.has(rel)) continue;
      if (rel.endsWith(".env") || rel.endsWith(".env.example")) continue;
      if (rel === "src/config.js") continue; // config.js đọc env, không hardcode secret
      files.push(rel);
    }
  }
  // .github workflows cũng quét (trừ fixtures)
  const ghDir = path.join(root, ".github");
  if (existsSync(ghDir)) {
    for (const name of await readdir(ghDir, { recursive: true, withFileTypes: true })) {
      if (!name.isFile()) continue;
      const rel = path.join(".github", name.parentPath.slice(ghDir.length + 1) || "", name.name).replaceAll("\\", "/");
      if (!SOURCE_EXT.test(rel)) continue;
      if (EXCLUDED_FILES.has(rel)) continue;
      files.push(rel);
    }
  }

  for (const rel of files) {
    let source;
    try { source = await readFile(path.join(root, rel), "utf8"); } catch { continue; }
    const stripped = stripComments(source);
    const lines = source.split("\n");
    for (const pat of SECRET_PATTERNS) {
      for (const match of stripped.matchAll(pat.re)) {
        const lineNo = (stripped.slice(0, match.index).match(/\n/g) || []).length + 1;
        const lineText = lines[lineNo - 1] || "";
        // Bỏ qua nếu giá trị là process.env hoặc biến cấu hình rõ ràng
        if (/process\.env\b/.test(lineText) || /\$\{.*env/i.test(lineText)) continue;
        failAt("hardcodedSecret", "P1", rel, lineNo,
          `Có thể hardcode secret (${pat.name}) vào mã nguồn — đọc từ env qua src/config.js`,
          lineText.trim().slice(0, 120), true);
      }
    }
  }
}

// --- Scan 2: API routes thiếu rate-limit ---
async function scanMissingRateLimit() {
  await loadAppRoutes();
  // Đọc lại app.js đã load ở trên. routesWithRateLimit đã được điền từ API_ROUTES_RE,
  // nhưng chúng ta cần biết route nào thực sự có rate-limit middleware.
  // routesWithRateLimit chứa TẤT CẢ route /api/; ta lọc những route không có rate-limit trong block.
  for (const route of routesWithRateLimit) {
    if (route === "/api/health") continue; // health không cần rate-limit chặt (có healthThrottled riêng)
    if (!routeHasRateLimit(route)) {
      failAt("missingRateLimit", "P3", "src/app.js", 0,
        `Endpoint ${route} không có rate-limit middleware — có thể bị brute-force / scraping`,
        `app.post/get "${route}"`, true);
    }
  }
}

// --- Scan 3: Mã mẫu lỗi bảo mật trong source ---
async function scanCodePatterns() {
  const dirs = ["src", "scripts", "public"];
  for (const dir of dirs) {
    const full = path.join(root, dir);
    if (!existsSync(full)) continue;
    for (const abs of await walkProjectFiles(full)) {
      const rel = path.relative(root, abs).replaceAll("\\", "/");
      if (!/\.(mjs|js)$/i.test(rel)) continue;
      if (EXCLUDED_FILES.has(rel)) continue;
      let source;
      try { source = await readFile(path.join(root, rel), "utf8"); } catch { continue; }
      const stripped = stripComments(source);
      const lines = source.split("\n");
      for (const pat of CODE_PATTERNS) {
        for (const match of stripped.matchAll(pat.re)) {
          const lineNo = (stripped.slice(0, match.index).match(/\n/g) || []).length + 1;
          const lineText = lines[lineNo - 1] || "";
          failAt("codePattern", pat.severity, rel, lineNo,
            pat.detail, lineText.trim().slice(0, 160), pat.autoFixable);
        }
      }
    }
  }
}

// --- Scan 4: Security headers ---
async function scanSecurityHeaders() {
  const serverPath = path.join(root, "src", "server.js");
  let source = "";
  try { source = await readFile(serverPath, "utf8"); } catch { /* server.js không có headers, kiểm tra app.js */ }
  const appPath = path.join(root, "src", "app.js");
  try { source += "\n" + await readFile(appPath, "utf8"); } catch { /* ignore */ }
  const hasCSP = /content-security-policy|Content-Security-Policy|csp|helmet/i.test(source);
  const hasHSTS = /strict-transport-security|Strict-Transport-Security|hsts/i.test(source);
  const hasXCTO = /x-content-type-options|X-Content-Type-Options/i.test(source);
  const hasReferrer = /referrer-policy|Referrer-Policy/i.test(source);
  const missing = [];
  if (!hasCSP) missing.push("Content-Security-Policy");
  if (!hasHSTS) missing.push("Strict-Transport-Security");
  if (!hasXCTO) missing.push("X-Content-Type-Options");
  if (!hasReferrer) missing.push("Referrer-Policy");
  if (missing.length) {
    fail("missingSecurityHeaders", "P2", "src/server.js / src/app.js",
      `Thiếu security headers: ${missing.join(", ")}`, missing.join(", "), true);
  }
}

// --- Scan 5: CORS configuration ---
async function scanCors() {
  const corsPath = path.join(root, "cloudflare", "r2-cors.json");
  if (!existsSync(corsPath)) {
    fail("missingCorsConfig", "P3", "cloudflare/r2-cors.json", "Thiếu file cấu hình CORS cho R2 bucket", "", true);
    return;
  }
  let cors;
  try { cors = JSON.parse(await readFile(corsPath, "utf8")); } catch { return; }
  const origins = Array.isArray(cors) ? cors : (cors.allowedOrigins || cors.Origins || []);
  const hasWildcard = origins.some((o) => String(o) === "*");
  if (hasWildcard) {
    fail("corsWildcard", "P2", "cloudflare/r2-cors.json", "CORS cho phép wildcard (*) — mọi origin đều có thể upload", "", true);
  }
}

// --- Scan 6: Dependency vulnerabilities (npm audit) ---
async function scanDependencies() {
  if (!isConfigured.supabase && !env.r2.accountId) {
    // Chỉ chạy npm audit khi có thể xác thực (tránh gọi network không cần thiết trong test)
    return;
  }
  // Gọi npm audit --audit-level=high qua shell, đọc JSON output.
  const { execSync } = await import("node:child_process");
  let auditOutput = "";
  try {
    auditOutput = execSync("npm audit --audit-level=high --json", { cwd: root, encoding: "utf8", timeout: 60000 });
  } catch (error) {
    // npm audit trả exit code khác 0 khi có lỗ hổng — đó là output chúng ta cần.
    auditOutput = error.stdout || "";
  }
  try {
    const report = JSON.parse(auditOutput);
    const advisories = report.advisories || {};
    for (const [id, adv] of Object.entries(advisories)) {
      const severity = (adv.severity || "moderate").toLowerCase();
      let mapped = "P3";
      if (severity === "critical") mapped = "P1";
      else if (severity === "high") mapped = "P2";
      else if (severity === "moderate") mapped = "P3";
      else if (severity === "low") mapped = "P4";
      fail("dependencyVuln", mapped, `package.json / node_modules/${adv.module_name || id}`,
        `Dependency vulnérability: ${adv.title || adv.advisory || id} (${adv.severity})`,
        `npm audit advisory #${id}`, adv.patches && adv.patches.length > 0);
    }
  } catch {
    // Không parse được JSON — bỏ qua, không gây fail gate.
  }
}

export async function runScan(rootDir) {
  findings.length = 0;
  if (rootDir) root = path.resolve(rootDir);
  await scanHardcodedSecrets();
  await scanMissingRateLimit();
  await scanCodePatterns();
  await scanSecurityHeaders();
  await scanCors();
  await scanDependencies();
  return findings;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  (async () => {
    const result = await runScan();
    if (jsonOnly) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(`[security-scan] ${result.length} findings`);
      for (const f of result) {
        console.log(`  [${f.severity}] ${f.check} @ ${f.file}:${f.line} — ${f.detail}`);
      }
      process.exit(result.length > 0 ? 1 : 0);
    }
  })();
}
