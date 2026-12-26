# Code Ready Community MVP — Requirement-to-Test Evidence Matrix

**Status:** Legacy public page is live. The authorised no-payment pilot registered and verified successfully; Calendar invitation delivery remains unverified.

**Repository:** `/tmp/paeds_resus_app_assessment`

**Migration boundary:** Migration 0239 is additive and idempotent. It has been rehearsed only against disposable MariaDB. It has not been applied to production.

## Evidence matrix

| Requirement | Status | Evidence |
|---|---|---|
| Mandatory email on public registration | PASS | `server/routers/community.ts`; `client/src/pages/CodeReadyCommunity.tsx`; focused API tests |
| Email verification challenge creation | PASS | `server/community-option-b.ts`; `server/routers/community.ts`; `server/community-option-b.test.ts` |
| Verification-token expiry and single use | PASS | Option B unit tests and challenge state transitions |
| Protected email identity storage | PASS | AES-GCM token protection, HMAC lookup values, immutable identity tables |
| Historical email identity versions | PASS | `codeReadyCommunityEmailIdentities` and identity-event schema; focused tests |
| Durable verification email outbox | PASS | `server/community-email-outbox.ts`; unique challenge outbox key; worker scheduling |
| Verification email retry state | PASS | Outbox lease/state implementation and focused tests |
| Server-controlled session-to-Calendar mapping | PASS | Mapping table, authenticated mapping routes, expected date/time and Meet-code verification |
| Authoritative Calendar event readback | PASS | `server/community-calendar-worker.ts`; event identity/readback logic |
| Session-specific invitation delivery | PASS | `codeReadyCommunityCalendarInvitations`; invitation runner |
| Duplicate attendee/invitation protection | PASS | Delivery-generation key, provider operation key, idempotent attendee handling |
| Ambiguous provider outcomes cannot auto-retry | PASS | `unknown` provider outcome plus `blocked_manual_review` delivery state |
| Lease expiry cannot bypass manual review | PASS | Runner state-transition rules and focused tests |
| External side-effect race recording | PASS | Late-success outcome enums and provider side-effect journal |
| Separate attendance from invitation state | PASS | Existing attendance model remains independent of Calendar delivery state |
| Distinct approved session titles and briefs | PASS | Server-owned 15-session manifest and activation readiness checks |
| Server-owned learning objectives | PASS | `learningObjectives` session field, preparation path and readiness validation |
| Kenya 47-county registration selector | PASS | `shared/kenya-counties.ts`, public selector and server-side validation |
| Explicit international participant path | PASS | `locationType` and `country` validation and registration persistence |
| Attendance-gated downloadable certificate | PASS (code-validated) | `adminIssueAttendanceCertificates`, community certificate ledger and private download route |
| Platform CPD points distinct from AHA certification | PASS (code-validated) | Configurable platform CPD value and certificate/email wording |
| Certificate issuance idempotency | PASS (code-validated) | Unique registration certificate key and skip-existing logic |
| Certificate email failure preserves issuance | PASS (implementation) | Certificate row is created before email result; `emailedAt` is only set on success |
| Admin invitation monitoring | PASS | `client/src/pages/AdminCodeReadyCommunity.tsx` and admin router procedures |
| Retry of safe retryable failures | PASS | Admin retry route and runner state transitions |
| Manual resolution of ambiguous delivery | PASS | Admin manual-review route and audit path |
| Public Meet link not exposed immediately after registration | PASS | Public page now shows verification-pending state rather than immediate Meet access |
| Google Calendar provider implementation | PASS | Real `googleapis` provider; disabled unless explicitly configured |
| Calendar/Meet guest-list visibility control | BLOCKED | Must be verified separately through authenticated Google configuration; worker never sets `guestsCanSeeOtherGuests=false` |
| Automatic Meet admission for registered external participants | PASS | Disposable event `nuj-buwe-cxt`: invited `paedsresus254@gmail.com` entered directly with `Join anyway`; uninvited `masterskitchenacademy@gmail.com` received `Ask to join` and remained at “Please wait until a meeting host brings you into the call” |
| Google organiser account and Meet edition feasibility | PASS (scoped) | Authenticated organiser `karuejob@gmail.com` confirmed as personal Gmail; disposable Calendar/Meet event operated successfully. Workspace Trusted/Restricted controls and Calendar API permissions remain unverified |
| Disposable migration application | PASS | MariaDB rehearsal: first application succeeded |
| Disposable migration idempotency | PASS | MariaDB rehearsal: second application succeeded |
| Legacy registration preservation | PASS | MariaDB rehearsal preserved one seeded legacy registration |
| Option B table creation | PASS | MariaDB rehearsal found all seven required tables |
| Registration column additions | PASS | MariaDB rehearsal found all four required columns |
| Delivery uniqueness constraint | PASS | MariaDB rehearsal verified `(registrationId, deliveryGeneration)` unique index |
| Verification outbox uniqueness constraint | PASS | MariaDB rehearsal verified challenge uniqueness index |
| Provider operation uniqueness constraint | PASS | MariaDB rehearsal verified operation-key uniqueness index |
| Production migration 0239 | PASS | Applied through authenticated Render service SSH with `pnpm run db:apply-0239`; read-only verifier confirmed certificate table, session learning objectives, registration location fields and five certificate indexes |
| Production Calendar mapping | BLOCKED | Pilot verification queued delivery, but no provider acceptance or Calendar readback was captured |
| Production invitation delivery | BLOCKED | Verification email succeeded; session invitation was not observed in the pilot Gmail account |
| Production public page/deployment | PASS | Public page and 15 sessions are live; PRs #1822, #1823, #1824 and #1825 passed protected CI where applicable |
| Unified participant profiles and migration 0238 | OUT OF SCOPE | Explicitly excluded from this MVP increment |
| Gate 3, Gate 4, and Gate 5 | OUT OF SCOPE | Explicitly excluded from this MVP increment |

## Validation record

- TypeScript check: PASS.
- Protected CI gate: PASS.
- Production build and server bundle: PASS.
- Focused Option B and activation tests: PASS.
- Scheduler tests: PASS.
- Public API surface test: PASS.
- Migration JavaScript syntax check: PASS.
- `git diff --check`: PASS.
- Certificate increment TypeScript validation: PASS.
- Certificate/community focused tests: 15/15 PASS.
- Canonical 0239 migration syntax and duplicate-number reconciliation: PASS.
- Certificate policy tests: PASS.
- Disposable MariaDB migration rehearsal: PASS — legacy registration preserved, certificate table and five indexes verified, session learning-objectives/location fields verified, and second application idempotent.
- Disposable MariaDB cleanup: PASS.
- Production migration 0239 execution: PASS — Render SSH command completed successfully.
- Production migration 0239 verification: PASS — certificate table, `learningObjectives`, `locationType`, `country`, five certificate indexes and current legacy registration count `1` verified.

### Increment 0 browser evidence — 25 December 2026

- Organiser: `karuejob@gmail.com` (personal Gmail account).
- Disposable event: `Code Ready Increment 0 Admission Test - DELETE`, Meet code `nuj-buwe-cxt`.
- Invited account: `paedsresus254@gmail.com`; Meet displayed that identity and allowed direct entry through `Join anyway`; the call reported “You have joined the call.” **PASS.**
- Uninvited account: `masterskitchenacademy@gmail.com`; Meet displayed `Ask to join`, then “Please wait until a meeting host brings you into the call.” It did not enter automatically. **PASS.**
- Meet’s post-leave safety message stated: “No one can join a meeting unless invited or admitted by the host.”
- The organiser account was the only tested host/admission authority. No claim is made about a second host or Workspace administrator controls.
- Disposable event deletion: **PASS**. Calendar showed “Event deleted” and the event disappeared from the organiser’s week view. No production Code Ready event was changed.
- Temporary synthetic-account credential artifact: securely deleted; it was not used for this test.

### Production release evidence — 26 December 2026

- Protected PR #1830: merged after `CI/gate` passed.
- Production merge commit: `dc52c5eaee823fe4c78de76c87b779d9df961707`.
- Render deploy `dep-dcnvacp5efls73e7tjfg` for service `paeds-resus-sg`: **LIVE**.
- Public community route returned HTTP 200 after deployment.
- No Render cron job or dedicated migration runner exists in the confirmed workspace; migration 0239 was executed through the authenticated Render service SSH path.
- Migration 0239: **PASS / APPLIED AND VERIFIED**.
- Migration 0238: **OUT OF SCOPE / NOT APPLIED**.

### Production pilot evidence — 26 December 2026

- Pilot registration: confirmation ID `1`, session 28 December 2026 BLS readiness, Nairobi county, no payment.
- Registration UX: PASS. Session selection, mobile form reveal, county entry, cadre selection, and KMHFL facility lookup were exercised.
- Verification email receipt: PASS. The email was delivered to `paedsresus254@gmail.com`.
- Original verification link: FAIL. Its provider-tracked destination pointed to `localhost:3000`.
- Verification route: PASS after PR #1824. The live route consumed the single-use token and displayed “Email verified successfully.”
- Future verification-link generation: fixed by PR #1825 to use configured `APP_BASE_URL`; the deployment is live as `dep-dcnov3m1egvs73an7sh0`.
- Calendar invitation: UNVERIFIED. No invitation email, provider acceptance, Calendar readback, or participant join link was captured for registration `1`.

## Launch decision

**GO for the live public legacy page and the bounded no-payment pilot. NO-GO for claiming automatic Calendar/Meet access.** Increment 0 is **PASS for the tested personal-Gmail disposable event**: invited direct entry and uninvited host-controlled admission were demonstrated. Production Calendar delivery and 15-meeting guest-list verification remain outstanding.

The next controlled evidence step is production-readiness review: verify the 15 production meetings’ guest-list/admission configuration and API authorization separately, then obtain explicit approval for any production migration, mapping, invitation, deployment, or publication operation.
