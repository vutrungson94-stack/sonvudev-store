# Change plan — 2026-12-03 — L5 roadmap 2.4: CodeQL + Dependabot + secret scanning

rev: 1 — initial plan. Baseline: all gates green; repo roadmap 2.4
("Secret scanning + CodeQL + Dependabot", `docs/CMMI-L5-ROADMAP.md`) NOT met —
no `.github/workflows/codeql.yml`, no `.github/dependabot.yml`, no
secret-scanning workflow. (`audit` checks no-secrets in `render.yaml`; `test`
checks `render.yaml` ships no secret; provenance + `npm ci` lockfile exist;
that is not the same as CI secret scanning.)

```yaml
task: "Add CodeQL static analysis, Dependabot dependency updates, and CI secret scanning to close L5 roadmap 2.4"

scope:
  - file: .github/workflows/codeql.yml
    region: "new CodeQL workflow (javascript-typescript), least-privilege permissions"
  - file: .github/workflows/secret-scanning.yml
    region: "new gitleaks secret-scanning workflow over full history"
  - file: .github/dependabot.yml
    region: "new Dependabot v2 config: npm + github-actions, weekly"
  - file: docs/CHANGE-PLAN-2026-12-03-L5-CI-SECURITY.md
    region: "this plan"
  - file: docs/L5-REMAINING-GAPS-2026-12-03.md
    region: "update §3 2.4 status"

why: |
  The repo's own L5 roadmap lists 2.4 but nothing in `.github/` implements it.
  CodeQL finds real bugs statically; Dependabot keeps dependencies patched
  (this repo already has a metrics gate that would otherwise flag dependency
  drift); secret scanning + push protection stops a credential ever reaching a
  commit. None of this changes storefront behaviour or adds a runtime
  dependency; it only adds CI configuration.

invariants_checked:
  no_runtime_dependency: "no package.json change; GitHub Actions and Dependabot are not npm dependencies; npm run metrics unaffected"
  no_new_domain_hardcode: "no app domain added; actions/*, github/codeql-action/*, gitleaks/* are CI, scanned domains unchanged"
  least_privilege: "top-level permissions: contents read; CodeQL adds security-events: write + actions: read on its own job only; secret scanning reads repo only"
  no_hardcoded_secret: "scanner reads secrets, never embeds one; GITHUB_TOKEN is GitHub-provided, not committed"
  workflow_validity: "must satisfy npm run workflow (name, on, jobs, runs-on, steps with uses/run, no // comments, no tabs, balanced flow/quotes)"
  no_weakening: "existing checks untouched; nothing removed"

tests:
  existing: "npm run workflow; npm run audit; npm run case; npm test; npm run build"
  added: []
  changed: "none"
  note: "Cannot execute GitHub Actions in this offline workspace; verify npm run workflow + gates locally, and the workflows run on the next push to GitHub."

risk:
  wrong_behavior: "a new workflow is invalid and GitHub refuses it; Dependabot opens noisy PRs; secret scanner false-positives on fixtures"
  detection: "npm run workflow; review first runs; gitleaks allowlist/false-positive handling on the owner side"
  rollback: "git revert; remove the files"

verified:
  - cmd: npm run workflow
    result: "PASS — 11 workflows readable, jobs + steps complete (9 + 2 new)"
  - cmd: npm run lint; npm run audit; npm run case; npm run workflow
    result: "PASS — lint 286 files, audit 35 groups / 0 issues, case 463 refs, workflow 11"
  - cmd: npm test
    result: "PASS — 873/873 (133 files)"
  - cmd: npm run build
    result: "PASS — 89 required files, 286 JS files, 241 deploy files packaged; metrics no regression"

non_code_gaps_recorded:
  - "Branch protection on main + requiring these checks (roadmap 2.6) is a GitHub org/repo setting, not repo content; not added here."
  - "GitHub native Secret Scanning + Push Protection is an org/repo setting complementing the gitleaks workflow; owner enables in GitHub."
  - "The workflows cannot be executed in this offline workspace; correctness is verified by npm run workflow + matching existing conventions."
```
