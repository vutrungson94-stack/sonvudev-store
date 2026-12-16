# WORKFLOW.md — enterprise release workflow for SonVuDev Store

This file defines **how every change ships**. It is versioned and audited.
When reality and this file disagree, reality does not silently win — update this file first, with the reason.

## 0. Before anything

1. Read `AGENTS.md` invariants.
2. Identify the **exact commit** this change builds on. Never start from memory of "latest".
3. List the files you expect to touch. More than 5 files = stop and get explicit approval.

## 1. Analyze phase — no edits allowed

- Read changed commit(s) since last release: `git log --oneline -5`, `git diff <last-release>`.
- Find the **root cause**. The failing symptom (e.g. a 308 on `/`) is never the root cause; it is always two or three commits of drift upstream.
- For quality/maturity work, perform a codebase-grounded audit per `AGENTS.md §4.1`: scan relevant files and flows for hardcode (keep non-dynamic hardcodes), orphans (remove only if inappropriate), duplication/reuse, cross-platform/multilingual independence, and evidence for CMMI L5/platform maturity.
- **Inventory the existing helpers before designing code** (`AGENTS.md §4.2`): `scripts/lib/*`, `src/lib/*`, `src/format.js` / `public/format.js`, `src/pages.js`, `public/i18n.js`. The plan names what is reused; new code must justify why no existing module fits.
- Write the analysis down in the commit message or `docs/` — never in your head.

## 2. Baseline gate

Run and record:

```powershell
npm run lint; npm run audit; npm run case; npm run workflow
npm test
npm run build
```

If anything is red **before** you touch anything, record it. Your change must leave at least as green as it found.

Gate depth is chosen by the risk tier in `AGENTS.md §2.1` (owner decision 2026-12-14): T0 docs-only runs the doc gates, T1 runs targeted gates plus one full suite/build on the final tree, T2 runs this whole §2 gate set. Record the tier in the change plan. The baseline is measured **once per change** — repeated full-suite runs to "be safe" are waste, not rigour.

## 3. Design gate — `.github/change-plan.yml`

Fill in the template (see `docs/CHANGE-PLAN.md`):

- `task` — one sentence, imperative.
- `scope` — files, with line ranges for the behavior.
- `why` — the failure this fixes, with the actual log line.
- `invariants_checked` — which invariants from `AGENTS.md` touch this change and how they were preserved.
- `tests` — tests that already covered it / new tests to add / test changes and why they are correct.
- `risk` — what breaks if this is wrong, and how it is caught.

No plan = no edit.

## 4. Implement

- Smallest possible change that makes the failing test/repro pass.
- No refactoring opportunism. If you see a dead branch unrelated to the task, log it and move on.
- **Reuse, do not re-create** (`AGENTS.md §4.2`): before writing a helper, search `scripts/lib/`, `src/lib/`, `src/format.js`, `public/format.js`, `src/pages.js`, `public/i18n.js`. Reuse the existing one; a second copy is duplication even when it is shorter.
- **Short but complete:** prefer the smallest function that does the whole job over a long one that does it twice, and over a "clever" one that needs a comment to explain itself. No new file when an existing module fits; no new dependency when `node:` or the current dependencies cover it.
- **Leave no orphan:** if the change stops using an export, file or branch, remove it here or record why it stays.
- Formatting is `npm run css:minify` for the stylesheet (there is no `npm run format`; the source of truth for CSS is `public/styles.css` and the browser loads `public/styles.min.css`).
- **Token-economy standard (owner decision 2026-12-11) — accuracy first, spend second.** This is how every session works, so the method does not depend on who is awake:
  1. **Read targeted.** Grep for the owner/function first, then read only the relevant range (offset/limit). Never dump a whole large file or a full log into context — filter output (`Select-Object -Last N`, `Select-String` on the verdict lines); the full log stays in its file, retrievable on demand.
  2. **Delegate wide exploration** to a subagent (strongest free model available at the time — `opencode/deepseek-v4.1-flash-free#high` when this rule was written) and keep only its summary in the main context. The main session verifies the summary against code before editing; a subagent summary is a lead, not evidence.
  3. **Targeted tests first** (the test file(s) of the module touched), **full suite once** after implementation and before commit. The §2 baseline is recorded once and reused — re-measuring an unchanged baseline to "be safe" is waste, not rigour.
  4. **Reproduce small.** A 20-line repro script that crashes on the exact line beats re-reading the module. Keep the repro until the fix is proven, then delete it.
  5. **Smallest diff at the single owner** (§4.2 reuse) → fewest files touched → fewest gates to re-run. Never cut a safety step to save tokens: baseline (§2), negative-control test for every new/changed gate, fix-until-green (§5), live smoke for routing/payment/security, and the full gate set before push (§7) all stay mandatory. Tokens are saved on *reading and observing*, never on *verifying*.
  6. **New project/product → GitHub immediately (owner decision 2026-12-11).** The same session that creates a new project pushes it: private repo, first commit, done — never leave the only copy on one disk. Order: `.gitignore` first (bin/obj/build output, `.env`, secrets), staged-list secret check, then commit + push. Never commit secrets, certificates, token/API-key files or single files >100 MB (GitHub hard limit); release zips are rebuildable artifacts and live on R2/local, not in git. Documented exception: this repo (`sonvudev-store`) stays **public** because its scheduled workflows (env-sync every 15 min, keep-awake, auto-heal) run on unlimited public Actions minutes — on the Free plan a private repo gets 2,000 minutes/month total, which those schedules would exhaust. Revisit only if the plan is upgraded. Toolchain/product source repos are private (Free plan allows unlimited private repos).

## 5. Fix-until-green — the rule that is never relaxed

For every gate you fail after your change:

1. Read the failure **as written** (file, line, actual output).
2. If the failure is in a file you did not touch: your change broke an assumption — revert your change to the part that matters or remake it.
3. If the failure points at a test being wrong: prove it by checking the test file first; only then touch the test, and only with a reason.
4. Never disable, skip, or `.skip` a test. Never lower a workflow's confidence level.
5. If the same red persists after two different attempts, that is the signal the approach is wrong — back the change out and take a different one.

## 6. Verify phase

- All gates re-run green.
- `npm run build` produces `publish-output/node` clean.
- If the change touches routing/payment/legal/i18n: `npm run seo:check -- https://sonvudev.com` must be green against the live site after deploy. If you cannot verify live, say so explicitly — do not claim it works.

## 7. Build & sync

```powershell
_Tests/gtest.ps1 -Project . -NonInteractive
_Build/gbuild.ps1 -Project . -NonInteractive
_Sync/gsync.ps1   -Project . -DryRun        # then -Yes when clean
```

`_Build` runs `npm run build` + `npm test` + security/policy scan offline. `_Sync` commits and pushes only after the build is green.

## 7.5. Indent ladder 10px (project-wide, mandatory)

Every nesting level is **exactly 10px** deeper than its parent — this is the one ladder for the whole project, not a per-page guess:

| Level | What it is | Indent |
|---|---|---|
| 0 | `h1` / the section root | 0px |
| 1 | `h2`, or a line that introduces content | 10px |
| 2 | the content that line introduces | 20px |
| 3 | sub-content of that content | 30px |

Worked example on `/free`: the H1 sits on the frame margin; “Công cụ miễn phí” (H2) is 10px in; the lead paragraph, the email form and the closing paragraphs are 20px in; the **two bullets under the lead paragraph are sub-content of that line**, so they sit at 30px — never on the same column as the line they belong to. The catalogue cards are also sub-content of the section heading. The same 10/20/30 values apply to legal and about pages; there is no second ladder.

Only four values exist: 0, 10, 20, 30. The old 24/48/72 steps and the trial values 16/32/48 are banned. Marker-only insets that position a list-style bullet (`.feature-grid` 20px, `.prose` 22px) are typography, not nesting levels, and are outside this rule. `test/indent-ladder.test.js` enforces the rule and fails on any other step; `test/storefront-i18n.test.js` still checks the legal pages keep the correct parent/child order.

## 7.5. Pre-sync check — no-regress list (mandatory)
Before `_Sync`/push you MUST read this list. Anything on it is a past production incident; reverting it re-opens that incident.
- **Stylesheet loading:** the stylesheet travels **inside the page**. `src/lib/inline-styles.mjs` reads `public/styles.min.css` and replaces the `<link rel="stylesheet">` with the CSS itself, so there is no render-blocking request at all and nothing arrives late to shift the layout. The source templates keep the plain `<link>` (that is what the audit checks, and what a checkout without a build falls back to), and the rendered page carries `<style id="site-styles">`. **Never** `<link rel="preload" as="style">` + `css-ready.js` defer: that pattern painted unstyled HTML first and jumped → CLS ~0.5.
- **The stylesheet is one file, generated:** source is `public/styles.css`; the browser loads `public/styles.min.css` built by `scripts/minify-css.mjs`; the page inlines that built file. Never hand-edit `styles.min.css`; edit the source and regenerate. `build-web.mjs` runs minify before the required-file gate.
- **Minified pipeline:** source is `public/styles.css` (what tests/audit assert on); browsers load `public/styles.min.css` generated by `scripts/minify-css.mjs` on `npm run build` / `npm run css:minify`. Never hand-edit `styles.min.css`; edit the source and regenerate. `build-web.mjs` runs minify before the required-file gate.
- **Minified JavaScript:** `public/app.js` and `public/i18n.js` stay readable in the source tree (the audit, the metrics and the tests read them as text) and are minified into the artifact by `scripts/minify-js.mjs` (esbuild, identifiers not renamed). Never hand-edit the artifact copy. **The deploy must serve the artifact, not the working tree:** `render.yaml` runs `npm ci --include=dev && npm run build` and starts `publish-output/node`, whose `src/app.js` resolves `publicDir` to the minified `publish-output/node/public`. A deploy that serves the working tree ships the unminified source — Lighthouse charges "Minify JavaScript" for it, and no local gate catches it, because the local Lighthouse run measures the artifact on localhost. `npm run seo:check` fails when a live `/app.js` is within 5% of the source size (bar 0.95) or a live `/i18n.js` within 2% (bar 0.98; i18n.js is mostly dictionary data, so minifying it only removes ~5% — measured 95.2% on 2026-12-10 after dictionary growth pushed the old single 0.95 bar over a correct deploy; the unminified file is 100% plus a leading `//` comment and still fails both checks). Do not revert `buildCommand` to `--omit=dev` (the build needs esbuild) or `startCommand` to the repo root.
- **The web app manifest is injected after load, not linked in the head.** A `<link rel="manifest">` in the head is discovered while the HTML is parsed and fetched as a high-priority request, which puts it on the critical request chain (Lighthouse "Network dependency tree": 781 ms for a 1 KiB file). `public/quality.js` adds it from the `load` event instead. A deferred script alone is not enough: it runs before `load`, so on a slow connection the manifest fetch can still land inside the initial navigation (Lighthouse charted it as a child of the document, 509 ms). Do not move it back into `ICON_LINKS`, and do not add a `<link rel="preload" as="manifest">` either: `manifest` is not a valid preload destination, so Chrome logs a warning against that exact link and ignores it (the preload that was added for this bought nothing). `test/pwa-and-fonts.test.js` fails if either the link or the preload is in the head; `test/logo.test.js` fails if the registration does not wait for `load`.
- **A gate must not depend on the absolute checkout path.** `scripts/metrics.mjs` filtered files with `f.includes('/src/')`. On Render the checkout directory is itself named `src` (`/opt/render/project/src`), so that matched every file in the repo, the duplication counters counted the test suite as source, and the build failed on Render while passing on every developer machine. Filters are root-relative (`relative(f).startsWith('src/')`); `test/metrics-root-relative.test.js` holds it.
- **"Reduce unused JavaScript" of ~443 KiB is a browser extension, not the site.** The URL is `chrome-extension://…/bubble_compiled.js` (Google Translate). `scripts/lighthouse-check.mjs` already runs `--disable-extensions` and only fails on first-party unused JS. Do not "fix" this by removing site code; re-run headless.
- **Contrast ink:** text on light surfaces must use `--coral-ink: #b81e14` (6.14:1 on paper), never `--coral: #ff765b` (2.48:1). `--coral` stays for decorative fills/dots/borders. Small grays and status pills must stay ≥4.5:1 (use `#1f2d36` for muted/small text). Buttons: `.button-primary span` uses `var(--brand-mist)` (on dark gradient), coral-filled buttons use `var(--coral-ink)` background with white text.
- **Button-style links are never underlined, in any frame.** Prose contexts underline their links (`.blog-content a`, `.legal a`, `.order-help a`); a `.button`/`.text-link` inside one must not inherit the line — arrow spans inherit it from their anchor, which is the stray underline under `→` (owner report 2026-12-06). One rule `a.button,a.text-link{text-decoration:none}` sits below all three context rules in `public/styles.css` (same specificity, later wins — moving it above them silently re-underlines buttons in blog/legal/order frames). `test/free-context.test.js` holds the placement.
- **Fonts:** fonts are **self-hosted** in `public/fonts/*.woff2`; the four subsets are kept in `public/styles.css` as `@font-face src:url('data:font/woff2;base64,...')` at source level, but rendered pages swap those data URIs for external `/fonts/*.woff2` at inline time (`src/lib/inline-styles.mjs`, the same mapping the blog subset build uses) so the ~65 KB base64 font payload downloads and caches once as files instead of riding inside every HTML page; `public/blog.min.css` likewise keeps external `/fonts/*.woff2`. `@font-face` stays at the top, `font-display: optional` everywhere, and metric-matched local fallbacks (`size-adjust`, `ascent-override`, `descent-override`, `line-gap-override`) protect CLS. **Never** reintroduce `fonts.googleapis.com`/`fonts.gstatic.com`; `swap` caused CLS 0.357 from late font replacement. Every rendered page preloads exactly the subsets its `@font-face src` names (see Font preloads bullet). CSP must include `font-src 'self' data:` (self-hosted files, plus `data:` for the unbuilt-checkout fallback), not `font-src 'self'` only. Current production `/free`: Lighthouse PASS, performance 100, CLS 0.006, LCP ~342ms, TBT 0; `checks` `46862004698` `deploy-fly`, `deploy-gcp`, `deploy-worker`, `deployed-site`, `sync-catalog`, `release-tag` green.
- **Body font:** `Be Vietnam Pro`, not DM Sans. DM Sans ships only latin/latin-ext, and latin-ext stops at U+1E9F — the Vietnamese block (U+1EA0-1EF9) is not in it, so every accented character in the body copy fell back to Arial while the rest stayed in DM Sans. The audit checks that `styles.css` declares `@font-face` for both brand families; a font without a Vietnamese subset fails that check rather than silently falling back.
- **Cache:** `express.static` is `maxAge: "1y"` for static assets. Public HTML is `PUBLIC_PAGE_CACHE` in `src/app.js`: `public, max-age=86400, stale-while-revalidate=604800, stale-if-error=2592000` (rendered, not fingerprinted). Do not lower static cache to 5m. Do not add `no-transform`: it blocks Brotli (115 KB instead of ~27 KB). It existed only because JavaScript Detections injected the deprecated-API loader; JSD is now off at the zone (`bot_management.enable_js=false`). If JSD is ever re-enabled, turn it off again or re-add `no-transform` — otherwise live Best Practices drops to 81.
- **Catalogue API edge cache:** `GET /api/products` is the one cacheable `/api/` route — origin `public, max-age=60, stale-while-revalidate=300` (overriding the blanket `/api/` no-store for this handler only), worker Cache API keyed on the original URL plus the 30-day stale fallback, and 429/spin-up failover to the next origin. A sleeping Render must not blank the storefront grid; every other `/api/` route (health, orders, checkout, admin) stays `no-store` and uncached. Added 2026-12-10 after the audit in `docs/INFRA-RELIABILITY-2026-12-10.md`; `test/origin-balancer.test.js` and `test/data-driven-free.test.js` hold the shape.
- **Search-demand collection:** on-site search terms are recorded once per distinct term per browser session (`POST /api/search-query`, deduped client-side, rate-limited 60/15min/IP) only when the folded query hits the catalogue/guide vocabulary — stopwords excluded, emails/URLs rejected at ingest, no IP stored with the row. Supabase `site_search_queries` is the store (migration applied by hand in the SQL editor 2026-12-10; `SUPABASE_ACCESS_TOKEN` is empty in `.env` so `db:migrate:apply` cannot run unattended), mirrored to Mongo `backup_search_queries` daily. The monthly `seo-demand` workflow compiles the report (optional Gemini pass when `GEMINI_API_KEY` is set on Render; free-tier data-use terms apply, only aggregated terms leave the shop) — safe product matches are auto-applied to SEO title/description by `scripts/seo-auto.mjs` from 2026-12-16 (length/claim-checked, state-deduped, never price/fileKey/status); the report stays as the audit trail and the auto commit is revertable. Locally: `npm run ops:seo-queries`, with `--gsc <Queries.csv>` merging the Search Console export.
- **Asset versions:** every CSS/JS/font the pages load is versioned by the **hash of its own bytes**. The build writes `public/asset-manifest.json` into the artifact and rewrites the packaged HTML; `src/lib/assets.mjs` reads the same manifest when rendering pages at request time. A page and the file it points at must never be able to disagree. **The deferred hydration loader is part of that chain:** `public/hydrate-storefront.js` forwards its own `?v=` to the `/i18n.js` and `/app.js` URLs it creates, and the build publishes it under a hash of itself plus those two files. Its version must change when either loaded script changes — an unversioned `/app.js` stayed in a returning visitor's browser for a year after the free-product redirect shipped, so Spark Capacity Tester said "Miễn phí" and still opened checkout.
- **Test env contract:** every `*.test.js` MUST import `./helpers/env.mjs` first. `test/env-contract.test.js` scans all test files and fails the whole `checks` job if one is missing.
- **Font subset order:** in `public/styles.css`, the `vietnamese` `@font-face` of each family must be declared **LAST**. The vietnamese and latin-ext subsets cover some of the same characters (ư đ Đ ơ ă Ư ũ and the dong sign ₫), and when two faces of one family cover a codepoint the browser uses the one declared last. With the order reversed the browser fetched a 20 KB `space-grotesk-latin-ext.woff2` that no character on the page needed, and that file sat on the critical path. `test/pwa-and-fonts.test.js` fails if the order is wrong or a rule is declared twice.
- **Font preloads:** every rendered page preloads exactly the four subsets its `@font-face src` names, all `crossorigin` and versioned like other assets: `be-vietnam-pro-latin`, `be-vietnam-pro-vietnamese`, `space-grotesk-latin`, `space-grotesk-vietnamese`. The inlined stylesheet's data-URI fonts are swapped for those external files at inline time (`src/lib/inline-styles.mjs`), so fonts download and cache once instead of riding inside every HTML page; `font-display: optional` plus the metric-matched fallbacks keep the swap invisible. A preload that names no `@font-face src` is Chrome's "preloaded but not used" — keep the two sets equal. `test/font-preload.test.js`.
- **A page must fetch only the four subsets the shop ships.** `be-vietnam-pro-latin`, `be-vietnam-pro-vietnamese`, `space-grotesk-latin`, `space-grotesk-vietnamese`. There is no `latin-ext` face, on purpose: with one declared, the browser downloads it (14 KB and 19 KB) while it looks for a character nothing on the page needs — and it downloads it late, so it lands at the bottom of the network tree as the critical path's deepest node. `npm run lighthouse:check` fails when a page fetches a font file outside the list.
- **A Latin character outside those two subsets fails the build.** `test/font-coverage.test.js` scans the catalogue, the blog posts and the page templates. A character it does not cover (a Turkish dotted I, a Latin Extended letter) would render in the system face instead of the brand one, so it is reported at the source rather than discovered on a phone. Non-Latin scripts (Japanese, Chinese in the blog posts) are the reader's system font by design and are not the shop's business.
- **No link inside a link:** the product page's header must close `</a>` after the wordmark, before the navigation. A link inside a link makes the HTML parser re-create the outer link **empty** inside the `<nav>` — a nameless link that axe reports as "Links do not have a discernible name" and Lighthouse as a malformed accessibility tree. `test/product-header-links.test.js` holds the shape.
- **Landmarks:** the announcement bar is an `<aside>` (it is the only content outside the header, and content outside every landmark is unreachable for anything that navigates by landmark); the buy card is a `<div>` (an `<aside>` inside the banner is two regions overlapping — axe `landmark-complementary-is-top-level`).
- **Heading order:** no skipped levels. The blog index titles are `h2` under the page's `h1`, not `h3`.
- **The server renders the related products; the client does not fetch them again.** `public/related.js` returns when its box already holds links. It used to fetch the whole catalogue (14 KB, 549 ms) to replace a list the server had already rendered, and that fetch was the longest chain on every product page. The 404 page, whose list is empty, still needs it.
- **Analytics: none from anyone else.** The page loads **no third-party script at all** — with one env-gated exception since 2026-12-09 (owner decision): the Google Customer Reviews opt-in loader (`public/gcr-optin.js`, only on `/paypal-return.html`, only fetched after a paid confirmation, only when `GOOGLE_REVIEWS_MERCHANT_ID` is set; `docs/CHANGE-PLAN-2026-12-09-GCR-OPTIN.md`). Unset, the site is byte-identical to the no-third-party rule. Cloudflare Web Analytics was 10 KB of legacy JavaScript with a one-day cache TTL; GA4's `gtag.js` is blocked outright by every tracker blocker (the visitor's own network tab showed `ERR_BLOCKED_BY_CLIENT` on every page) and collects nothing for those visitors. The shop measures itself instead: `public/quality.js` → `/api/quality` on the same origin with `navigator.sendBeacon`, so it survives the visitor leaving the page and no proxy or blocker can stop it. Putting either tag back is one tag plus one CSP entry; what it costs is written down in `docs/QUALITY-L4-L5-BACKLOG.md`.
- **Promos for free/0đ products are first-party and free-only.** `renderFreePromo()` in `src/pages.js` renders a static `detail-block` only on a product page whose `isFreeProduct()` is true (`price: 0` or `free: true`), linking to `/free?product=<slug>` (locale-prefixed on `/<lang>/…`; the slug is load-bearing — plain `/free` defaults to the Spark magnet, which is how a MouseWheel visitor landed on a USB-storage hero on 2026-12-06; the product-page buy button, the homepage card and the blog related-CTA carry it the same way). Paid product pages must NOT get it. It reads the shipped `free.eyebrow`, `blog.freeCta` and `free.cta` values from the locale JSON at render time and reuses the existing `.button` classes — no new CSS, script, request or dictionary entry, and no `data-i18n` on a product page (a crawler sees real words; `test/seo.test.js` holds that). Do not turn it into an ad-network tag (CSP/nonce, `Permissions-Policy` and the no-third-party rule above), and do not "monetise" the free item by quoting 1đ in `/merchant-feed.tsv`: the feed price must equal the landing-page and checkout price, or GMC disapproves the item and can suspend the account (the 14/11/2026 incident). Google does not accept `price: 0` for software, so the free item stays out of shopping ads; paid items remain in `/merchant-feed.tsv` at their real shelf price, untouched by this promo. Revenue comes from the paid upsell in `/free`. `test/free-product-promo.test.js` holds the shape.
- **Sponsor slots were replaced by Google AdSense on 2026-12-07 (owner decision, ADR-0004).** No affiliate links render anymore: the product/guide placements that held first-party sponsor cards now hold one manual AdSense unit — guides with 4+ sections carry a second mid-article unit (owner decision 2026-12-11, revenue optimization; free products and guides only; paid product pages never carry ads), and no ad script loads at all until `ADSENSE_CLIENT`/`ADSENSE_SLOT` are set on the host — CSP opens to Google's ad hosts only then, exactly like the GA4 opt-in. The first-party sponsor system (`SPONSORS_JSON` slug scoping + the `/go` click counter: configured URLs only, anything else 404, clicks appended to `data/sponsor-clicks.jsonl` best-effort with no IP/UA stored, rotated at 1MB, disallowed in robots.txt) remains in code for possible direct deals but renders nothing while the AdSense env is unset; never reintroduce an ad-network script without the same env gate and a matching privacy disclosure (`legal.privacy.v7`). Monetag joined as a second, complementary network on 2026-12-14 (ADR-0005): same opt-in rule via `MONETAG_ZONE_ID`, disclosure at `legal.privacy.v9`, script allowed on free product/blog/static pages but never on a paid product page, and CSP opens `quge5.com` (head Multitag tag) and `3nbf4.com` (service worker in `public/sw.js`) only with a numeric Multitag zone id in env. Setup works identically from the office and home machines — repo via _Sync, env on Render, verification on the public URL (`docs/MONETAG-SETUP.md §0`). **Stripe card checkout was removed on 2026-12-10 (owner decision): Vietnam is not a supported Stripe country and the shop runs on the free/self-hosted stack, so PayPal and bank transfer are the only rails; `markOrderPaid` idempotency is what keeps webhook replays from double-counting revenue. Free-lead nurture (`src/nurture.mjs`, 3 steps at +2d/+5d/+7d from the lead, consent-gated, stops on purchase, kill switch `FREE_NURTURE_DISABLED=1`) sends only from the Supabase store; the `free_leads` migration is applied live since 2026-12-07, and the fail-soft query path (log + skip tick, send nothing) is kept for any host where it is not. Marketing leads are pruned by `pruneLeads` in the nurture tick (`FREE_LEAD_RETENTION_DAYS`, default 90 days, floored at the 30-day refund window; orders are never touched). The welcome mail is fire-and-forget (`void notifyFreeLead(...)` in `POST /api/free-download`): it is not recorded or retried, so an origin restart mid-send (e.g. a rolling deploy) can lose it while the download still succeeds in the browser — verified live 2026-12-08 (Resend accepted the send and the mail reached the primary inbox). `SPONSOR_NAME`, `SPONSOR_TAGLINE` and `SPONSOR_URL` in `src/config.js` feed `renderSponsorAd()` in `src/pages.js`, which renders an `<aside>` on free/0đ product pages only, labelled "Quảng cáo"/"Advertisement" in the page's language and carrying `rel="sponsored nofollow noopener"`. All three variables empty means no banner — never fabricate an advertiser. Several first-party slots may be listed in `SPONSORS_JSON` (a JSON array of `{name,url,tagline}`) and are rotated by UTC day; the three `SPONSOR_*` variables remain the single-slot fallback. A slot may carry a `context` (`accessory`, `official` or `pick`, `src/lib/sponsors.mjs`): on free/0đ product pages and the USB capacity guide the accessory slot sits by the free-download block, the official slot under the PASS/FAIL explanation (falling back to the general rotation, then the single slot), and up to three `pick` slots form the closing shortlist — five links in all when fully configured, nothing rendered for an unconfigured context. Product HTML is cached for a day, so rotation is per day, never per visitor. No script, pixel, iframe, external asset, CSP change or `Permissions-Policy` change is allowed, and the no-third-party rule above still applies; the owner sells the placement directly, so no visitor data goes to an ad network and the privacy copy stays true. Single slots render as bordered cards (disclosure label, optional owner-supplied `badge` pill, name/tagline and the shared primary button); the shortlist rows are whole-row links with an arrow. Card CSS is anchored on `.detail-block` so the blog subset keeps it (see the subset bullet below). `test/sponsor-ad.test.js`, `test/sponsor-rotation.test.js` and `test/sponsor-context.test.js` hold the shape.
- **The GCP VM prunes before every build.** The 10 GB disk filled with dangling images until run `47533638780` died mid-build with `no space left on device`; `deploy-gcp` now runs `docker system prune -af` before `deploy-latest.sh` (never `--volumes` — the app data volume lives there), a scheduled `gcp-prune` workflow repeats it every six hours, and the same lines belong at the top of that script for the cron fallback (`docs/THIRD-ORIGIN-GCP.md`); dispatching `gcp-prune` patches the VM script idempotently (backup + `bash -n` before keeping). A build that dies after the merge step leaves the checkout at `origin/main` with the old container serving, and every later run then skips the rebuild as already-current — the next push is what forces it. **2026-12-06 hardening (run 47654560816):** the 30-minute cron and the CI push deploy raced the same builder cache and died with `unknown parent image ID`, and the retry passed in 6s on that already-current skip while the container served the old commit. `deploy-latest.sh` now takes `flock /tmp/sonvudev-deploy.lock` (exit 75 = locked; CI retries 6×30s, cron skips), a stale-container guard rewinds HEAD when the container `GIT_COMMIT` lags origin so the normal rebuild path runs, and the CI step verifies the container `GIT_COMMIT` equals `github.sha` before it may pass. Dispatch `gcp-prune.yml` once to install the guards on the VM (maintain job; fixture-proven). A `deploy-gcp` that goes green in seconds on a new commit is this trap, not a fast deploy. The lock lives in `/tmp/sonvudev-locks` (777, non-sticky) with the file created 666: `fs.protected_regular` denies even root opening another user's file in sticky `/tmp`, which killed the first patched deploys despite the file being 666 (runs 47662696083 + VM diagnostic); the guard mkdirs the dir under umask 000 and both prune steps touch+chmod first.
- **Usage guides are one inline discovery link per product page.** `renderProductGuideLink()` in `src/pages.js` finds the shipped post in `src/blog-posts/` whose `relatedProductSlug` equals the product's slug and renders a single `.text-link` under the hero on both free and paid product pages, with the post title in the page's language and a `/<lang>/blog/<slug>` href. `/free` closes the loop through the `{{freeGuideHref}}` token, filled with the same locale prefix and — since 2026-12-06 — following `?product=<slug>` to that product's own guide (the token used to always return the Spark guide, sending MouseWheel visitors to the USB blog); no/unknown slug keeps the Spark guide. This is discovery, never `/?buy=`; no blog card, script, new CSS, new dictionary key or `data-i18n` on a product page. A product with no matching post renders nothing. `test/guide-links.test.js` holds the shape.
- **The free funnel is catalogue-driven: admin sets the price, nothing else.** `/free` renders `{{freeProductsHtml}}` from every `isSellable && isFreeProduct` product in the live catalogue; each card links to its product page and to `/free?product=<slug>`. `public/free.js` sends that slug, `/api/free-download` resolves it in the catalogue and refuses anything that is not a free product, and `recordFreeLead()` records `productSlug`. `renderFreeProductsFeed()` gives each item its own `free_url`. `/free?product=<slug>` renders that product's hero (`renderFreeHero()` → `{{freeHeroHtml}}`, server-filled in the page locale with no `data-i18n` for i18n.js to overwrite with the Spark dict copy) and leads the list with `aria-current`; no/unknown slug keeps the legacy Spark hero. The slug is part of the page-cache key in `renderPage` — query variants must never serve each other's hero. `test/free-context.test.js` holds the shape. Publishing a new `price: 0` product is the only admin action — no template, list, `FREE_MAGNET` entry or code edit. The legacy request without a product still serves the original tool. `test/data-driven-free.test.js` holds the shape.
- **Price flips (paid ⇄ free) are catalogue-only, and every surface derives from the one flag.** Flipping a product is still only editing `data/products.json` (`price`/`free`, the source of truth `sync-catalog` applies to Supabase) — but the flip is not done at the catalogue: (1) **copy pass** — features, SEO fields and any blog prose must stop promising the old state (free→paid: remove "miễn phí/free download" claims and any old free-guide framing; paid→free: remove price/discount claims). Gates check structure, not prose truth, so a human reads the flipped product's copy once. (2) **Links are not hand-built per surface**: every product CTA into the funnel goes through `freeProductHref(slug, lang)` in `src/pages.js`; the audit fails bare `/free` href literals in the renderers (`link /free trần`), and `test/price-flip.test.js` renders one fixture product in BOTH states across grid, product page, /free list/hero/guide and both feeds — a surface that keeps the old state's price, CTA or feed membership fails there in seconds. (3) **After commit**, `sync-catalog` + the edge purge do the live switch; verify `/api/products`, the product page, `/merchant-feed.tsv` (paid in at shelf price, free out) and `/free-products-feed.tsv` (the mirror image), plus `/free?product=<slug>` hero and guide link. (4) **Cache honesty**: HTML is cached a day at the edge and in returning browsers, so a visitor (or the owner) can see the old state for up to 24h after a flip — hard-refresh is the test, not a bug report. Never add a second free-flag, a hard-coded product list, or a hand-written `/free` href: all three are how the 2026-12-06 MouseWheel flip leaked Spark links in four separate places.
- **PWA screenshots:** the manifest carries one `wide` and one `narrow` screenshot, and Chrome warns in DevTools when one is missing. They are real screenshots of the storefront, taken by `scripts/make-pwa-screenshots.mjs` (a browser with device emulation — a resized desktop window is a desktop page in a small frame).
- **Categories are canonical, never printed raw.** The catalogue's category is typed by hand in the admin panel, so it can arrive as "Utility" (English, singular) beside "Tiện ích". The raw value is mapped onto the canonical list in `src/lib/categories.mjs`, where the catalogue is read — so the filter row groups them as one, labels them "Tiện ích", and the browser translates that in all eight languages. The Chinese homepage once read "全部 | 工具 | 实用工具 | Utility": one filter in English among three translated ones. A category that matches nothing canonical is shown exactly as the owner typed it — honest, and still worth fixing in the catalogue.
- **The seeded catalogue uses canonical categories** (`src/store.js`): a demo install must show the same filters as the real shop.
- **Chrome of a page belongs to the page's frame.** The blog's two buttons (home, language) share the 720px column the blog's text is set in — not the screen width, not the storefront's 1160px. A nav that spans the screen while the text is centred reads as two unrelated things.
- **Before sync, if your change touches any of the above files:** update this list first, in the same commit, with the reason. Reviewers must check the list matches the diff.
- **Measure on the live site, not on a local server.** Lighthouse run against `localhost` measures the local setup (no compression, no CDN, sometimes no catalogue) and its numbers are not the site's numbers: the same build measured CLS 0.22 locally and 0 on the deployed site, and the render-blocking finding does not appear at all locally while it does appear for a visitor on a slow link. The local run is for catching regressions; the deployed run is the truth. `npm run lighthouse:check -- <url>` runs the same checks against any URL.
- **Lab is not field.** The DevTools "Local metrics" panel is a laboratory reading: if Lighthouse runs on a page that is already loaded, it reports the previous load's paint (LCP 0.08 s) — the panel says so itself ("Reload the page for accurate LCP"). The number that decides anything is the p75 of real visits, and the site's own field data is the beacon in `public/quality.js` → `/api/quality`. Read it with `npm run quality:report -- <log>`: the script compares each p75 against web.dev's "good" line, exits non-zero when one is over, and appends a reading to `metrics-quality-trends.json` so the field data becomes a series instead of an anecdote.
- **Canonical URL / trailing slash.** Every page has exactly one canonical address: `/x` (no slash) except locale roots, which are `/en/`. `/x/` answers **308** to `/x`; `/en` and `/en/` both answer 200 (both are registered routes, canonical `/en/`). Every `/?buy=<id>` link carries `rel="nofollow"` — it serves the homepage bytes under a query string, so a crawler must not treat it as a second homepage. `test/trailing-slash.test.js` holds the shape; changing it re-opens the GSC "trang trùng lặp" report. See `docs/ADR/0001`.
- **Coverage is a gate.** `npm run coverage` runs the suite with `--experimental-test-coverage` and fails below lines 70% / branches 60% / functions 70%. Measured at the thresholds' introduction: 89.3% / 73.2% / 81.5%. Do not lower the thresholds to make a change pass — raise the tests instead.
- **The mobile first-load order is fixed on purpose.** The HTML is server-rendered (text and the catalogue cards arrive with the page) and the stylesheet is inlined, so the interface text paints without waiting for a request or a script. The five scripts are `defer` and execute in document order after parsing: `format.js` → `i18n.js` (the largest, ~128 KiB raw / ~40 KiB gzip because it bundles the vi+en dictionaries) → `order-client.js` → `app.js` → `quality.js`. Inlined `data:` fonts + `font-display: optional` never block first paint; regular pages have no unused external font preloads, blog external fonts are preloaded. **Do not** make `i18n.js` or `app.js` parser-blocking, do not add a third-party tag, and do not move a heavy fetch ahead of `app.js` — the text is already on the screen before any of them runs. When reducing mobile cost, split or defer the dictionary, not the text.
- **No-op renders stay no-op, and below-fold work waits its turn.** `render()` in `public/app.js` compares the built grid HTML with what is already in `#product-grid` before assigning `innerHTML` (same guard for `#blog-cards`): `i18n:ready` repaints right after boot, and rebuilding identical cards cost a full style/layout pass for nothing. The blog-cards feed refresh is deferred behind an `IntersectionObserver` on `#blog-cards` (400px rootMargin) because the server already rendered the same cards — reloading them during first paint put a second render task inside the load window. Without `IntersectionObserver` it runs immediately, as before. Below-the-hero homepage sections (`.products-section`, `.blog-section`, `.why-section`, `.faq-section`, `.site-footer`) carry `content-visibility:auto` with `contain-intrinsic-size:auto 600px`, so off-screen content skips style/layout/paint until scrolled to. Measured on the packaged artifact, mobile throttling, no extensions — before HEAD `a08b6f2`: main-thread 1.0 s, Style & Layout 557 ms, TBT 220 ms; after: 0.7 s / 449 ms / 100 ms, CLS unchanged 0.002. The split itself landed 2026-12-06 (`docs/CHANGE-PLAN-2026-12-06-APPJS-SPLIT.md`): purchase/order, search-suggestion and blog-card code lives in `checkout.js`/`search.js`/`blog-cards.js`, loaded on first intent through stubs in `public/app.js` that delegate via `window.__svdChunks`, versioned by the hydration-loader hash (which now covers the chunk bytes too). Initial-load `app.js` dropped from 28.0 KB to 12.5 KB minified and the lighthouse gate's unused-JS warning on the homepage is gone; `?buy=` still opens the form directly (the core loads the checkout chunk for that path before delegating).
- **SEO audits belong on public pages, not on private surfaces.** `public/admin.html`, `order.html` and `paypal-return.html` carry `<meta name="robots" content="noindex,nofollow">` and no meta description on purpose, and `robots.txt` disallows those paths too. Running Lighthouse SEO against one of them reports "Page is blocked from indexing" and "Document does not have a meta description"; that is the correct state, not a defect, and removing `noindex` is a regression. Audit `/`, `/en/` or a product page instead (`scripts/lighthouse-check.mjs` does exactly that on the packaged artifact). The inlined stylesheet's `@font-face` blocks also show up as "unused CSS" in coverage-based audits — inlined `data:` fonts + `font-display: optional`; regular pages have no unused external preloads, blog external fonts are preloaded; diagnostic not scored.
- **Blog pages inline a filtered copy of the stylesheet.** The full sheet is ~70 KB minified and a blog page matches about a fifth of it, so inlining it whole put 12–14 KiB gzipped of dead CSS in every blog page and Lighthouse reported it as "unused CSS". `scripts/subset-blog-css.mjs` writes `public/blog.min.css` from the same `public/styles.css` (single source, no hand copy): the class list comes from rendering the real blog pages in every locale, `test/blog.test.js` fails if a rule the page uses is missing from the subset, and `inlineBlogStyles()` falls back to the full sheet when the file is absent. The subset script renders with a fixture sponsor configuration unconditionally, so sponsor-card classes are captured even when the build environment has none configured — without it the guide served unstyled card markup while product pages on the full sheet looked right. Regenerate with `npm run build`; never hand-edit `blog.min.css`.
- **Device-language negotiation is scoped to `/` and `/product/<slug>`, and never reaches a bot.** (Supersedes the earlier blanket "no browser-language redirect" rule; owner request 2026-12-09.) A human browser navigation to an unprefixed homepage or product URL is answered in the device's default language — the first `Accept-Language` tag: a shipped non-vi locale goes to its prefixed route, a device language the shop does not ship (`pt-BR`, `ko-KR`, …) goes to English, and Vietnamese, a missing header or `*` stay on the unprefixed page. It runs at the edge first (`languagePathRedirect` in `cloudflare/origin-balancer/worker.js`, before the edge-cache lookup, so a cached Vietnamese page is never served to an English device) and again at the origin (`languageRedirectFor` in `src/app.js`) for hosts reached directly; both answer `302` + `Vary: Accept-Language` + `no-store`, never a permanent 308 a browser would pin to a stale device language. The protections that make this safe where the old version was not: bot/audit user-agents (Googlebot, Lighthouse, PageSpeed, …) are excluded so the Vietnamese page at the unprefixed URL remains what gets indexed and audited, every redirect target is a registered 200 route (`/en/product/<slug>` exists like every other locale's — the original incident redirected into a 404 `/en/` that did not exist), and a locale-prefixed URL always wins and is never rewritten. Blog pages keep the older stored-choice rule (`public/lang-detect.js` follows only `sonvudev_lang`, never `navigator.language`), and legal pages keep answering Vietnamese unprefixed. `test/blog.test.js` covers the blog cases; `test/origin-balancer.test.js` and `test/language-negotiation.test.js` hold the negotiation matrix.
- **Localized chrome links must have a matching localized route and server-rendered copy.** `headerNav()`/`footerLinks()` prefix every internal link with the page's locale, so a page that is linked from a localized footer has to exist under `/<lang>/…`: `/en/lookup` used to 404 because only `/lookup` was registered. A localized static page also has to be in **both** `STATIC_PAGES` and `STATIC_META` in `src/pages.js`, otherwise `localizeStaticHtml()` skips it and the server sends Vietnamese bytes for i18n.js to replace after load (layout shift plus a translated URL with untranslated HTML). Product-page footers take the locale as an explicit argument — never infer it from the copy object. Kept by `test/static-localized.test.js` and `test/footer-contact-i18n.test.js`.
- **Repo ↔ live parity.** Product data/copy lives in two places: `data/products.json`
  (repo) and Supabase (live). On `main` the `sync-catalog` CI job now applies the
  repo catalogue automatically, verifies price parity (`npm run catalog:parity`)
  and purges the edge so pages and `/merchant-feed.tsv` stop serving old prices.
  Locally you can still dry-run with `npm run ops:catalog`; see §7.6.
- **A metric that is not measured is `null`, not `0`.** `scripts/metrics.mjs` used to coerce a missing value to `0`, which reported a perfect escape rate and an instant lead time on a project that had measured neither. A `null` is skipped in the baseline comparison and printed as "chua do duoc". Never reintroduce `?? 0` for a measurement.
- **CSP `font-src 'self' data:`.** `src/app.js` emits `font-src 'self' data:` because `public/styles.css` uses inlined `@font-face src:data:font/woff2` plus self-hosted `/fonts/*.woff2`. `data:` applies to `font-src` only; `script-src` still uses a fresh per-response nonce and never `unsafe-inline`. Do not remove `data:` or return to `font-src 'self'` only; browser blocks inlined fonts with `Loading the font 'data:font/woff2;base64,...' violates Content Security Policy directive: font-src 'self'`. Production `/free` response check: `font-src 'self' data:`. `Permissions-Policy` is exactly `camera=(), microphone=(), geolocation=()`; do not add `attribution-reporting`, `private-aggregation`, `join-ad-interest-group`, `run-ad-auction`, `browsing-topics`. `frame-src https://www.youtube-nocookie.com https://www.youtube.com` exists only for the blog guide-video facade (`public/blog-video.js` swaps the self-hosted thumbnail for the embed iframe after an explicit click; the served HTML contains no third-party iframe and no-JS keeps the plain YouTube link). Two further hosts exist only while `GOOGLE_REVIEWS_MERCHANT_ID` is set (owner decision 2026-12-09, `docs/CHANGE-PLAN-2026-12-09-GCR-OPTIN.md`): `script-src https://apis.google.com` and `frame-src`/`connect-src https://www.google.com` for the Customer Reviews opt-in — `public/gcr-optin.js` loads platform.js only after a paid PayPal confirmation, and with the env unset neither host appears in the header. Check Cloudflare/edge adds nothing. **CSP keeps a fresh per-response nonce in `script-src`, never `unsafe-inline`.** When Bot Management's JavaScript Detections are on, Cloudflare injects an inline loader into HTML; its hash embeds the ray id, so it cannot be allowlisted. Cloudflare parses the nonce from the CSP response header and stamps it onto the injected script. `test/ai-discovery.test.js` fails without the nonce or if it repeats across responses. Do not add inline `<script>` to a template and do not disable the nonce to "simplify" the header. Since 2026-11-20 JSD is off at the zone (`bot_management.enable_js=false`), so public HTML is not injected and stays Brotli-compressible; the nonce remains as defence in depth for any response where Cloudflare still injects.

## 7.6. Repo ↔ live parity — product data and copy must match

`data/products.json` is the version-controlled source of truth for the catalogue.
When `SUPABASE_URL` is configured (production), the storefront reads its catalogue
from Supabase, so **editing `data/products.json` alone does not change what buyers,
Google and Merchant Center see**. A claim cleaned in the repo that is still live is
a live policy violation with a green repo behind it.

Whenever a change touches product/catalog/content — copy, SEO fields, badges,
prices, features, requirements, images — you MUST:

1. Edit the source of truth: `data/products.json` (and the locale assets). Never
   hand-edit Supabase or the admin panel first; the repo stays the authority.
2. Locally run `npm run ops:catalog` (dry-run) and read the diff it prints.
3. On `main`, the `sync-catalog` CI job (in `checks.yml`) does the apply, the parity
   gate and the purge for you. It reads the **current** `ADMIN_API_TOKEN` from
   Render — not the GitHub secret, which goes stale after the monthly rotation —
   and fails loudly if that read fails. `deployed-site` waits for this job before
   running `seo:check`.
4. Verify the live result matches the repo, field for field:
   - `GET /api/products` — badge/shortDescription/seoDescription/features/version/price.
   - The rendered product page and `/merchant-feed.tsv`.
   - `npm run catalog:parity` compares every active product's price between the
     repo and `/api/products` and fails on a mismatch or missing live product.
   If any field differs, do not stop — resolve it or write down exactly what
   diverges and why, in the change-plan.
5. If the change is not product data (stylesheet, routes, infra), say
   "n/a (no catalog change)" in the change-plan; do not silently skip this step.

The GMC audit of 2026-11-14 found the live homepage still showing
"giảm 33% cho 100 khách đầu tiên" after the repo had been cleaned — the sync step
had never been run. Treat "repo green, live stale" as a red build.

## 7.7. Environment sync across Render, Fly and GCP

The shop runs the same code on three origins. Render is the **source of truth** for
environment values in every automated path; a local `.env` is only the source for a
manual sync. A key that exists on Render and not on Fly/GCP is the failure this
section exists to prevent: the sponsor banner rendered on Render and disappeared
from the public site whenever the Worker picked another origin.

```powershell
npm run env:check        # read-only diff from Render; writes .cache/env-sync.json
npm run env:sync:auto    # check, then write only when a diff exists (build+tests first)
npm run render:sync      # manual dry run from .env, presence-first, add-only
npm run render:sync:apply
npm run hooks:install    # git config core.hooksPath .githooks
```

Policy:

- A missing key is **added** to every reachable host.
- In `--from-render` mode every key that differs is **updated** on Fly/GCP,
  including rotation-owned tokens (`ADMIN_API_TOKEN`, PayPal, R2, Supabase
  service role, Resend, IndexNow). The rotation scripts write the new token to
  Render first; the workflow carries it to the other origins, so a rotation
  never requires a code edit. A host that a rotation script already updated is
  a no-op.
- A manual `.env` run is **add-only**. A stale local value must not replace an
  existing host value, especially a freshly rotated token. An operator who
  deliberately changed one locally opts in per key: `--push-different=KEY` or
  `RENDER_SYNC_PUSH_DIFFERENT=KEY`.
- Fly never returns secret values. Its presence and digests come from
  `GET https://api.machines.dev/v1/apps/<app>/secrets` (GraphQL `app.secrets`
  returned only one of 59 secrets). The cache stores a SHA-256 of the source
  value plus Fly's digest, never a secret value. A key with no fingerprint yet is
  written once from the trusted source and then fingerprinted; the cache is an
  optimization, not the source of truth, so a cache eviction cannot hide a
  rotated token. Writing secrets is not enough on this app: `setSecrets` stores
  them, but a Machine keeps the secret snapshot it booted with even across
  `/restart`. The sync posts each running Machine's own config back after the
  write, which is what makes flyd inject the current values.
- A host whose credentials or connection are unavailable is **skipped with a
  reason**, never treated as empty. `--check` reports it and the sync writes
  nothing there.
- The script prints key names and actions only. No value is printed, cached or
  mailed.
- Cloudflare caches rendered HTML for a day per URL, so after an environment
  change purge the edge (or wait for TTL) before judging the public page.

Automation: `.github/workflows/env-sync.yml` runs every 15 minutes, on demand,
and as a reusable `workflow_call`. It reads `FLY_API_TOKEN` from Render, keeps
Fly fingerprints in `.cache` (never values), and runs with
`ENV_SYNC_CACHE_TTL_SECONDS=0` so a Render change propagates on the next run
without any manual step. `.githooks/pre-push` runs the same sync before a push;
opt out for one push with `SVD_SKIP_ENV_SYNC=1`. A failed hook warns and does
not block the push — the scheduled workflow is the enforcement.

Rotations that are already scheduled: `rotate-admin-token.yml` runs monthly at
02:00 UTC on day 1 and writes `ADMIN_API_TOKEN` to Render, Fly and GCP with a
verified rollback; `fly-token-rotate.yml` runs monthly at 05:00 UTC on day 1 and
writes the new Fly deploy token to Render. Both call `env-sync.yml` after
finishing, and the 15-minute schedule is the safety net for any origin a
rotation path missed or any value changed directly on Render.

### GCP credentials

The GCP origin is reached over SSH; no GCP credential is stored in the repo.
GitHub already holds `GCP_SSH_KEY`, `GCP_VM_IP`, `GCP_VM_USER` for `deploy-gcp`
(reuse them). To reproduce them locally or rotate:

1. `gcloud compute instances list --filter="name=sonvudev-store"` — read the
   external IP and zone (`us-central1-a`). The VM user is `vutrungson94` (the
   checkout lives in `/home/vutrungson94/sonvudev-store`).
2. `ssh-keygen -t ed25519 -f ~/.ssh/sonvudev_gcp -N ""`.
3. Append the `.pub` to the VM: `gcloud compute ssh sonvudev-store
   --zone us-central1-a --command "cat >> ~/.ssh/authorized_keys"` and paste the
   public key, or add it through the instance's SSH metadata.
4. Add the **private** key to GitHub: `gh secret set GCP_SSH_KEY <
   ~/.ssh/sonvudev_gcp`, then
   `gh secret set GCP_VM_IP --body 34.59.167.197` and
   `gh secret set GCP_VM_USER --body vutrungson94`. GitHub secrets are
   write-only: if the local private key is lost, generate a new pair and replace
   the secret, then replace the public key on the VM.
5. Optional overrides: `GCP_ENV_FILE` (default `/opt/sonvudev/.env`),
   `GCP_DEPLOY_SCRIPT` (default `/opt/sonvudev/deploy-latest.sh`) as GitHub
   secrets or in your local `.env`.
6. Local manual sync: put the same three values in `.env`, or set them for one
   shell only (the key may be multi-line and quoted). Never commit them. Verify
   the connection without changing anything:

   ```powershell
   $env:GCP_SSH_KEY = Get-Content $HOME\.ssh\sonvudev_gcp -Raw
   $env:GCP_VM_IP = "34.59.167.197"
   $env:GCP_VM_USER = "vutrungson94"
   ssh -i $HOME\.ssh\sonvudev_gcp vutrungson94@34.59.167.197 "sudo test -f /opt/sonvudev/.env && echo ok"
   npm run env:check
   ```

   The account needs sudo for that file and for `deploy-latest.sh`; the CI job
   already relies on it. If the sudoers entry is limited to the deploy script,
   extend it for the env file or run the sync from CI only.

Local key status (2026-12-07): the dev machine holds `~/.ssh/sonvudev_gcp`
(generated that day) whose public key is registered in the instance metadata
`ssh-keys` for user `vutrungson94` — in the console the key line ends
`vutrungson94@example.com` (only the part before `@` is the username; a bare
comment becomes the username and SSH is refused). Container data note: the GCP
container runs with **no volume mounts**, so `data/outbox` inside it is
container-layer storage wiped whenever the container is recreated — Supabase
is the only durable store for orders/leads; never plan on recovering an
outbox file after a deploy.

Then run `npm run env:check`; `hosts=render,fly,gcp` in its first line means all
three were read. The VM's port 80 is open only to Cloudflare's ranges, so
`http://gcp.sonvudev.com` is not a local verification URL. Check GCP through the
public Worker instead: request a product path until `X-SVD-Origin:
gcp.sonvudev.com` comes back, then assert the env-gated AdSense unit renders (ADR-0004); the first-party sponsor banner renders only when `SPONSORS_JSON` is configured. Direct SSH on port
22 is available; if it times out, use the workflow or add a temporary firewall
rule for your IP. See `docs/THIRD-ORIGIN-GCP.md` for the VM topology.

## 8. Post-release

- Watch `checks.yml` — specifically the `deployed-site` job, which now polls `/api/health` for the commit sha before auditing.
- If the deploy is red:
  1. `git revert <released-sha>` — preferred — `git revert` is non-destructive and leaves a clear history.
  2. Do not cherry-pick partial fixes into the live branch while the health check is failing.
  3. Write a postmortem in `postmortems/YYYY-MM-DD-<slug>.json`.

## 9. Emergency changes

If something is actively burning:

- Revert to last green on `main` with `git revert` rather than patching forward under pressure.
- Apply the emergency fix only if revert is impossible or makes it worse. Emergency fixes still get a full postmortem and a gate-run in the same session.

---

This file is the source of truth for "how do we ship here". If it is being violated in practice, either fix the practice or update this file — never ignore it silently.
