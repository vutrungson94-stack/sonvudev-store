import './helpers/env.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEPLOY_PARITY_GRACE_MINUTES, EXPANSION_CANDIDATES, evaluateGrowthPlan, buildPlan, renderPlanMarkdown } from '../scripts/growth-operator.mjs';

// A signal set with nothing wrong: paid + free products, small files, long
// download TTL, SLO measured, defect tracker has data, SPC sufficient and in
// control, every expansion candidate already reviewed by the owner.
const clean = () => ({
  headSha: 'abc1234',
  healthCommit: 'abc1234',
  products: [
    { slug: 'paid-tool', price: 99000, fileSize: 2048 },
    { slug: 'free-tool', price: 0, fileSize: 1024 },
  ],
  downloadTtlSeconds: 3600,
  slo: { availability: 99.9, gaps: [] },
  defectEscapeRate: 0.02,
  spc: { sufficient: true, outOfControl: [] },
  expansionReviewed: [
    'expansion:baos', 'expansion:file-copy-accelerator', 'expansion:usb-format-utility',
    'expansion:toolchain-tests', 'expansion:toolchain-build', 'expansion:toolchain-sync',
  ],
});

const ids = (tasks) => tasks.map((t) => t.id);

test('growth: tín hiệu sạch thì kế hoạch trống (không việc P0/P1 giả)', () => {
  assert.deepEqual(evaluateGrowthPlan(clean()), []);
});

test('growth: live lệch HEAD thì thêm việc deploy-parity P0, khớp HEAD thì việc rụng', () => {
  const drifted = { ...clean(), healthCommit: 'def5678' };
  const tasks = evaluateGrowthPlan(drifted);
  assert.ok(ids(tasks).includes('deploy-parity'));
  assert.equal(tasks.find((t) => t.id === 'deploy-parity').priority, 'P0');

  const plan = buildPlan(clean(), ['deploy-parity']);
  assert.deepEqual(plan.dropped.map((d) => d.id), ['deploy-parity']);
  assert.equal(plan.summary.dropped, 1);
});

// Sự cố 2026-12-30: growth-operator chạy ~6 phút sau khi push d7bf69b,
// lúc deploy-* vẫn đang chạy (deployed-site xác nhận serve HEAD lúc
// 01:53:47Z, ~14 phút sau push) nên bắn P0 deploy-parity giả. HEAD còn
// trong cửa sổ rollout bình thường thì chưa được kết luận là deploy kẹt;
// quá cửa sổ, hoặc không đo được tuổi HEAD, vẫn phải bắn P0 như cũ.
test('growth: HEAD còn trong cửa sổ rollout thì chưa bắn deploy-parity; quá cửa sổ hoặc tuổi HEAD không đo được thì vẫn bắn P0', () => {
  const young = { ...clean(), healthCommit: 'def5678', headAgeMinutes: 6 };
  assert.ok(!ids(evaluateGrowthPlan(young)).includes('deploy-parity'),
    'HEAD mới 6 phút + live còn bản trước là trạng thái rollout bình thường, không phải deploy kẹt');

  const atGrace = { ...clean(), healthCommit: 'def5678', headAgeMinutes: DEPLOY_PARITY_GRACE_MINUTES };
  const fired = evaluateGrowthPlan(atGrace).find((t) => t.id === 'deploy-parity');
  assert.ok(fired && fired.priority === 'P0', 'HEAD đã quá cửa sổ rollout mà live vẫn lệch thì vẫn là P0');

  const unknown = { ...clean(), healthCommit: 'def5678', headAgeMinutes: null };
  assert.ok(ids(evaluateGrowthPlan(unknown)).includes('deploy-parity'),
    'không đo được tuổi HEAD thì giữ nguyên hành vi cũ: bắn P0, không âm thầm báo khỏe');
});

test('growth: file quá lớn sinh việc tách bản theo nền tảng; catalog không có hàng trả phí là P0', () => {
  const signals = {
    ...clean(),
    products: [
      { slug: 'big-all-platforms', price: 0, fileSize: 135 * 1048576 },
      { slug: 'also-free', price: 0, fileSize: 10 },
    ],
  };
  const tasks = evaluateGrowthPlan(signals);
  assert.ok(ids(tasks).includes('oversize-file:big-all-platforms'));
  const noPaid = tasks.find((t) => t.id === 'no-paid-product');
  assert.ok(noPaid && noPaid.priority === 'P0' && noPaid.approvalRequired);
});

test('growth: link tải ngắn hạn và SLO chưa đủ cửa sổ đều sinh việc (không biếm thành "đã đo")', () => {
  const signals = {
    ...clean(),
    downloadTtlSeconds: 600,
    slo: { availability: null, gaps: ['availability', 'latencyP95'] },
    defectEscapeRate: null,
    spc: { sufficient: false, outOfControl: ['tests'] },
  };
  const got = ids(evaluateGrowthPlan(signals));
  assert.ok(got.includes('download-ttl-short'));
  assert.ok(got.includes('slo-partial-window'));
  assert.ok(got.includes('defect-unknown'));
  assert.ok(got.includes('spc-measuring'));
  assert.ok(!got.includes('spc-out-of-control'), 'thiếu mẫu thì không được kết luận out-of-control');
});

test('growth: availability dưới mục tiêu đã có corrective (managed) thì không sinh lại P1; chưa quản lý thì vẫn P1', () => {
  const managed = { ...clean(), slo: { availability: 96.5292, gaps: [], availabilityManaged: true } };
  assert.ok(!ids(evaluateGrowthPlan(managed)).includes('slo-below-target'),
    'breach đã có corrective thì metrics-slo.json (degraded) là nơi quản lý, không xếp việc lại');

  const unmanaged = { ...clean(), slo: { availability: 96.5292, gaps: [] } };
  const taskSlo = evaluateGrowthPlan(unmanaged).find((t) => t.id === 'slo-below-target');
  assert.ok(taskSlo && taskSlo.priority === 'P1', 'breach chưa quản lý vẫn là P1');
});

test('growth: SPC đủ mẫu và out-of-control thì leo P1; ứng viên mở rộng chưa duyệt quyền thì ở lại kế hoạch', () => {
  const signals = {
    ...clean(),
    spc: { sufficient: true, outOfControl: ['tests', 'sizeCopies'] },
    expansionReviewed: [],
  };
  const tasks = evaluateGrowthPlan(signals);
  const spc = tasks.find((t) => t.id === 'spc-out-of-control');
  assert.ok(spc && spc.priority === 'P1');
  assert.ok(ids(tasks).includes('expansion:file-copy-accelerator'));
  assert.ok(tasks.find((t) => t.id === 'expansion:file-copy-accelerator').approvalRequired);
});

test('growth: file quá lớn đã được chủ shop chấp nhận qua GROWTH_REVIEWED thì việc oversize rụng, chưa chấp nhận thì vẫn bắn', () => {
  const base = {
    ...clean(),
    products: [
      { slug: 'big-all-platforms', price: 99000, fileSize: 135 * 1048576 },
      { slug: 'free-tool', price: 0, fileSize: 1024 },
    ],
  };
  assert.ok(ids(evaluateGrowthPlan(base)).includes('oversize-file:big-all-platforms'));
  const accepted = { ...base, expansionReviewed: [...base.expansionReviewed, 'oversize-file:big-all-platforms'] };
  assert.ok(!ids(evaluateGrowthPlan(accepted)).includes('oversize-file:big-all-platforms'));
});

// Issue #16 catalog-size-review: 17 GTest license SKUs share ONE installer
// file. Summing fileSize per SKU reported 1028.2 MB for 261.4 MB of unique
// files. Shared files count once; distinct files over the ceiling still fire.
test('growth: catalog size tính theo file duy nhất — SKU dùng chung fileKey chỉ đếm một lần, file riêng thật vẫn bắn', () => {
  const MB = 1048576;
  const shared = {
    ...clean(),
    products: [
      { slug: 'lic-1m', price: 49000, fileSize: 200 * MB, fileKey: 'products/tool/1.0.0/tool.zip' },
      { slug: 'lic-3m', price: 129000, fileSize: 200 * MB, fileKey: 'products/tool/1.0.0/tool.zip' },
      { slug: 'lic-12m', price: 399000, fileSize: 200 * MB, fileKey: 'products/tool/1.0.0/tool.zip' },
      { slug: 'free-tool', price: 0, fileSize: 1024, fileKey: 'products/free/1.0.0/free.zip' },
    ],
  };
  assert.ok(!ids(evaluateGrowthPlan(shared)).includes('catalog-size-review'),
    '3 SKU trên cùng 1 file 200 MB là 200 MB lưu trữ thật, không phải 600 MB');

  const distinct = {
    ...clean(),
    products: [
      { slug: 'tool-a', price: 99000, fileSize: 200 * MB, fileKey: 'products/a/1.0.0/a.zip' },
      { slug: 'tool-b', price: 99000, fileSize: 200 * MB, fileKey: 'products/b/1.0.0/b.zip' },
      { slug: 'tool-c', price: 99000, fileSize: 200 * MB, fileKey: 'products/c/1.0.0/c.zip' },
      { slug: 'free-tool', price: 0, fileSize: 1024, fileKey: 'products/free/1.0.0/free.zip' },
    ],
  };
  const fired = evaluateGrowthPlan(distinct).find((t) => t.id === 'catalog-size-review');
  assert.ok(fired && fired.priority === 'P2', '3 file riêng 200 MB vẫn vượt ngưỡng 500 MB');
  assert.match(fired.evidence, /totalMB=600\.0/);
  assert.match(fired.evidence, /uniqueFiles=4/);
});

test('growth: API live không có fileKey (publicProduct loại bỏ) — khử trùng theo fileName+fileSize+version, khác tên vẫn đếm riêng', () => {
  const MB = 1048576;
  const liveShared = {
    ...clean(),
    products: [
      { slug: 'lic-1m', price: 49000, fileSize: 200 * MB, fileName: 'Tool-1.0.0-win-x64.zip', version: '1.0.0' },
      { slug: 'lic-12m', price: 399000, fileSize: 200 * MB, fileName: 'Tool-1.0.0-win-x64.zip', version: '1.0.0' },
      { slug: 'free-tool', price: 0, fileSize: 1024, fileName: 'Free.zip', version: '1.0.0' },
    ],
  };
  assert.ok(!ids(evaluateGrowthPlan(liveShared)).includes('catalog-size-review'),
    'live: cùng fileName+size+version là cùng một file tải');

  const sameSizeDifferentName = {
    ...clean(),
    products: [
      { slug: 'ed-a', price: 99000, fileSize: 200 * MB, fileName: 'Tool-personal.zip', version: '1.0.0' },
      { slug: 'ed-b', price: 99000, fileSize: 200 * MB, fileName: 'Tool-business.zip', version: '1.0.0' },
      { slug: 'ed-c', price: 99000, fileSize: 200 * MB, fileName: 'Tool-earlybird.zip', version: '1.0.0' },
      { slug: 'free-tool', price: 0, fileSize: 1024, fileName: 'Free.zip', version: '1.0.0' },
    ],
  };
  assert.ok(ids(evaluateGrowthPlan(sameSizeDifferentName)).includes('catalog-size-review'),
    'cùng dung lượng nhưng khác fileName là file thật khác nhau, vẫn đếm riêng');
});

test('growth: markdown chứa P0 trước, việc đã rụng và dấu cần chủ shop duyệt tiền', () => {
  const plan = buildPlan({ ...clean(), products: [{ slug: 'x', price: 0, fileSize: 1 }] }, ['deploy-parity']);
  const md = renderPlanMarkdown(plan);
  assert.match(md, /P0/);
  assert.match(md, /no-paid-product/);
  assert.match(md, /Cần chủ shop duyệt/);
  assert.match(md, /Đã rụng/);
  assert.match(md, /deploy-parity/);
});

// Negative control for the owner decision 2026-12-22: only UI editions are
// sold. If a future candidate reintroduces standalone CLI sales, this fails.
test('growth: ke hoach khong con de xuat ban rieng ban CLI (quyet dinh UI-only 22/12/2026)', () => {
  for (const c of EXPANSION_CANDIDATES) {
    assert.doesNotMatch(c.title, /ban rieng ban CLI/i);
    assert.doesNotMatch(c.nextStep, /ban rieng ban CLI/i);
  }
  const md = renderPlanMarkdown(buildPlan({ ...clean(), expansionReviewed: [] }, []));
  assert.doesNotMatch(md, /ban rieng ban CLI/i);
  assert.match(md, /KHÔNG bán bản CLI/);
  assert.ok(!ids(evaluateGrowthPlan(clean())).includes('expansion:toolchain-tests'));
});

test('growth: workflow growth-operator da ghi nhan quyet dinh UI-only cho GTest', () => {
  const yml = readFileSync(new URL('../.github/workflows/growth-operator.yml', import.meta.url), 'utf8');
  assert.match(yml, /expansion:toolchain-tests/);
  assert.match(yml, /sell ONLY the UI editions/);
  assert.match(yml, /never the CLI _Tests\/_Build\/_Sync/);
});
