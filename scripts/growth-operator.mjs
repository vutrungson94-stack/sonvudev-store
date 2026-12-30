// Growth operator: turns measured signals into a self-adjusting work plan.
//
//   node scripts/growth-operator.mjs            # live (APP_URL) + repo metrics
//   node scripts/growth-operator.mjs --offline  # repo files only, no network
//
// WHY IT EXISTS
// An AI session is awake only while it runs. This script is the alarm clock:
// the growth-operator workflow runs it on a schedule, and its output (one
// tracking issue + docs/growth-state.json) is the plan the next session —
// human or AI — picks up. Rules are deterministic and evidence-based: a task
// exists only while the signal that created it exists, so the plan adds and
// drops work by itself (see `dropped`). Nothing here changes a price,
// publishes a product or touches money: `approvalRequired` marks the tasks
// that stop at the owner. A metric that was not measured stays "unknown"
// (repo rule) — the plan then says "keep measuring", never "0 problems".
//
// Signals are injected into evaluateGrowthPlan() so every rule has a test
// that makes it fire and clear. The CLI only collects them.
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { env } from '../src/config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MB = 1048576;
const OVERSIZE_FILE_MB = 100;
const CATALOG_REVIEW_MB = 500;
const DOWNLOAD_TTL_TARGET_SECONDS = 3600;
// A push needs ~14 minutes for the checks pipeline to serve it on every
// origin (measured 2026-12-30: push 01:40:08Z, deployed-site confirmed
// HEAD serving at 01:53:47Z; worst apex lag observed 17m30s on
// 2026-12-06). Inside this window the previous release serving live is
// the normal rollout state, so deploy-parity waits for the next slot
// instead of crying P0 mid-deploy. Unknown age still fires immediately.
export const DEPLOY_PARITY_GRACE_MINUTES = 30;

// Same best-effort git() shape as scripts/dora-metrics.mjs: '' on any
// failure, so a missing git/HEAD reads as "age unknown", never as 0.
const git = (args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
};

// Products that exist on the owner's disk but not yet on the web shop.
// Each stays on the plan until the owner records a licence/scope review
// (GROWTH_REVIEWED=<id>,<id> — see docs/AUTONOMOUS-GROWTH-PLAN.md). They are
// leads to verify, never an instruction to sell someone else's binary.
export const EXPANSION_CANDIDATES = [
  {
    id: 'expansion:baos',
    title: 'BAOS/BCTC: xác minh phạm vi, bản quyền và thị trường trước khi đóng gói thành sản phẩm bán',
    nextStep: 'Đọc README/source của thư mục BAOS, xác định phần nào là của chủ shop, rồi mới lập kế hoạch đóng gói (publish-product.mjs).',
  },
  {
    id: 'expansion:file-copy-accelerator',
    title: 'File Copy Accelerator: XÁC MINH BẢN QUYỀN trước mọi việc bán hàng (thư mục có dấu hiệu đóng gói ứng dụng bên thứ ba)',
    nextStep: 'Chỉ khi chứng minh được quyền phân phối mới được đưa vào catalog; nếu là bản repack của hãng khác thì bỏ khỏi kế hoạch (GROWTH_REVIEWED).',
  },
  {
    id: 'expansion:usb-format-utility',
    title: 'USB Format Utility chứa Rufus (phần mềm bên thứ ba): chỉ làm nội dung hướng dẫn/freebie kèm giấy phép, không bán như sản phẩm riêng',
    nextStep: 'Viết bài hướng dẫn định dạng USB an toàn (SEO) hoặc đóng gói kèm GPL notice đầy đủ; cấm đặt giá bán cho binary của bên thứ ba.',
  },
  // Owner decision 2026-12-22: ONLY the UI editions are sold (GTest, GBuild,
  // GSync, GToolchain). The CLI repos `_Tests`/`_Build`/`_Sync` are never sold
  // as standalone products. GTest UI is already live (9 SKUs, one installer
  // plus a per-order signed license), so `expansion:toolchain-tests` is
  // reviewed out via GROWTH_REVIEWED and only GBuild/GSync remain here.
  // Staged plan + gates live in docs/TOOLCHAIN-PRODUCTIZATION-PLAN.md; these
  // tasks stay until the owner approves each UI edition and its price.
  {
    id: 'expansion:toolchain-build',
    title: 'GBuild (UI của _Build): dựng giao diện và phát hành khi chủ shop duyệt — KHÔNG bán bản CLI gbuild',
    nextStep: 'Xem docs/TOOLCHAIN-PRODUCTIZATION-PLAN.md giai đoạn 0-1: kiểm chứng launcher Linux/macOS trên CI thật, rồi chờ chủ shop duyệt hướng UI + bảng giá. Cấm niêm yết CLI _Build.',
  },
  {
    id: 'expansion:toolchain-sync',
    title: 'GSync (UI của _Sync): dựng giao diện và phát hành khi chủ shop duyệt — KHÔNG bán bản CLI gsync',
    nextStep: 'Xem docs/TOOLCHAIN-PRODUCTIZATION-PLAN.md giai đoạn 0-1: hoàn tất đánh giá đóng gói, rồi chờ chủ shop duyệt hướng UI + bảng giá. Cấm niêm yết CLI _Sync.',
  },
];

const task = (id, priority, title, evidence, nextStep, approvalRequired = false) =>
  ({ id, priority, title, evidence, nextStep, approvalRequired });

/**
 * Pure rules engine. `signals`:
 *   headSha, healthCommit          — repo HEAD vs what production serves
 *   headAgeMinutes                 — age of the HEAD commit (null = not
 *                                    measured; deploy-parity then fires)
 *   products: [{slug, price, fileSize, fileKey?, fileName?, version?}]
 *             — license SKUs can share one installer file (e.g. the 17
 *               GTest SKUs over one zip); catalog size counts unique files
 *   downloadTtlSeconds             — R2_DOWNLOAD_URL_TTL_SECONDS in effect
 *   slo: {availability, gaps[], availabilityManaged}
 *                                  — from metrics-slo.json (null = unmeasured);
 *                                    managed = availability breach already has a
 *                                    corrective action (overall degraded, not breach)
 *   defectEscapeRate               — null = no tracker data yet
 *   spc: {sufficient, outOfControl[]}
 *   expansionReviewed: [id]
 */
export function evaluateGrowthPlan(signals = {}) {
  const tasks = [];
  const products = Array.isArray(signals.products) ? signals.products : [];
  const paid = products.filter((p) => Number(p.price) > 0);
  const free = products.filter((p) => !(Number(p.price) > 0));
  // Owner-reviewed task ids (GROWTH_REVIEWED env): expansions AND accepted
  // oversize files (e.g. oversize-file:pc-cleanup after the owner chose to
  // keep one all-platforms product). Reviewed = recorded decision, task drops.
  const reviewed = new Set(Array.isArray(signals.expansionReviewed) ? signals.expansionReviewed : []);

  const headAgeMinutes = signals.headAgeMinutes == null ? NaN : Number(signals.headAgeMinutes);
  const headTooYoungToJudge = Number.isFinite(headAgeMinutes) && headAgeMinutes < DEPLOY_PARITY_GRACE_MINUTES;
  if (signals.headSha && signals.healthCommit && signals.headSha !== signals.healthCommit
    && !signals.healthCommit.startsWith(signals.headSha) && !signals.headSha.startsWith(signals.healthCommit)
    && !headTooYoungToJudge) {
    tasks.push(task('deploy-parity', 'P0',
      'Production chưa serve commit HEAD của repo — kiểm tra auto-deploy Fly/Render/GCP và dập cache edge',
      `HEAD=${signals.headSha.slice(0, 7)} live=${signals.healthCommit.slice(0, 7)} headAgeMin=${Number.isFinite(headAgeMinutes) ? Math.round(headAgeMinutes) : 'unknown'}`,
      'Xem GitHub Actions deploy-* cho commit này; nếu xanh mà live cũ thì purge cache + kiểm tra origin-balancer (xem docs/RUNBOOK.md).'));
  }

  if (products.length && !paid.length) {
    tasks.push(task('no-paid-product', 'P0',
      'Catalog chưa có sản phẩm trả phí nào — không có doanh thu trực tiếp',
      `paid=0 free=${free.length}`,
      'Phát hành ít nhất 1 sản phẩm trả phí bằng: npm run product:publish -- <file>. Chủ shop duyệt giá trước khi publish.',
      true));
  }

  if (paid.length && !free.length) {
    tasks.push(task('no-free-magnet', 'P1',
      'Catalog chưa có sản phẩm miễn phí — phễu lead -> nurture -> Pro chưa có đầu vào',
      `paid=${paid.length} free=0`,
      'Đặt price=0 cho bản rút gọn của một sản phẩm trả phí (data/products.json) để /free và nurture có lead.',
      true));
  }

  for (const p of products) {
    const mb = (Number(p.fileSize) || 0) / MB;
    if (mb > OVERSIZE_FILE_MB && !reviewed.has(`oversize-file:${p.slug}`)) {
      tasks.push(task(`oversize-file:${p.slug}`, 'P1',
        `${p.slug} nặng ${mb.toFixed(0)} MB — tách theo nền tảng để mỗi khách chỉ tải đúng bản của mình`,
        `fileSize=${p.fileSize} (${mb.toFixed(1)} MB)`,
        'Build riêng từng nền tảng (vd win-x64), publish từng file, ghi chú SHA-256 từng bản. Khách Windows không phải tải runtime macOS/Linux.'));
    }
  }

  // R2 stores unique files, not SKU rows: license-duration SKUs over one
  // installer (17 GTest SKUs, one zip) must count once. The repo payload
  // carries fileKey; the live API strips it (publicProduct) but keeps
  // fileName/fileSize/version, so that triple is the fallback identity.
  // No identity at all keeps the old per-SKU count (fail-safe visibility).
  const uniqueFiles = new Map();
  products.forEach((p, i) => {
    const key = String(p.fileKey || p.file_key || '').trim();
    const name = String(p.fileName || p.file_name || '').trim();
    const id = key ? `k:${key}`
      : name ? `n:${name}|${Number(p.fileSize) || 0}|${p.version || ''}`
        : `u:${i}`;
    const size = Number(p.fileSize) || 0;
    uniqueFiles.set(id, Math.max(uniqueFiles.get(id) || 0, size));
  });
  const totalMb = [...uniqueFiles.values()].reduce((s, n) => s + n, 0) / MB;
  if (totalMb > CATALOG_REVIEW_MB) {
    tasks.push(task('catalog-size-review', 'P2',
      `Tổng dung lượng catalog ${totalMb.toFixed(0)} MB — rà soát lưu trữ R2 và gói tải`,
      `totalMB=${totalMb.toFixed(1)} products=${products.length} uniqueFiles=${uniqueFiles.size}`,
      'Kiểm tra R2 bucket và chi phí egress thực tế (R2 miễn phí egress; rà soát chủ yếu để cắt gói thừa).'));
  }

  const ttl = Number(signals.downloadTtlSeconds);
  if (Number.isFinite(ttl) && ttl > 0 && ttl < DOWNLOAD_TTL_TARGET_SECONDS) {
    tasks.push(task('download-ttl-short', 'P1',
      `Link tải R2 hết hạn sau ${ttl}s — file lớn trên mạng chậm bị đứt giữa chừng`,
      `R2_DOWNLOAD_URL_TTL_SECONDS=${ttl} target=${DOWNLOAD_TTL_TARGET_SECONDS}`,
      `Đặt R2_DOWNLOAD_URL_TTL_SECONDS=${DOWNLOAD_TTL_TARGET_SECONDS} trên Render (nguồn env) rồi chạy npm run env:sync:auto.`));
  }

  const slo = signals.slo || {};
  if (Array.isArray(slo.gaps) && slo.gaps.includes('availability')) {
    tasks.push(task('slo-partial-window', 'P2',
      'SLO availability chưa đo đủ cửa sổ 30 ngày — giữ nguyên trạng "chưa đo được", không công bố 100%',
      `gaps=${slo.gaps.join(',')}`,
      'Chạy npm run slo:ingest:cloudflare:30d và để metrics-trends tích lũy điểm; chỉ claim SLO khi coverage đủ 30 ngày.'));
  }
  if (Number.isFinite(Number(slo.availability))) {
    const availability = Number(slo.availability);
    // A breach with a corrective action on file is managed work (metrics-slo.json
    // still shows it as degraded/breach); only an unmanaged breach re-queues here.
    if (availability < 99.5 && !slo.availabilityManaged) {
      tasks.push(task('slo-below-target', 'P1',
        `Availability đo được ${availability}% dưới mục tiêu 99,5%`,
        `availability=${availability}`,
        'Đọc docs/SLO.md + postmortem gần nhất, tìm cửa sổ lỗi trong Cloudflare GraphQL rồi xử lý nguyên nhân gốc.'));
    }
  }

  if (signals.defectEscapeRate === null || signals.defectEscapeRate === undefined) {
    tasks.push(task('defect-unknown', 'P2',
      'Chưa có defect tracker thật (escapeRate=null) — việc gắn nhãn caught-defect khi fix lỗi là cách lấp dữ liệu này',
      'metrics-defect-escape.json: escapeRate=null',
      'Mỗi lần fix một lỗi thật, tạo issue caught-defect/escaped-defect theo template; không tự suy ra từ commit subject.'));
  }

  const spc = signals.spc || {};
  if (spc.sufficient && Array.isArray(spc.outOfControl) && spc.outOfControl.length) {
    tasks.push(task('spc-out-of-control', 'P1',
      `SPC báo out-of-control: ${spc.outOfControl.join(', ')}`,
      `outOfControl=${spc.outOfControl.join(',')}`,
      'Chạy npm run spc:check trên log CI, tìm nguyên nhân gốc; không hạ ngưỡng để xanh.'));
  } else if (!spc.sufficient) {
    tasks.push(task('spc-measuring', 'P2',
      'SPC chưa đủ điểm (cần >=25) — tiếp tục tích lũy metrics-trends hằng ngày, không kết luận',
      `sufficient=false outOfControl=${(spc.outOfControl || []).join(',') || 'n/a'}`,
      'Để metrics-trends.yml chạy hằng ngày; xem lại khi sampleSufficient=true.'));
  }

  for (const c of EXPANSION_CANDIDATES) {
    if (!reviewed.has(c.id)) {
      tasks.push(task(c.id, 'P2', c.title, 'Ứng viên mở rộng từ kho sản phẩm cục bộ của chủ shop', c.nextStep, true));
    }
  }

  const order = { P0: 0, P1: 1, P2: 2 };
  tasks.sort((a, b) => (order[a.priority] - order[b.priority]) || a.id.localeCompare(b.id));
  return tasks;
}

export function buildPlan(signals = {}, previousTaskIds = [], now = new Date()) {
  const tasks = evaluateGrowthPlan(signals);
  const current = new Set(tasks.map((t) => t.id));
  const dropped = (Array.isArray(previousTaskIds) ? previousTaskIds : [])
    .filter((id) => !current.has(id))
    .map((id) => ({ id, reason: 'Signal đã hết (điều kiện tạo việc không còn đúng) — việc tự rụng khỏi kế hoạch.' }));
  const count = (p) => tasks.filter((t) => t.priority === p).length;
  return {
    generatedAt: now.toISOString(),
    summary: { total: tasks.length, P0: count('P0'), P1: count('P1'), P2: count('P2'), dropped: dropped.length },
    tasks,
    dropped,
  };
}

export function renderPlanMarkdown(plan) {
  const lines = [
    `## Growth operator — kế hoạch tự điều chỉnh (${plan.generatedAt.slice(0, 10)})`,
    '',
    `Tổng: ${plan.summary.total} việc (P0=${plan.summary.P0} P1=${plan.summary.P1} P2=${plan.summary.P2}) · Đã rụng khỏi kế hoạch: ${plan.summary.dropped}`,
    '',
    '> AI phiên sau: làm việc P0 trước theo loop trong AGENTS.md. Việc có `approvalRequired` phải dừng ở chủ shop (giá, phát hành, quảng cáo, bán phần mềm bên thứ ba).',
    '',
  ];
  for (const t of plan.tasks) {
    lines.push(`- [ ] **${t.priority}** \`${t.id}\` — ${t.title}`,
      `  - Bằng chứng: ${t.evidence}`,
      `  - Bước tiếp: ${t.nextStep}${t.approvalRequired ? ' **Cần chủ shop duyệt.**' : ''}`);
  }
  if (plan.dropped.length) {
    lines.push('', '### Đã rụng (signal đã hết)');
    for (const d of plan.dropped) lines.push(`- ~~${d.id}~~ — ${d.reason}`);
  }
  return `${lines.join('\n')}\n`;
}

async function readJson(file) {
  try { return JSON.parse(await readFile(path.join(root, file), 'utf8')); } catch { return null; }
}

async function fetchJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

async function collectSignals(offline) {
  const base = String(env.appUrl || '').replace(/\/$/, '');
  const live = !offline && /^https?:\/\//.test(base) && !/localhost|127\.0\.0\.1/.test(base);
  const [health, liveProducts, repoProducts, sloRaw, defectRaw, spcRaw, previous] = await Promise.all([
    live ? fetchJson(`${base}/api/health`) : null,
    live ? fetchJson(`${base}/api/products`) : null,
    readJson('data/products.json'),
    readJson('metrics-slo.json'),
    readJson('metrics-defect-escape.json'),
    readJson('metrics-spc.json'),
    readJson('docs/growth-state.json'),
  ]);
  const products = Array.isArray(liveProducts) ? liveProducts
    : Array.isArray(liveProducts?.products) ? liveProducts.products
      : (repoProducts || []);
  const spcEntries = spcRaw?.metrics && typeof spcRaw.metrics === 'object' ? Object.entries(spcRaw.metrics) : [];
  const headCommittedMs = Date.parse(git(['log', '-1', '--format=%cI', 'HEAD']));
  return {
    headSha: process.env.GITHUB_SHA || '',
    healthCommit: health?.commit || '',
    headAgeMinutes: Number.isFinite(headCommittedMs)
      ? Math.max(0, (Date.now() - headCommittedMs) / 60000)
      : null,
    products,
    downloadTtlSeconds: env.r2.downloadTtl,
    slo: {
      availability: sloRaw?.measurements?.availability?.value ?? null,
      gaps: Array.isArray(sloRaw?.gaps) ? sloRaw.gaps : [],
      // summarizeSLOs forces overall 'breach' when any breach is unresolved, so
      // status breach + overall degraded means availability has a corrective.
      availabilityManaged: sloRaw?.measurements?.availability?.status === 'breach'
        && sloRaw?.overall === 'degraded',
    },
    defectEscapeRate: defectRaw?.escapeRate ?? null,
    spc: {
      sufficient: Boolean(spcRaw?.sampleSufficient),
      outOfControl: spcEntries.filter(([, m]) => m && m.inControl === false).map(([id]) => id),
    },
    expansionReviewed: String(process.env.GROWTH_REVIEWED || '').split(/[\s,]+/).filter(Boolean),
    previousTaskIds: Array.isArray(previous?.tasks) ? previous.tasks.map((t) => t.id) : [],
    live: Boolean(live && health),
  };
}

async function main() {
  const offline = process.argv.includes('--offline');
  const signals = await collectSignals(offline);
  const plan = buildPlan(signals, signals.previousTaskIds);
  const statePath = path.join(root, 'docs/growth-state.json');
  const planPath = path.join(root, 'growth-plan.md');
  await writeFile(statePath, `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
  await writeFile(planPath, renderPlanMarkdown(plan), 'utf8');
  console.log(`growth-plan: ${plan.summary.total} tasks (P0=${plan.summary.P0} P1=${plan.summary.P1} P2=${plan.summary.P2}) dropped=${plan.summary.dropped} live=${signals.live}`);
  for (const t of plan.tasks) console.log(`  ${t.priority} ${t.id} — ${t.title}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  main().catch((error) => { console.error(error); process.exit(1); });
}
