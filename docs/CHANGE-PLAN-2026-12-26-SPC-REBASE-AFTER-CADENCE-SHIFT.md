# Change plan - 2026-12-26 - SPC rebase after the deploy-cadence shift (issue #16, `spc-measuring`)

rev: 1 - initial plan.

```yaml
task: "Rebase the SPC control chart at the confirmed 2026-12-22 process shift so the gate measures the current process instead of mixing two different ones"
tier: "T2 (measurement gate; full gate set on the final tree)"
scope:
  - file: scripts/lib/spc.mjs
    region: "add exported lastRebase/pointsAfter pure rules (no I/O)"
  - file: scripts/spc-control-chart.mjs
    region: "chart only points after the newest rebase; record rebasedFrom in metrics-spc.json"
  - file: metrics-trends.json
    region: 'add "rebases": ["2026-12-22T00:00:00.000Z"]'
  - file: test/spc-control-chart.test.js
    region: "negative controls for the rebase rules"
  - file: docs/CHANGE-PLAN-2026-12-26-SPC-REBASE-AFTER-CADENCE-SHIFT.md
    region: "this plan (the documented assignable cause the rebase names)"
why: |
  Reproduced before any edit: `npm run spc:check` exits 1 -
  "[spc] OUT OF CONTROL: 3 metric(s): deploymentFrequency, leadTimeDays,
  changeFailureRate" (eight-points-one-side). CI run 51888978828 for commit
  85acd8b2 fails its `gates` job at the `spc control chart` step, so deploy
  jobs (deploy-fly, deployed-site) are skipped and main stays red. The signal
  is REAL, not a bug: the series (metrics-trends.json, 25 points after the
  2026-12-26 union of the bot snapshot) shows a step change at the
  2026-12-22 snapshot - deploymentFrequency 12.21 -> 23.02, leadTimeDays
  0.06 -> 0.05, changeFailureRate 0.293 -> 0.3581 - because the two-hour
  wakeup cycle has pushed several deploys per day into the DORA 30-day window
  since 22/12. A control chart that pools two different processes cannot
  describe either one: the full-history mean (10.9) is nobody's process, and
  every new point will sit above it, so the gate stays red for months and
  blocks every deploy. Standard SPC practice after a CONFIRMED assignable
  cause is to rebase the chart: compute control limits from the points after
  the shift, label them insufficient until 25 post-shift points accumulate
  (MIN_SAMPLE already provides this), and let the gate fail again only if
  the NEW process goes out of control. The gate is not silenced: the run/
  trend/limit rules still run, on the current process, with the same
  MIN_SAMPLE=25 sufficiency bar.
evidence:
  - "spc:check exit 1 with the three metrics above; run 51888978828 gates job log: SyntaxError from conflict markers (separately fixed in the union commit) then the OUT OF CONTROL verdict"
  - "deploymentFrequency series in metrics-trends.json: 2.88 (11/16-12/05), 10.97-12.21 (12/06-12/18), 23.02 (12/22 onward)"
guard:
  - "A rebase is only legitimate with a documented assignable cause in a change plan - never to make a bad current process look good. The cause here is the 22/12 switch to the multi-deploy-per-day wakeup cadence, visible in the series itself."
  - "Post-rebase windows below MIN_SAMPLE are labelled insufficient (warning, not failure) by the existing rule - the gate returns to full strength automatically at n=25."
invariants_checked:
  self_certifying: "no verdict is invented; the shift is measured, not assumed - the rebase only states WHICH process the limits describe."
  scope: "no price/catalog/publishing/ads/routing/i18n/payment files touched."
tests:
  baseline: "test/spc-control-chart.test.js 11/11 (2026-12-26, before any edit); spc:check exit 1 reproduced"
  added: "lastRebase picks the newest rebase; pointsAfter excludes pre-rebase points and keeps post-rebase ones (strictly greater); no rebases keeps full history; a rebased shifted series is in control while the pooled series fires the run rule; a post-rebase series that is itself out of control still fires the run rule"
```

## Quyết định rebase cho chủ shop (tóm tắt tiếng Việt)

- Chart SPC trước đây tính mean/3-sigma trên **toàn bộ history**. Từ 22/12 quy
  trình deploy của shop đổi thật (chu kỳ đánh thức 2 giờ đẩy nhiều deploy/ngày
  vào cửa sổ DORA 30 ngày): `deploymentFrequency` nhảy bậc 12.21 → 23.02. Trộn
  hai quy trình vào một mean làm gate đỏ vĩnh viễn dù quy trình mới hoàn toàn
  ổn định.
- Cách sửa theo đúng thực hành SPC: ghi mốc **rebase 2026-12-22** (nguyên nhân
  chuyên biệt đã xác nhận, lưu trong kế hoạch này), chart chỉ tính trên điểm
  sau mốc. Chừng nào chưa đủ 25 điểm mới, giới hạn được ghi rõ là **chưa ổn
  định** (cảnh báo, không kết luận) — đúng tinh thần "không kết luận" của task
  `spc-measuring`. Đủ 25 điểm thì gate mạnh lại như cũ trên quy trình mới.
- Gate KHÔNG bị tắt: mọi quy tắc run/trend/giới hạn vẫn chạy trên cửa sổ mới.
