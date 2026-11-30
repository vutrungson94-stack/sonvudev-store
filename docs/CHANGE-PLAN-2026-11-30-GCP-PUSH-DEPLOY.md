# Change plan — deploy GCP on every main push, keep cron as fallback

rev: 1
task: "Add a push-triggered GCP deploy job while keeping the VM's 30-minute cron fallback."

scope:
  - file: .github/workflows/checks.yml
    region: "new deploy-gcp job after deploy-worker; deployed-site needs includes it"
  - file: test/checks-workflow.test.js
    region: "assert the GCP deploy job uses SSH secrets and the VM deploy script"
  - file: docs/CHANGE-PLAN-2026-11-30-GCP-PUSH-DEPLOY.md
    region: "this plan"

why: |
  Fly deploys in `checks.yml` and Render auto-deploys on push, but GCP only had
  a 30-minute cron on the VM. The owner asked for both layers: immediate on push
  plus the cron as a fallback when CI or the SSH key fails. No secret value is
  committed; the private key and VM address live in GitHub Secrets.

invariants_checked:
  deploy: "same commit as Fly/Render; deploy-latest.sh only rebuilds when origin/main differs"
  secrets: "no key, IP, or username in the repository; plain ssh command, no third-party action"
  fallback: "cron on VM is untouched, so a failed CI run still self-heals within 30 minutes"
  scope: "three files; no gate weakened; no new dependency; no payment change"

tests:
  existing: "baseline npm test PASS 744/0/0, 111 files"
  added: "test/checks-workflow.test.js — job name, SSH secrets, deploy script, deployed-site dependency"
  changed: "none"

repo_live_parity: "n/a (no catalog change)"

risk:
  wrong_behavior: "push deploy fails and GCP stays stale until cron; or a leaked key reaches the repo"
  detection: "workflow gate + new test; live GCP /api/health commit after a push; secret scan in _Build stays clean"

verified:
  - cmd: npm test
    result: "baseline PASS 744/0/0, 111 files; after change PASS with 111 files; targeted checks-workflow 5/5"
  - cmd: npm run lint
    result: "PASS 249 JavaScript files checked"
  - cmd: npm run audit
    result: "PASS 35 groups, 0 issues"
  - cmd: npm run case
    result: "PASS 447 references in 263 files"
  - cmd: npm run workflow
    result: "PASS 9 workflows"
  - cmd: npm run build
    result: "PASS 83 required files, 249 JS checked, 221 deploy files; provenance commit caed6c4f"
  - cmd: _Build/gbuild.ps1 -Project . -NonInteractive
    result: "PASS completed; secret scan clean; SAST findings=0; policy passed; generated release artifacts removed before sync"
  - cmd: _Tests/gtest.ps1 -Project . -NonInteractive
    result: "PASS 745/0/0, 111 files, exit 0; _Tests tree not modified"
