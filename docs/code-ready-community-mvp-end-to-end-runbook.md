# Code Ready Community MVP — End-to-End Execution Runbook

**Date:** 26 December 2026

**Repository:** `/tmp/paeds_resus_app_assessment`

**Decision:** The legacy Code Ready Community is live and the authorised no-payment participant pilot reached successful production email verification. Calendar invitation delivery remains **UNVERIFIED**, so public marketing must wait for that provider boundary to pass.

## 1. Completed procedure

### 1.1 Application implementation

Completed and validated:

- Mandatory email on new public registration.
- Email verification challenge and single-use expiry flow.
- Immutable verified email identity history.
- AES-GCM protected verification-token outbox.
- Calendar mapping and mapping-version verification.
- Session-specific Calendar invitation delivery records.
- Provider side-effect journal.
- Duplicate-operation and duplicate-notification protections.
- Lease ownership, heartbeat, expiry, and recovery rules.
- `blocked_manual_review` state for ambiguous provider outcomes.
- Conditional completion after external provider calls.
- Admin invitation status, retry, and manual-review controls.
- Authenticated mapping creation and mapping verification routes.
- Scheduler integration for email and Calendar workers.
- Public registration UI with verification-pending state.

### 1.2 Disposable database validation

Migration 0239 was tested against an isolated disposable MariaDB instance:

1. Created a fresh disposable datadir and database.
2. Seeded one legacy community registration.
3. Applied migration 0239.
4. Applied migration 0239 a second time.
5. Verified the legacy registration remained intact.
6. Verified all seven Option B tables existed.
7. Verified all four registration columns existed.
8. Verified Calendar-delivery uniqueness.
9. Verified verification-outbox uniqueness.
10. Verified provider-operation uniqueness.
11. Stopped the disposable server and removed its datadir, socket, PID file, and logs.

Observed results:

```text
first migration: PASS
second migration/idempotency: PASS
legacy registration preservation: 1 retained
Option B tables: 7
registration columns: 4
delivery unique index: PASS
email outbox unique index: PASS
provider operation unique index: PASS
cleanup: PASS
```

### 1.3 Automated validation

- TypeScript: PASS.
- Protected CI: PASS.
- Production build: PASS.
- Server bundle: PASS.
- Focused Option B tests: PASS.
- Activation tests: PASS.
- Scheduler tests: PASS.
- Public API surface: PASS.
- Final focused test run: **32/32 PASS**.
- Migration JavaScript syntax: PASS.
- `git diff --check`: PASS.

## 2. Increment 0 Google feasibility evidence

The authenticated browser successfully accessed:

- Google Calendar as `karuejob@gmail.com`.
- Google Account as Job Karue / `karuejob@gmail.com`.
- Google Meet as the same account.

Increment 0 disposable test evidence:

- The organiser account is a personal `@gmail.com` account; no Google Workspace organisation or administrator policy was identified.
- Disposable event: `Code Ready Increment 0 Admission Test - DELETE`, Friday 25 December 2026, 9:00–10:00pm EAT, Meet code `nuj-buwe-cxt`.
- Invited account `paedsresus254@gmail.com` was explicitly selected in Meet. Meet displayed `Join anyway`; after selection it reported “You have joined the call.” **Invited direct entry: PASS.**
- Uninvited account `masterskitchenacademy@gmail.com` was explicitly selected in Meet. Meet displayed `Ask to join`; after selection it reported “Please wait until a meeting host brings you into the call.” It did not enter automatically. **Uninvited automatic entry prevention: PASS.**
- After leaving, Meet displayed: “No one can join a meeting unless invited or admitted by the host.”
- The organiser account was the only tested host/admission authority. The test does not establish Workspace Trusted/Restricted controls or Calendar API permissions.
- The disposable Calendar event was deleted after evidence capture. Calendar displayed “Event deleted” and the event disappeared from the organiser’s week view.
- No production Code Ready event was opened, edited, or mutated. No real participant was invited.

**Increment 0 result: PASS for the tested personal-Gmail disposable event.** This is evidence of the tested invited/uninvited Meet behavior, not proof that every Google account type or edition supports the same behavior.

## 3. Final pilot evidence — 26 December 2026

### 3.1 Production registration and verification

- Production URL: `https://paeds-resus-sg.onrender.com`.
- Pilot identity: `Paeds Resus Pilot Test`.
- Pilot email: `paedsresus254@gmail.com`.
- Pilot session: 28 December 2026, BLS readiness.
- Pilot confirmation ID: `1`.
- No payment was made.
- The registration page showed the selected-session state, scrolled to the form, accepted Nairobi, completed the full cadre path, and created the registration.
- The verification email was delivered by Paeds Resus, but its original tracking destination incorrectly pointed to `localhost:3000`.
- PR #1824 added the missing public `/code-ready-community/verify-email` route. Merge commit: `852832025f0733d85c93bde643c3385799ea21e5`. Render deployment: `dep-dcnooju1egvs73an0dtg` — live.
- PR #1825 changed verification-link construction to use `APP_BASE_URL` when `PUBLIC_APP_URL` is absent. Merge commit: `7881604e968710e4cb5d4fb39acafb00ea2f8193`. Render deployment: `dep-dcnov3m1egvs73an7sh0` — live.
- The original pilot token was opened against the live route after PR #1824 and returned **Email verified successfully**. The backend returned the verified registration state and queued Calendar delivery.

### 3.2 Calendar delivery result

- The pilot Gmail account had no session invitation after the scheduled worker run.
- No provider acceptance, Calendar readback, invitation email, or participant join link was captured for registration `1`.
- Render confirms that `COMMUNITY_CALENDAR_ENABLED` and the required Google credential variable names are present. Their secret values were not exposed.
- Calendar delivery is therefore **UNVERIFIED**, not passed. The earlier Sentry evidence for a Calendar event-identity failure remains relevant to the provider boundary.

## 4. Current launch decision

**GO for the live public legacy page and bounded no-payment pilot. NO-GO for marketing claims that registered participants automatically receive Calendar/Meet access.**

The code and disposable database foundation are ready for review, but these required conditions remain unresolved:

1. Calendar worker/provider result for the pilot registration.
2. Guest-list visibility and admission configuration verification for the 15 production meetings.
3. Production Calendar mapping verification for the pilot session.
4. A participant-facing Join Session link after successful invitation delivery.

Migration 0238, unified participant profiles, and Gates 3–5 remain excluded from this launch.

## 5. Exact next evidence procedure

### Step A — Additional testing only if account/edition scope changes

If a Workspace-managed organiser, different Meet edition, or different admission policy is introduced, provide or create two disposable external Google accounts that are not the organiser account:

- `test-invited-<unique>@...`
- `test-uninvited-<unique>@...`

Do not use real participant addresses. Record the test-account identifiers without storing passwords in the repository, chat, or logs.

### Step B — Create one disposable test event for the changed account scope

Use the organiser Calendar account to create one clearly labelled disposable event, for example:

```text
Code Ready — Increment 0 Feasibility Test — DELETE AFTER TEST
```

The event must be outside the 15 production events and must not use a production participant list.

Add only the invited disposable account through the Calendar invitation flow. Do not add the uninvited account.

### Step C — Test admission for the changed account scope

Record, with timestamps:

1. Invited test account joins using the Calendar invitation.
2. Whether the invited account enters immediately or must knock.
3. Uninvited test account attempts to join.
4. Whether the uninvited account is blocked, waits for admission, or enters automatically.
5. Which account can admit a waiting participant.
6. Whether changing any admission setting is available and whether it persists.

Do not weaken the requirement if the invited account must knock.

### Step D — Delete the disposable event

After evidence capture, delete the disposable event and verify it no longer appears in the organiser Calendar. Do not modify the 15 production events.

### Step E — Update the matrix

Record the result as one of:

- `PASS`: invited external account enters without knocking and uninvited account does not enter automatically.
- `FAIL`: invited account must knock, or uninvited account enters automatically.
- `BLOCKED`: capability or test cannot be completed.

## 6. Production activation procedure — not authorized or executed

The following is the safe order for a future approved rollout:

1. Confirm Increment 0 passes.
2. Confirm production backup/recovery evidence and named operational recovery roles.
3. Confirm the production Google authorization method and secret storage.
4. Take/confirm the approved production backup.
5. Apply migration 0239 using the repository command:

```bash
pnpm run db:apply-0239
```

The command must run only with the approved production `DATABASE_URL`, during the approved maintenance window, and only after separate production migration authorization.

6. Run the production schema verifier and confirm:
   - all seven Option B tables exist;
   - all four registration columns exist;
   - required indexes exist;
   - no ambiguity or pre-existing conflicting definitions are present;
   - legacy registrations remain intact.
7. Configure Google credentials and `COMMUNITY_CALENDAR_ENABLED=1` only after the production authorization decision.
8. Create and verify server-controlled mappings for the 15 sessions.
9. Verify Calendar event identity, time, organiser, Meet code, and guest-list configuration through the separate authenticated configuration workflow.
10. Send invitations only for a separately approved labelled pilot registration.
11. Verify invitation state, provider journal, Calendar readback, and participant experience.
12. Expand delivery only after pilot evidence passes.
13. Publish/promote the programme only after the admission and delivery evidence is accepted.

## 7. Recovery and failure rules

- Stop immediately if migration or verification fails.
- Do not manually rewrite historical attribution or repair tables by hand.
- Do not blindly retry a Calendar request after an ambiguous provider response.
- Reconcile the provider journal and Calendar event first.
- Keep ambiguous delivery in `blocked_manual_review`.
- Do not automatically remove attendees after late external success.
- Keep attendance independent from invitation status.
- Roll back through the approved database recovery procedure if migration safety is compromised; do not improvise destructive SQL.

## 8. Evidence files

- [Option B design](/tmp/paeds_resus_app_assessment/docs/code-ready-community-option-b-registration-calendar-meet-design.md)
- [MVP requirement matrix](/tmp/paeds_resus_app_assessment/docs/code-ready-community-mvp-requirement-matrix.md)
- [Migration 0239](/tmp/paeds_resus_app_assessment/scripts/apply-0239-code-ready-community-option-b.mjs)

## 9. Final operational conclusion

The Code Ready Community MVP is implemented and the public legacy journey is live. Increment 0 personal-Gmail admission behavior passed. The next action is to resolve and evidence the production Calendar invitation worker, mapping, and 15-meeting admission configuration. Until that evidence passes, do not claim automatic Calendar/Meet access for registered participants.

## 10. Implementation addendum — 26 December 2026

The community increment was extended without activating migration 0238 or the unified participant-profile architecture.

### 10.1 Completed community-only changes

- Kenya registration now uses the authoritative 47-county selector.
- International participants have an explicit country path.
- The approved 15-session manifest owns distinct titles, briefs, dates, times and learning objectives.
- Session preparation persists the server-owned learning objectives.
- Readiness validation blocks publication when managed briefs or learning objectives do not match the approved manifest.
- Completed sessions can issue attendance certificates only for registrations whose attendance state is `attended`.
- Certificate issuance is idempotent by registration.
- Certificates contain platform CPD participation points, defaulting to `1.0` for a 60-minute session.
- Certificate wording distinguishes platform participation from formal AHA provider certification.
- Private certificate download tokens are hashed, revoked certificates are rejected, and downloads use `private, no-store` headers.
- Certificate email failure does not remove an already-issued certificate; `emailedAt` remains null for later operational review.

### 10.2 Migration numbering correction

Two files had previously used the 0239 number. They have been reconciled into the single canonical `scripts/apply-0239-code-ready-community-option-b.mjs` migration. It now contains the Option B foundation, community content/location fields and certificate ledger. The duplicate content/location migration was removed. Migration 0238 remains unapplied and out of scope.

### 10.3 Validation after the certificate increment

```text
TypeScript: PASS
Focused community tests: 15/15 PASS
Certificate policy tests: PASS
Protected CI gate with `NODE_OPTIONS=--max-old-space-size=8192`: PASS
Production build and prerender checks: PASS
Migration 0239 JavaScript syntax: PASS
git diff --check: PASS
Duplicate 0239 script: absent
Production database writes: none
Migration 0238: not applied
```

Disposable MariaDB rehearsal completed against a fresh legacy 0235/0237 schema:

```text
Legacy registration preserved: 1
Certificate table created: 1
Session learningObjectives column: 1
Registration locationType column: 1
Registration country column: 1
Certificate indexes verified: 5
Second 0239 application: PASS (idempotent)
Temporary server/datadir cleanup: PASS
```

The first rehearsal exposed a migration ownership defect: `learningObjectives` had initially been placed in the registration-only column loop. The canonical 0239 migration was corrected to add it to `codeReadyCommunitySessions`, and the fresh rehearsal then passed.

### 10.4 Remaining release gates

Migration 0239 is now production-active and verified. Calendar invitation delivery and the 15 production event mappings remain independent launch gates. Migration 0238 and unified participant profiles remain excluded.

### 10.5 Production release evidence — 26 December 2026

- Release commit: `dc52c5eaee823fe4c78de76c87b779d9df961707` (`main`), merged through PR #1830 after the protected `CI/gate` passed.
- Render service: `paeds-resus-sg` (`srv-dc63ktuc6qcc73b065dg`).
- Render deploy: `dep-dcnvacp5efls73e7tjfg`; status `live`.
- Public community route: `https://paeds-resus-sg.onrender.com/code-ready-community` returned HTTP 200 after deployment.
- The service does not expose `/health`; that probe returned HTTP 404 and is not treated as a health success or failure.
- Render workspace inspection found no cron job or other dedicated migration runner; the migration was executed through the authenticated service SSH connection shown by Render.
- Migration command: `pnpm run db:apply-0239`; result: **PASS** (`[0239] Option B foundation migration completed.`).
- Remote application commit during migration: `dc52c5eaee823fe4c78de76c87b779d9df961707`.
- Read-only production verifier: certificate table **present**; session `learningObjectives` **present**; registration `locationType` and `country` **present**; five certificate indexes **verified**; current legacy registration count **1**.
- No production registration, attendance, certificate, payment, Calendar or Meet write was created by the migration or verifier. Migration 0238 remains unapplied and excluded.
