# Change plan — record the live GCP third origin

rev: 1
task: "Update the handover docs to reflect that the GCP e2-micro VM is live as the third origin."

scope:
  - file: docs/THIRD-ORIGIN-GCP.md
    region: "replace the in-progress status with the live configuration, DNS hostname requirement and verification"
  - file: docs/MAINTENANCE-MODE.md
    region: "Third origin section: from in-progress to live, three-origin ORIGINS"
  - file: BAN-GIAO-19-11-2026.md (workspace root, not a git repo)
    region: "28/11 handover section"
  - file: docs/CHANGE-PLAN-2026-11-30-GCP-ORIGIN-LIVE.md
    region: "this plan"

why: |
  The GCP VM is now running and serving through the Worker. The old documents say
  "no VM is serving yet" and "ORIGINS contains Fly + Render only". Leaving that
  stale would make the next operator distrust the live failover setup. The
  hostname detail matters: fetching a raw IP from the Worker returned Cloudflare
  error 1003, so `gcp.sonvudev.com` (DNS-only) is required, not the IP.
  No runtime, secret, payment, checkout or code behavior changes in this commit.

invariants_checked:
  maintenance: "503/429 page and no-store behavior unchanged; no flag enabled"
  origin: "ORIGINS now Fly + Render + GCP hostname; stale cache and circuit logic unchanged"
  cost: "still zero: 1 e2-micro, 10GB pd-standard, Cloudflare-only firewall, alerts-only $1 budget"
  scope: "documentation only"

tests:
  existing: "npm run audit + npm run workflow (docs-only; full gates unchanged at 744/0/0)"
  added: "none"
  changed: "none"

repo_live_parity: "n/a (no catalog change)"

risk:
  wrong_behavior: "an operator follows the stale doc and adds the raw IP again, re-opening error 1003"
  detection: "this plan and docs/THIRD-ORIGIN-GCP.md state the hostname requirement explicitly"

verified:
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run lint
    result: "PASS 249 JavaScript files checked"
  - cmd: npm run case
    result: "PASS 447 references in 263 files"
  - cmd: live smoke
    result: "GET / -> 200 fly; /api/health -> 200 render; /de/ -> 200 gcp.sonvudev.com; all with cache-busting query"
