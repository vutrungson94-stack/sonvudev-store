# Change plan — selective search-demand storage + monthly SEO demand report (2026-12-10)

Baseline at `5f89033e`: full suite green (1000 tests). The
`site_search_queries` migration was applied by the owner in the Supabase SQL
editor on 2026-12-10 (token in `.env` is empty, so `db:migrate:apply` cannot
run from this machine).

```yaml
task: "Store only product-relevant search queries (catalogue/guide vocabulary gate at ingest), and automate the monthly demand review (on-site queries matched to products + optional GSC export) as a workflow artifact for AI-assisted SEO iteration"

scope:
  - file: src/search-queries.mjs
    region: "buildLexicon(products, posts) pure builder (distinctive tokens from names/slugs + all copy tokens, diacritic-folded); isRelevantQuery (at least 2 lexicon hits, or 1 distinctive/long hit); recordSearchQuery gains a lexicon gate with a 5-minute catalogue cache, injectable for tests"
  - file: scripts/seo-queries-report.mjs
    region: "per-query best-matching product slug (token overlap against that product's own copy), last-30d vs prior-30d trend when history exists"
  - file: .github/workflows/seo-demand.yml
    region: "monthly (day 1, 03:00 UTC) + manual dispatch: read Supabase creds from Render, run the report, publish it as job summary + artifact"
  - file: test/search-queries.test.js
    region: "lexicon relevance unit cases; recording tests inject a fixture lexicon; API test uses a seed-relevant term and asserts an irrelevant term never lands in the outbox"

why: |
  Owner direction: free-tier storage is limited, so do not keep everything —
  keep only queries related to what SonVuDev sells, and use them to drive
  SEO automatically. The gate runs at ingest (rejected terms cost one
  in-memory check, zero rows), and relevance is measured against the live
  catalogue/guide vocabulary, so new products widen the net by themselves.
  The monthly workflow closes the loop without an LLM API key: deterministic
  aggregation + product matching produces the evidence, a human/AI review
  turns it into copy changes in the next session — no auto-published copy,
  no hallucinated claims.

invariants_checked:
  privacy: "gate rejects before storage; stored shape unchanged (q_norm/lang/results only); rate limit unchanged"
  runtime: "lexicon cache is 5-minute in-process; a catalogue read failure degrades to 'keep' only when the injected/loaded lexicon is empty (local dev), never blocks the beacon route signature (records, fails soft)"
  seo: "no page copy changes in this batch; the report is the input to the next copy pass"

tests:
  existing: "search-queries, mongo-backup, product-search suites"
  added: "relevance unit cases + irrelevant-drop assertion in the API test"
  changed: "recordSearchQuery tests pass a fixture lexicon (seed catalogue in tests has no VBA/SSD vocabulary)"

risk:
  wrong_behavior: "over-aggressive gate drops a genuinely useful phrasing (mitigated: 2-token rule + long/distinctive single-token rule; zero-result relevant queries are exactly what passes)"
  detection: "live probes after deploy: relevant term stored, irrelevant term absent from the report"
```

Out of scope deliberately: any LLM call (no key configured; the workflow
artifact is the review input), and auto-applying copy changes from the
schedule (human/AI review stays in the loop).
