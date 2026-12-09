# Change plan — honest review solicitation + refund-evidence wording (2026-12-09)

Baseline at `f828d6b7`: CI `checks` run 48298718724 success; lint/audit/case/
workflow PASS re-run on the untouched tree before editing.

Context: the owner forwarded two external proposals — (a) add stars/reviews
with a ready-made JSON-LD sample and discount-for-review emails, (b) fold
refund fraud protection into policy, licensing and process. Both were checked
against the shipped code and ADR-0003 before anything was adopted.

```yaml
task: "Invite honest (ungated) feedback in the paid and nurture emails, and state the refund evidence/log step explicitly in every locale — without fabricated reviews, star schema, discount codes, or a licensing rebuild"

scope:
  - file: src/notify.js
    region: "paid template gains an ungated feedback block pointing at the existing order-page review form; nurture step 1 gains one honest-feedback line for both outcomes"
  - file: public/refund.html
    region: "legal.refund.p4b/p5b Vietnamese defaults: screenshot-or-log evidence, remote support optional with self-sent evidence as equivalent"
  - file: public/i18n.js
    region: "same p4b/p5b update in the vi and en dictionaries"
  - file: public/locales/vi.json, en.json, de.json, es.json, fr.json, ja.json, zh-CN.json
    region: "same p4b/p5b update per locale (p4b replaced, p5b appended)"
  - file: test/nurture.test.js
    region: "step-1 assertion for the feedback line"
  - file: test/notify-resend.test.js
    region: "paid-mail assertions: feedback block present, no discount code invented"
  - file: docs/REVIEW-REFUND-OPS-2026-12-09.md
    region: "decision record: why no AggregateRating/sample reviews/coupon/licensing now, low-review handling, refund layers as shipped"

why: |
  Reviews already exist as verified-purchase prose attached to orders
  (src/reviews.js, form on the order page, printed on product pages); ADR-0003
  forbids self-collected AggregateRating and the sample schema carries invented
  reviewers, dates, a 4.9/14 aggregate and a wrong price (299000 vs the real
  249000). The missing piece is solicitation: no email ever asks for feedback.
  The refund policy already matches the proposal's legal layer (30 days,
  defect-unfixable-in-7-days, exclusions, mandatory checkout consent); its
  process text only said "screenshot if you have one" and never mentioned logs
  or optional remote checks.

invariants_checked:
  reviews: "ADR-0003 stands — no AggregateRating/ratingValue/reviewCount/bestRating anywhere; no review gating (every buyer sees the same form; invitations never branch on satisfaction); no incentive tied to a review"
  refund: "30-day window, 7-day fix attempt, GMC returnMethod/merchantReturnDays unchanged; checkout consent text unchanged (already policy-referencing); no new promises (no SLA shortening, no mandatory remote access)"
  licensing: "deferred — see ops doc; shipped mitigations are the policy, the mandatory consent, revocable short-lived download links and the free edition"

tests:
  existing: "review, refund, merchant-policy, nurture, notify-resend — green at baseline (CI)"
  added: "assertions in nurture step-1 and paid-mail tests"
  changed: "none"

risk:
  wrong_behavior: "feedback invitation reads as review gating or a discount promise"
  detection: "tests assert the exact ungated wording and the absence of any code/discount text; manual read of both languages"
```

verified:
  - cmd: "npm test + npm run build on the changed tree"
    result: "PASS — 986 tests, 151 files; lint/audit/case/workflow PASS; build PASS (276 deploy files)"
  - cmd: "live checks after deploy"
    result: "refund page carries the log/evidence wording; GMC CAD category and PC Cleanup Free verified live in the same session (feed 5299/CAD path, /free?product=pc-cleanup-free guide without the USB fallback)"
