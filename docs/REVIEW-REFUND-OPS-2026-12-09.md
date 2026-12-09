# Reviews, stars and refund protection — decisions (2026-12-09)

Owner decision record after reviewing two external proposals. What shipped,
what was deliberately not shipped, and why.

## Stars and reviews

**Shipped already (before this change):** verified-purchase prose reviews.
Only a buyer whose order was paid *and* fulfilled can write one, through the
form on their order page (`POST /api/reviews`, `src/reviews.js`); approved
reviews print on the product page. The form is open to every fulfilled buyer
with no satisfaction branching.

**Added now:** solicitation. The paid confirmation email points buyers to
that form after a few days of use, and nurture step 1 (+2 days, free-tool
leads) invites one honest reply line about the experience on their machine —
good or bad, the same invitation to everyone. Support stays a parallel path
(reply to any mail), never a detour that replaces the public form.

**Not shipped, deliberately:**

- The sample JSON-LD with two named reviewers, dates, `4.9`/`14` aggregate.
  Those reviews do not exist; publishing them is fabrication. The sample also
  carried a wrong price (299000 vs the shelf 249000) and a malformed
  availability URL. Nothing like it may be seeded.
- `AggregateRating` markup of any kind. ADR-0003 (re-confirmed in test
  `review.test.js` and `purchase-link-contract.test.js`): self-collected
  ratings are not eligible for rich results, and GSC will keep listing the
  missing-field notice as optional. The eligible paths to visible stars are
  third-party review providers or Google Customer Reviews (already wired
  env-gated for the store rating in ads) — a GMC product-ratings feed becomes
  worthwhile only with real review volume feeding it.
- Discount-for-review (`THANKYOU20` style). There is no coupon engine to
  honour it, and an incentive conditioned on a review is exactly what GMC
  misrepresentation checks look for. The same goes for feedback routing
  (happy → public form, unhappy → private support): that is review gating.
  Low feedback stays visible and answerable; it is never filtered out.

**Handling a low review:** reply to the buyer from the order record, fix the
fault, ship a new version (normal publish flow), then tell them what changed.
Reviews are immutable once written (one per product per order), so an updated
experience is a new sentence from the buyer, never an edit by the shop.

## Refund abuse

Assessment against the proposal's three layers:

1. **Conditional-refund policy — already shipped, now worded tighter.**
   `/refund` grants refunds within 30 days for a defect that cannot be fixed
   within 7 days (a buyer-protective term the proposal's 48–72h would weaken),
   for wrong-description deliveries and billing errors; it excludes
   change-of-mind after normal use, wrong purchases, requirement failures the
   buyer was warned about, and sharing/resale. Checkout already requires the
   policy checkbox (`cart.agree` in every locale). This change adds the
   evidence step explicitly: screenshot *or log file* (or a description of the
   message when the app will not start), and optional remote checks using a
   tool the buyer chooses — self-sent evidence counts the same, so support is
   an offer, never a toll booth for a refund.
2. **License keys / HWID / online revocation — deferred.** No product ships
   with activation today, and retrofitting key checks into Avalonia apps,
   PowerShell tools and a VBA macro is a rebuild of every installer plus a
   permanent support surface (false-positive lockouts cost more trust than
   casual piracy at current volume). Current mitigations: short-lived
   signed download links tied to the order, revoked when the order is
   refunded (the `refunded` mail says so), the mandatory consent, and the
   free PC Cleanup edition / demo guides that remove most "bought the wrong
   thing" cases before payment. Revisit triggers: the first chargeback, or
   paid volume where a single shared zip visibly circulates. A VBA project
   password for the SolidWorks `.swp` remains an optional manual step at the
   owner's next recompile; it does not stop use, only inspection.
3. **Evidence-first process — shipped as wording above.** A refund request
   without any artefact of a fault cannot meet the policy's own defect
   condition; a genuine fault produces a screenshot or a log within minutes.
   Remote access is offered, never required, and never via a named
   third-party tool.
