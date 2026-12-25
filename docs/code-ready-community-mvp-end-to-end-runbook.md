# Code Ready Community MVP — End-to-End Execution Runbook

**Date:** 25 December 2026

**Repository:** `/tmp/paeds_resus_app_assessment`

**Decision:** Option B implementation is complete for the approved non-production increment. Production launch is **NO-GO** until the explicit gates below are satisfied.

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

## 3. Current launch decision

**NO-GO for production activation.**

The code and disposable database foundation are ready for review, but these required conditions remain unresolved:

1. Production Google credential/API-permission confirmation.
2. Guest-list visibility and admission configuration verification for the 15 production meetings.
3. Production migration authorization and execution.
4. Production Google credential configuration.
5. Production Calendar mapping verification.
6. Real participant invitation authorization.
7. Production deployment/publication authorization.

## 4. Exact next evidence procedure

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

## 5. Production activation procedure — not authorized or executed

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

## 6. Recovery and failure rules

- Stop immediately if migration or verification fails.
- Do not manually rewrite historical attribution or repair tables by hand.
- Do not blindly retry a Calendar request after an ambiguous provider response.
- Reconcile the provider journal and Calendar event first.
- Keep ambiguous delivery in `blocked_manual_review`.
- Do not automatically remove attendees after late external success.
- Keep attendance independent from invitation status.
- Roll back through the approved database recovery procedure if migration safety is compromised; do not improvise destructive SQL.

## 7. Evidence files

- [Option B design](/tmp/paeds_resus_app_assessment/docs/code-ready-community-option-b-registration-calendar-meet-design.md)
- [MVP requirement matrix](/tmp/paeds_resus_app_assessment/docs/code-ready-community-mvp-requirement-matrix.md)
- [Migration 0239](/tmp/paeds_resus_app_assessment/scripts/apply-0239-code-ready-community-option-b.mjs)

## 8. Final operational conclusion

The Code Ready Community MVP is implemented and disposable-validated. The responsible next action is not a blind production rollout. It is the controlled disposable Google admission test described in Section 4. Until that test passes, production automatic-admission claims and production participant invitations remain blocked.
