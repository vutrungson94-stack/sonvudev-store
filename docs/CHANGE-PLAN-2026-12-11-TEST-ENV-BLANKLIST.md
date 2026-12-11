task: "Blank env-gated production keys in TEST_ENV so the full suite is green on a machine whose .env mirrors production"

scope:
  - file: test/helpers/env.mjs
    region: "TEST_ENV entries + comment"

why: |
  After syncing the local .env from Render (the single source of truth for
  account env vars), the full suite went red on this machine with 5 failures,
  all env-shaped: api.test expected the test MoMo QR but
  MOMO_QR_AMOUNT_IMAGE from .env won; seo.test and sponsor-ad/rotation tests
  assert features stay OFF when GOOGLE_SITE_VERIFICATION / ADSENSE_CLIENT
  are unset, and a full .env has them set; mongo-backup.test failed at file
  level once MONGODB_URI was present. CI stays green because a checkout has
  no .env. helpers/env.mjs already documents this exact trap for
  SUPABASE_*/SPONSORS_*/RESEND/INDEXNOW — the newer env-gated keys were
  simply never added to the blank list. Baseline (full .env present):
  sponsor-ad.test.js alone fails at "chưa đặt ADSENSE_CLIENT..."; full
  suite: 5 failures (api, mongo-backup, seo, sponsor-ad, sponsor-rotation).

invariants_checked:
  metrics: "no gate weakened; test assertions unchanged"
  tests: "fixture blanking follows the file's own documented pattern (SPONSORS_JSON precedent)"
  secrets: "blanks are empty strings; no real value enters the repo"

tests:
  existing: "the 5 failing files above must go green without assertion changes"
  added: "none"
  changed: "none — harness env only"

risk:
  wrong_behavior: "a test that legitimately needs one of these keys set would break"
  detection: "targeted 5 files first, then the full suite once before commit"

verified:
  - cmd: "node --test test/sponsor-ad.test.js (pre-change baseline)"
    result: "FAIL as expected — ADSENSE_CLIENT assertion"
  - cmd: "node --test test/api.test.js test/mongo-backup.test.js test/seo.test.js test/sponsor-ad.test.js test/sponsor-rotation.test.js"
    result: "initially 4/5 green; mongo-backup then failed on ERR_MODULE_NOT_FOUND 'mongodb' — machine node_modules predated the lockfile entry, fixed by npm ci (machine state, not a repo change), then 2/2 green"
  - cmd: "npm test (full suite, once)"
    result: "PASS — 1009 tests, 0 fail, 155 files"
  - cmd: "npm run lint / audit / case / workflow (post-change)"
    result: "PASS x4 (recorded in session log)"

rev: 1 — initial plan; harness blank-list completion triggered by full-.env sync from Render.
