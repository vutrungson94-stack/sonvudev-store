// Security Orchestrator — điều phối toàn bộ luồng bảo mật AI:
//
//   quét (security-scan) → phân tích AI (security-ai-analyze) → vá tự động (security-auto-patch)
//
//   node scripts/security-orchestrator.mjs               # chạy đầy đủ, in báo cáo
//   node scripts/security-orchestrator.mjs --apply        # cũng áp dụng bản vá an toàn
//   node scripts/security-orchestrator.mjs --out <file>   # ghi báo cáo ra file
import { writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runScan } from "./security-scan.mjs";
import { runAnalyze } from "./security-ai-analyze.mjs";
import { runAutoPatch } from "./security-auto-patch.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const applyFlag = process.argv.includes("--apply");
const outFlag = process.argv.indexOf("--out");
const outPath = outFlag > -1 ? process.argv[outFlag + 1] : null;

export async function runOrchestration({ apply = false } = {}) {
  const startedAt = new Date().toISOString();

  // 1. Quét
  const findings = await runScan();
  console.log(`[security-orchestrator] scan: ${findings.length} findings`);

  // 2. Phân tích AI
  const analyzed = await runAnalyze(findings);
  const confirmed = analyzed.filter((f) => f.aiConfirmed);
  const p1 = analyzed.filter((f) => f.aiSeverity === "P1");
  const autoFixable = analyzed.filter((f) => f.aiAutoFixable);
  console.log(`[security-orchestrator] analyze: confirmed=${confirmed.length} P1=${p1.length} autoFixable=${autoFixable.length}`);

  // 3. Vá tự động (chỉ khi --apply)
  let patchResult = { patched: [], planned: [], skipped: [], report: "" };
  if (apply) {
    patchResult = await runAutoPatch(analyzed);
    console.log(`[security-orchestrator] patch: patched=${patchResult.patched.length} planned=${patchResult.planned.length} skipped=${patchResult.skipped.length}`);
  }

  const report = {
    startedAt,
    finishedAt: new Date().toISOString(),
    summary: {
      findings: findings.length,
      confirmed: confirmed.length,
      p1: p1.length,
      autoFixable: autoFixable.length,
      patched: patchResult.patched.length,
      planned: patchResult.planned.length,
      skipped: patchResult.skipped.length,
      applied: apply,
    },
    findings,
    analyzed,
    patches: patchResult,
  };

  if (outPath) {
    await writeFile(outPath, JSON.stringify(report, null, 2));
    console.log(`[security-orchestrator] báo cáo JSON ghi vào ${outPath}`);
  }

  if (apply) {
    const reportPath = path.join(root, "security-patch-report.md");
    const { writeReport } = await import("./security-auto-patch.mjs");
    await writeReport(patchResult.report, reportPath);
    console.log(`[security-orchestrator] báo cáo vá ghi vào ${reportPath}`);
  }

  // Exit code khác 0 chỉ khi áp dụng vá (--apply) mà vẫn còn P1 chưa được vá.
  // Chế độ preview (không --apply) chỉ đọc + báo cáo, không nên fail CI.
  if (apply) {
    const unhandledP1 = p1.filter((f) => !patchResult.patched.some((p) => p.id === f.id)).length;
    process.exit(unhandledP1 > 0 ? 1 : 0);
  }
  return report;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runOrchestration({ apply: applyFlag });
}
