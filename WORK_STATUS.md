# Work status

## 2026-11-17 — PR 1: executive report print and neutral naming

Implemented the first delivery slice from `InstitutionalExecutiveReportImplementationSpecification.md`: neutral institutional report naming replaces the nursing-only page title and CSV filename; the printed report includes a Paeds Resus letterhead, institution, scope, period, and EAT label; workspace header, institution switcher, navigation, and shell chrome are hidden when printing; A4 print margins and print-only report styling were added; and the report footer includes an explicit administrative-signals disclaimer. Merged in PR #1263 at `8a46b1ed` after CI/gate passed.

## 2026-11-17 — PR 2: institution snapshot v2 department array

Added a pure server-side department aggregation helper for institution-scope snapshots. Persisted canonical department rows with active staff, Life Support evidence, credential renewal/expiry evidence, CPD activity, QI backlog, source states, and small-group caution flags. Unassigned or unmappable staff and records are excluded from department rows while the existing roster limitations disclose the unassigned count. The department scorecard is rendered in the report and included in CSV export without individual names, composite ranks, or competence claims. Added focused tests for no departments, one department, tiny/zero-staff groups, unavailable sources, and unassigned staff. Merged in PR #1264 at `d9ec5d22` after CI/gate passed.

## 2026-11-17 — PR 3: deterministic executive findings

Added a pure `buildExecutiveFindings` engine over stored snapshot-v2 department numbers. It emits traceable headline, needs-support, doing-well, decision, and safe-comparison findings with rule IDs and numerator/denominator metadata. Small groups are excluded from strongest-department calls; ties are preserved; no composite rank or score is generated. The report detail response exposes server-owned findings and the institution report renders the executive blocks with rule IDs. Added 15 focused tests covering empty, tiny, zero-staff, unavailable metrics, ties, and missing history. Merged in PR #1265 at `ad63d924` after CI/gate passed.

## 2026-11-20 — PR 4: annual preserved periods

Added annual calendar-year report support across the server period contract, Drizzle enum, Reports & Insights, and the Home executive selector. Annual snapshots use 1 January–31 December EAT bounds, preserve existing immutability and scope identity, and disclose roster/credential point-in-time semantics. Added idempotent migration `0195`. Merged in PR #1274 at `b2c5c65e` after CI/gate passed; focused report boundary tests and TypeScript passed.

## 2026-11-20 — PR 5: scheduled closed-period generation

Added application-native scheduled generation for previous closed monthly, quarterly, and annual whole-institution periods at 06:30 EAT on the first day of each month. Generation reuses the immutable unique key, skips without inserting when required sources are unavailable, and stores automated reports with `generatedByUserId = NULL` rather than attributing them to a human. Added idempotent migration `0196`, deterministic rollover tests, and scheduler registration. Merged in PR #1275 at `e1ce1848` after CI/gate passed. Production migrations and authorised UI smoke testing remain open.

## 2026-12-05 — Intern terms wording, licence-on-rota reminders, AHA eCard dates

Intern offer wording now follows the internship year on the offer letter (current cohort started 1 July 2026). Added `db:report-intern-cohort` to flag commencement dates that differ, and a daily 07:25 EAT reminder to rota nurses without an uploaded licence. AHA BLS/ACLS/PALS/NRP submissions now require the eCard issue date; the valid-until date is derived as issue + 2 years (server-enforced) and drives renewal reminders; verifiers see a date-consistency check beside the dates.

## 2026-12-05 — Reviewer enters AHA eCard issue date (grandfathering)

Earlier AHA submissions without an issue date (for example eCard-only uploads) are grandfathered: the verifier enters the issue date shown on the eCard in the verify dialog, valid-until is recalculated (+2 years) for BLS/ACLS/PALS/NRP, and both are saved with the verification. No change for submissions that already have matching dates.

## 2026-12-05 — IERP: pay while the letter is under review

Submitting the intern profile now creates the IERP programme record automatically and scrolls to the payment box, so interns no longer have to find a second "Create programme record" step before they can pay. The "paused" button for unpaid interns now says "Pay KES 2,500 to start learning" instead of "review status", and the under-review banner says payment does not wait for verification.

## 2026-12-05 — IERP: one payment rule for every intern

Removed the August–November pay-later window (kept behind `IERP_DEFERRED_WINDOW_ENABLED = false`). The first confirmed instalment (from KES 2,500) opens cognitive learning and Phase 2 booking for every intern; the full fee is needed before Phase 3; the offer runs for the internship year on the placement letter. Updated enrolment page, intern profile hint, programme rules, llms.txt and its generator, and tests. Legal Terms of Use not edited (needs owner sign-off and a version bump).

## 2026-12-05 — IERP first-instalment reminders and December housekeeping script

Daily 07:40 EAT reminder (each person at most every 5 days) to active IERP interns with no first payment, linking to the payment box and saying verification need not finish first. `db:housekeeping-2026-12` (dry run by default, `--apply` to write): closes the two previous-cohort interns who paid outside the platform (payment not required, enrolment withdrawn, profile closed) and ends UTL duties whose shift date passed unanswered.

## 2026-12-05 — Standard prices: BLS 7,500, ACLS 17,500, PALS 18,000; Black November extended

Owner-confirmed: standard BLS KES 7,500, ACLS KES 17,500, PALS KES 18,000. Black November offer (BLS 5,500, ACLS 15,000) extended to 31 December 2026. Updated built-in defaults, public copy (cohort tier now equals standard), llms.txt and its generator, and tests. Live checkout reads the Pricing admin page: standard prices and the extended offer must be set there too.

## 2026-12-05 — Terms of Use 1.5.0: single IERP payment rule

IERP clause rewritten (first instalment from KES 2,500 opens access for every intern, no wait for letter verification, internship-year duration, full balance before Phase 3). Version bumped to 1.5.0 with a change summary; users will be asked to accept the updated terms. Full-text legal doc brought in line (it still described the pre-1.4.0 rule).

## 2026-12-05 — Legacy URL redirects (Search Console soft 404s)

Five old-site URLs that Google reports as soft 404s (/articles-1, /join-us, /ecg, an old devices resource, an old PALS article) now 301-redirect to the closest live page. After deploy, use "Validate fix" on the Soft 404 report in Search Console.
