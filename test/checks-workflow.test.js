import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// The shop's test environment, applied before anything imports src/ — config.js
// reads the environment once at load, so this has to come first and has to be
// complete. See helpers/env.mjs for what a missing entry used to cost.
import './helpers/env.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflow = () => readFile(path.join(root, '.github', 'workflows', 'checks.yml'), 'utf8');

// The deployed-site job is the only thing in the repository that ever looks at
// the running site. Everything else — 362 tests, 29 audit checks, the build —
// verifies source, and source being correct says nothing about whether the
// process that source was deployed into is answering.
//
// That makes its failure modes worth more attention than a typical CI job's, and
// the one that matters is the quiet one.
//
// seo:check exits 0 with a "skipped" line when it has no URL. That is right for
// a developer running it locally with no .env, and it was the reason the earlier
// version of this file could go green while inspecting nothing at all: the
// secret was absent, the script declined to guess, it exited 0, and the run said
// nothing about the fact that the live site had never been contacted.
//
// So the workflow now fails on the absent secret explicitly. The check and the
// checker's own fallbacks are two different things, and only the first one is
// allowed to decide.

test('job kiểm tra site thật sẽ FAIL khi thiếu secret APP_URL', async () => {
  const yaml = await workflow();

  // NOTE: `secrets` không dùng được trong `if:` (GitHub báo
  // "Unrecognized named-value: 'secrets'" và fail cả workflow với 0 job).
  // Nên secret được truyền qua `env` rồi kiểm tra rỗng trong `run`.
  // Test này khóa cơ chế đó lại, không khóa cú pháp cũ đã từng làm đỏ main.
  assert.match(yaml, /CHECK_URL:\s*\$\{\{\s*secrets\.APP_URL\s*\}\}/,
    'phải truyền secrets.APP_URL qua env cho bước kiểm tra');
  assert.match(yaml, /if\s*\[\s*-z\s*"\$CHECK_URL"\s*\]/,
    'phải có bước kiểm tra secret rỗng trong run');
  assert.match(yaml, /exit 1/,
    'bước đó phải exit 1 — không có secret thì bỏ chạy KHÔNG được báo xanh');

  // And it has to say which secret and where, or the run is a dead end.
  assert.match(yaml, /::error::[^\n]*APP_URL/,
    'phải nêu tên secret trong log');
  assert.match(yaml, /Secrets and variables/,
    'phải chỉ người đọc log tới đúng chỗ cài secret');
});

test('bước kiểm tra site vẫn chạy seo:check với secret, không tự gõ địa chỉ', async () => {
  const yaml = await workflow();

  assert.match(yaml, /npm run seo:check -- "\$\{\{\s*secrets\.APP_URL\s*\}\}"/,
    'phải truyền secret cho seo:check');

  // The same reason keep-awake.yml lost its Render fallback: a hardcoded address
  // outlives the thing it defaults for. After a domain change it keeps probing a
  // host that answers perfectly and is nobody's shop, and every run is green.
  //
  // The one exemption is a reserved name. The job sets APP_URL and SUPPORT_EMAIL
  // to https://ci-fixture.example so that a checkout without a real domain still
  // runs the audit instead of failing on a value the audit is right to complain
  // about. `.example` is reserved by RFC 2606 precisely so it can never resolve,
  // which makes it a fixture rather than an address — and the distinction is the
  // whole test. `ci-fixture.com` in the same position would be a real domain
  // pointed at by nothing, checked instead of the shop.
  const noHardcodedHost = yaml
    .replace(/\$\{\{\s*secrets\.APP_URL\s*\}\}/g, '')
    .replace(/^\s*#.*$/gm, '');
  // Reserved names, plus the machine's own loopback.
  //
  // The loopback is not a domain: it points at the machine running the job, so
  // it cannot outlive the thing it defaults for — which is the whole point of
  // this rule. The Lighthouse job starts the packaged artifact on 127.0.0.1
  // and measures it there, because a runner on another continent measures the
  // network rather than the page.
  //
  // The direct origins (Fly, Render) are exempt for the same reason the
  // loopback is: they are not a default for APP_URL but permanent addresses
  // of this shop (the Fly app is named in deploy-fly as `-a sonvudev-store`;
  // the Render service answers on its own service hostname), and neither
  // changes when the apex domain does. deployed-site polls them beside the
  // apex since run 47654560816, when the balancer's Render preference held
  // the apex on the parent commit for 17 minutes while Fly already served
  // the new one; the Render direct URL appears only in failure diagnostics.
  const RESERVED = /\.(example|test|invalid|localhost)\b|^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]|sonvudev-store\.fly\.dev|sonvudev-store\.onrender\.com)([:/]|$)/;
  for (const found of noHardcodedHost.match(/https?:\/\/[^\s'"`]+/gi) || []) {
    // A template placeholder is not an address. The guard step's own error
    // message contains `https://<domain-cua-ban>` to show where the value comes
    // from, and that is the one place a URL-shaped string is supposed to appear.
    if (/[<>]/.test(found)) continue;
    assert.ok(RESERVED.test(found),
      `checks.yml gõ địa chỉ thật: ${found} — địa chỉ gõ cứng tồn tại lâu hơn thứ nó dự phòng cho. `
      + 'Chỉ được dùng tên dành riêng (.example/.test/.invalid) vì RFC 2606 bảo đảm nó không bao giờ phân giải.');
  }
  // And the exemption has to still be there — removing the fixture would make the
  // audit fail on every checkout, which is the other way this goes wrong.
  assert.match(yaml, /APP_URL:\s*https:\/\/ci-fixture\.example/,
    'fixture APP_URL cho CI phải còn, nếu không audit sẽ fail trên mọi checkout');
});

test('job chỉ chạy trên nhánh đang phục vụ, và có giới hạn thời gian', async () => {
  const yaml = await workflow();

  assert.match(yaml, /if:\s*github\.ref == 'refs\/heads\/(main|master)'/,
    'chỉ kiểm tra trên nhánh đang live — mọi nhánh khác sẽ báo về một URL không ai truy cập');
  assert.match(yaml, /timeout-minutes:\s*\d+/,
    'mọi job phải có timeout — một job không có trần là một job có thể treo');

  // The matrix exists because the project once claimed >=20 while testing one
  // version and deploying another. What it guards is not a specific trio but a
  // list, spelled out, of every version production can run: production's 22 and
  // the current release 24. Node 20 was dropped from CI intentionally to stop
  // the deprecation warnings — but if versions silently shrink back to one,
  // this diffing back to a single tested version is exactly what happened
  // before, so the guard keeps demanding the full list.
  assert.match(yaml, /node-version:\s*'22'/,
    'Node 22 (production) phải còn được kiểm chứng — gates, coverage và e2e/axe chạy trên 22');
  assert.match(yaml, /node-version:\s*\['24'\][\s\S]*shard:\s*\[0,\s*1,\s*2,\s*3,\s*4,\s*5,\s*6,\s*7\]/,
    'Node 24 phải còn được kiểm chứng qua ma trận shard của test thường; teo về một version là mất kiểm chứng');
  // Coverage is sharded too (single leg was 3m11s, the only CPU job over
  // 3 minutes): eight V8 legs + a merge job holding the same 70/60/70 floors
  // on the merged total. Losing the merge or the floors would silently turn
  // the thresholds gate into unmeasured runs. Eight legs since 2026-12-07:
  // at four, the size-based LPT put every slow server-booting suite in one
  // shard (2m12s vs 14-26s), and the wall clock was that shard.
  assert.match(yaml, /NODE_V8_COVERAGE/, 'mỗi leg coverage phải xuất V8 coverage để merge');
  assert.match(yaml, /coverage-merge:/, 'phải có job merge coverage với ngưỡng trên tổng đã gộp');
  assert.match(yaml, /--check-coverage --lines 70 --branches 60 --functions 70/,
    'ngưỡng coverage 70/60/70 phải giữ nguyên sau khi shard');
});

test('không job nào có thể bỏ qua lỗi để báo xanh', async () => {
  const yaml = await workflow();

  // `continue-on-error` and a `|| true` are the two ways a pipeline reports
  // success for work that failed. Either one appearing here means a gate in this
  // repository has been turned into a comment.
  assert.doesNotMatch(yaml, /continue-on-error:\s*true/,
    'không được continue-on-error: true — gate hỏng rồi báo xanh chính là loại lỗi này');
  assert.doesNotMatch(yaml, /\|\|\s*true/,
    'không được dùng `|| true` trong run step — nó nuốt exit code của chính lệnh đó');
});

test('GCP deploy ngay khi push, có cron fallback và không lộ key trong repo', async () => {
  const yaml = await workflow();
  assert.match(yaml, /deploy-gcp:/, 'phải có job deploy GCP song song với Fly/Worker');
  assert.match(yaml, /secrets\.GCP_SSH_KEY/, 'private key chỉ được đọc từ Secret');
  assert.match(yaml, /secrets\.GCP_VM_IP/, 'IP VM chỉ được đọc từ Secret');
  assert.match(yaml, /secrets\.GCP_VM_USER/, 'user VM chỉ được đọc từ Secret');
  assert.match(yaml, /sudo \/opt\/sonvudev\/deploy-latest\.sh/, 'job phải gọi script deploy có sẵn trên VM');
  // Single-flight + container verification (run 47654560816): cron and CI
  // raced the builder cache ("unknown parent image ID"), and the retry went
  // green in 6s on the already-current skip while the container served the
  // old commit. Removing either guard reopens both failure shapes.
  assert.match(yaml, /flock -n \/tmp\/sonvudev-locks\/deploy\.lock/,
    'deploy GCP phải khóa đơn luồng với cron/prune trên VM');
  assert.match(yaml, /df --output=avail/,
    'prune chỉ chạy khi đĩa sắp đầy — prune mỗi deploy xoá builder cache nên layer cache không bao giờ trúng');
  assert.match(yaml, /GIT_COMMIT=/,
    'phải verify container GIT_COMMIT sau deploy — skip rebuild im lặng là xanh giả');
  assert.match(yaml, /chmod 777 \/tmp\/sonvudev-locks/,
    'thư mục khóa phải 777 không-sticky — fs.protected_regular chặn root mở file của user khác trong /tmp sticky kể cả khi file đã 666 (run 47662696083)');
  // Lock wait budget (run #516 / 47739221229): a deploy holding the VM lock
  // takes ~6.5 minutes, so the old 6x30s budget expired mid-deploy and the
  // job failed with nothing wrong except patience. 16x30s fits the 20-minute
  // job timeout with a full deploy after the wait.
  assert.match(yaml, /for attempt in \$\(seq 1 16\)/,
    'chờ khóa VM phải đủ 16 lượt × 30s — 6 lượt cũ hết lượt giữa một lần deploy bình thường');
  assert.match(yaml, /group:\s*deploy-gcp\s*\n/,
    'concurrency của deploy-gcp không gắn ref — một VM chỉ có một deploy tại một thời điểm');
  // deployed-site must wait for every deploy, and since 2026-12-01 also for
  // sync-catalog: the SEO gate has to audit a site whose catalogue/price was
  // already pushed to Supabase and whose edge cache was purged. Accepting the
  // extra job keeps the original GCP guarantee intact instead of weakening it.
  assert.match(yaml, /needs:\s*\[gates, coverage-merge, test-plain, e2e-axe, deploy-fly, deploy-worker, deploy-gcp, sync-catalog\]/,
    'deployed-site phải đợi cả GCP (và sync-catalog), nếu không seo:check có thể audit sha cũ');
  assert.doesNotMatch(yaml, /34\.59\.167\.197/, 'IP thật không được gõ vào workflow');
});

test('sync-catalog lấy admin token từ Render, không dùng GitHub secret đã cũ', async () => {
  const yaml = await workflow();
  assert.match(yaml, /gha-read-render-secret\.mjs --required/,
    'phải đọc ADMIN_API_TOKEN hiện tại từ Render (rotate-admin-token.yml xoay hằng tháng)');
  assert.match(yaml, /KEY:\s*ADMIN_API_TOKEN/);
  assert.match(yaml, /OUTPUT_NAME:\s*ADMIN_API_TOKEN/);
  assert.doesNotMatch(yaml, /ADMIN_API_TOKEN:\s*\$\{\{\s*secrets\.ADMIN_API_TOKEN\s*\}\}/,
    'GitHub secret ADMIN_API_TOKEN đã gây 401 lần đầu - Render là nguồn sự thật');
  assert.match(yaml, /npm run ops:catalog:apply/);
  assert.match(yaml, /npm run catalog:parity/);
  assert.match(yaml, /npm run cache:purge/);
});

test('không workflow nào dùng GitHub secret ADMIN_API_TOKEN đã cũ sau khi xoay', async () => {
  const dir = path.join(root, '.github', 'workflows');
  const files = (await readdir(dir)).filter((name) => name.endsWith('.yml'));
  for (const name of files) {
    const source = await readFile(path.join(dir, name), 'utf8');
    assert.doesNotMatch(source, /ADMIN_API_TOKEN:\s*\$\{\{\s*secrets\.ADMIN_API_TOKEN\s*\}\}/,
      `${name}: GitHub secret ADMIN_API_TOKEN cũ sau khi rotate-admin-token.yml xoay trên Render`);
  }
});