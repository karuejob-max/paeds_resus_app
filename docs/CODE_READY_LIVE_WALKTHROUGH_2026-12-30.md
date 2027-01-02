# Code Ready live walkthrough evidence — 30 December 2026

Authenticated My Browser walkthrough of the live account. No payment, enrolment, upload, certificate download, Calendar action, or production write was performed.

## Live pages inspected

- `/code-ready/home`
  - Showed: “KES 1,000 more opens: Join your team and start BLS.”
  - M-Pesa amount displayed: `1000`.
  - Progress: Team, BLS, ACLS, Simulations, Hands-on day, ResusPass.
  - Payment copy: “Pay any amount from KES 1,000 to KES 15,000.”
- `/code-ready/team`
  - Showed: “You have paid KES 0. KES 15,000 to go.”
  - Showed: “Your AHA ACLS card is included.”
  - Showed: “Drop the card and pay KES 7,000 in total.”
  - Showed: 0 colleagues joined and 0 colleagues paid KES 3,000.
- `/code-ready/aha-proof`
  - Showed AHA pre-work instructions and 70% pass mark.
  - Showed: “Recorded score: 85% · evidence on file.”
- `/resuspass`
  - BLS current until 17 September 2028.
  - ACLS current until 16 September 2028.
  - BLS and ACLS phases 1–3 shown as passed.
  - Page explicitly says ResusPass is not an AHA card.
- `/my-cpd`
  - CPD points recorded: 33.2.
  - Verified sessions attended: 22.
  - Facility: Consolata Hospital Mathari.
  - Department: Paediatrics and Child Health: Paediatric Ward.

## Code evidence explaining the conflict

- `server/routers/code-ready.ts` builds a `legacy` object when `codeReadyEnrollments.movedAt` exists.
- `client/src/pages/CodeReadyHome.tsx` uses the newer payment card and only uses `data.legacy` when the API exposes it.
- `client/src/pages/CodeReadyTeam.tsx` renders a separate `LegacyCard` and its KES 15,000 / KES 7,000 copy when `data.legacy` exists.
- `server/lib/code-ready-checkout.ts` supports legacy payment ranges through `movedPayment()` and blocks unswitched active NERP/IERP learners.
- Existing tests cover NERP/IERP migration, card choice, carried money, direct payment, and some grandfathering. The live surfaces still expose conflicting states for the inspected account.
- Direct BLS/ACLS course access, external completion evidence, admin/free access, transferred IERP/NERP access, and legacy card agreements are all plausible sources of a learner having course evidence without the same Code Ready payment state.

## Daraja/M-Pesa configuration finding

The Code Ready payment implementation uses the runtime Render environment through:

- `MPESA_SHORTCODE`, then `MPESA_PAYBILL`, then `DARAJA_SHORTCODE` for the business shortcode.
- `MPESA_PASSKEY`, then `DARAJA_PASSKEY` for the passkey.
- `MPESA_ACCOUNT` for the account reference, defaulting only if unset.
- `MPESA_ENVIRONMENT` / `MPESA_ENV` for sandbox or production.

The unrelated Paybill/account values mentioned in prior communication must not be substituted into Code Ready. The live Code Ready Daraja configuration in Render remains the source of truth and was not changed.
