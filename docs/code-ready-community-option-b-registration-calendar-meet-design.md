# Code Ready Community — Option B implementation design

**Decision:** Proceed with Option B.

**Status:** Design-only. This document authorises no code change, schema migration, production database write, Calendar event update, Meet setting change, or programme publication.

**Scope:** Registration-linked email verification, Google Calendar invitations, and verified Google Meet admission for the 15-session Code Ready Community programme.

**Explicit boundary:** This design remains separate from migration 0238, unified participant-profile activation, Gate 3, Gate 4, and Gate 5.

## Recommendation

Build a durable registration-to-invitation workflow around two new operational tables: one for email-verification challenges and one for session-specific Calendar delivery. The current registration is already session-specific. One verified registration creates one invitation-delivery record for that session only. A participant who registers for several sessions receives one invitation for each separate registration. Do not introduce programme-wide registration in this phase. Keep the existing registration and attendance records as historical business records. Do not overload them with delivery state.

Use a real Google Calendar API integration owned by the programme organiser. After a participant verifies their email, create or resume the one delivery record for that registration and session. A worker processes it idempotently, updates the matching Calendar event attendee list, requests Calendar notifications, and records the result. The admin page exposes invitation state, the last error, and a retry action.

Treat Google Meet admission as a separate feasibility gate. The current event inspection identified the organiser as `karuejob@gmail.com`, but it did not establish whether this is a personal Google account or a Workspace account, the applicable Meet edition, or the administrator policy. Do not choose `TRUSTED` or `RESTRICTED` for production until a disposable event and external test accounts establish that the required behavior is available. The Calendar API does not prove that an invited person will enter without knocking. Do not publish or promote an automatic-admission claim if the invited test participant is still required to knock or if an uninvited test account enters automatically.

## Current repository findings

The current Code Ready Community tables are in `drizzle/community-schema.ts` and are also re-exported through `drizzle/schema.ts`.

- `codeReadyCommunityRegistrations.email` is nullable. `registerGuest` accepts an optional email and only requires an email or phone through `contact()`.
- `registerGuest` inserts the registration and one independent `codeReadyCommunityAttendance` row. It does not verify email ownership and does not call Google Calendar.
- `claimRegistration` matches a signed-in account email or phone against the registration contact. The email is not currently verified, so this is not sufficient evidence for automatic Calendar invitations.
- `codeReadyCommunityAttendance` is independent of registration and must remain independent of Calendar invitation state. Its unique key is currently one attendance row per registration, not one delivery row per session because the registration itself is session-specific.
- The existing `codeReadyCommunityMeetHistory` table records session Meet-URL changes. It is not an attendee-delivery log.
- `server/google-workspace.ts` is simulated. It stores events and sent emails in process memory and generates synthetic IDs. Its `createCalendarEvent` and `scheduleTrainingSession` methods are not a production Google Calendar integration.
- `server/routers/google-workspace.ts` exposes administrative simulation procedures. Those procedures should not become the registration invitation engine without replacing the service implementation and adding durable delivery state.
- `server/email-service.ts` already supports SendGrid and AWS SES. It is suitable for verification messages and participant notices after adding durable outbox/idempotency handling.

The current production schedule has 15 existing Calendar events on the organiser’s primary calendar. Each event has a unique Meet link and currently has no attendees. The approved event IDs and meeting codes are listed in the rollout section below. The production organiser address observed during read-only inspection was `karuejob@gmail.com`; account type and Meet policy remain open feasibility questions.

## End-to-end workflow

### 1. Registration creates a pending contact, not a meeting invitation

The public form changes as follows:

1. Email becomes mandatory and must pass normalized email validation.
2. The form states: “Register with the Google account email you will use to join the Google Meet sessions. Calendar invitations and automatic meeting entry are tied to this address.”
3. The form retains all current fields: name, phone, professional category, cadre fields, county, institution, campaign attribution, referral code, and promotional consent.
4. The form records a privacy notice explaining that the verified email will be used to send programme invitations and that it may be visible to Google as an event attendee. Other attendees must not be shown the attendee list.
5. The registration is stored with `emailVerificationStatus = pending` or, during a backward-compatible transition, with the status represented by the verification table. It remains linked to its single session.
6. The existing attendance row is created exactly as it is today. It remains a registration/attendance record and is not changed to mean invitation success.
7. The system creates one email-verification challenge and sends one verification message through the durable email outbox.
8. The response does not claim Calendar success. It says that the registration is received and that the email must be verified before invitations are sent.

A registration with no verified email cannot enter the automatic-invitation pipeline. Existing historical registrations with no email remain intact and are classified as legacy/unverified. They are not silently backfilled or invited.

### 2. Verification proves control of the address

The verification link contains a single-use random token. Store only a cryptographic token hash, never the raw token. The token has a short expiry, such as 30 minutes, and the user can request a new challenge subject to rate limits.

Verification is transactional:

1. Hash and look up the token.
2. Lock the challenge and registration.
3. Reject expired, consumed, cancelled, or superseded challenges.
4. Mark the challenge consumed and the registration email as verified.
5. Create or resume the one delivery row for the registration’s session.
6. Commit the database transaction.
7. Let the delivery worker process Calendar operations outside the database transaction.

A verified registration must keep the normalized email used for the invitations. Email changes are not silent updates. A participant who changes email must verify the new address, and the old delivery records remain historical records. A new email may require a new delivery generation, described below.

### 3. Calendar delivery is one durable record per registration and session

The worker reads pending delivery rows. For each row it:

1. Loads the session’s stored Calendar event ID and the current event ETag.
2. Loads the current event attendee list.
3. Adds the verified participant only if the normalized email is absent.
4. Preserves existing attendees and event fields.
5. Confirms that the separately verified mapping and configuration prerequisites are still valid. It does not change event or Meet configuration.
6. Updates only the attendee list using the Google Calendar API with `sendUpdates=all`.
7. Stores the returned event ETag, attendee response state, provider request ID if available, and a redacted result.
8. Marks the delivery `invited` only after Google accepts the attendee update. This does not prove that an invitation email was delivered or opened.

The worker must use an event-level lock or an optimistic ETag retry loop. It must never replace the attendee list with only the current participant. Concurrent workers must merge against the latest event resource. A stale ETag causes a re-read and retry.

Invitation success means that Google accepted the attendee update for the mapped Calendar event. `sendUpdates=all` requests that Google send notifications; it does not prove email delivery, inbox placement, opening, acceptance, account use, or Meet entry. A separate provider delivery signal would be required before using a stronger email-delivery state, and this design does not assume that signal exists.

### 4. Participant notices

The participant receives:

- an email-verification message before verification;
- a confirmation after verification stating that Calendar invitations are being prepared;
- a completion notice after Google accepts all applicable attendee updates, stating that Calendar accepted the attendee request and instructing the participant to join with the verified Google account; the notice must not claim email delivery; and
- a failure notice only when delivery remains failed after bounded automatic retries, with a support/retry path and no exposed attendee list.

The email service must not send the same notice repeatedly on every worker retry. Use a durable notice key such as `verification:{challengeId}`, `calendar-complete:{registrationId}:{deliveryGeneration}`, and `calendar-failure:{registrationId}:{deliveryGeneration}`.

## Proposed schema changes

The following are design proposals for a future migration. They are not instructions to apply migration 0238 and are not application changes in this task.

### Registration additions

Add the following fields to `codeReadyCommunityRegistrations`:

| Field | Type | Purpose |
|---|---|---|
| `emailVerificationStatus` | enum `pending`, `verified`, `superseded`, `legacy_unverified` | Fast current-state query for eligibility and admin reporting. | 
| `emailVerifiedAt` | timestamp nullable | Time ownership of the email was verified. | 
| `emailVerificationVersion` | int not null default `1` | Increments when the participant replaces the verified address. | 
| `calendarDeliveryGeneration` | int not null default `0` | Separates a current verified-email delivery run from an earlier address. | 

Keep `email`, `normalizedEmail`, and all existing historical fields unchanged. Do not rewrite prior registrations. New registrations require a non-null email at the application boundary. A later schema `NOT NULL` change is a separate rollout after legacy rows have been measured and an explicit backfill policy is approved.

Recommended index: `(emailVerificationStatus, updatedAt)` for the admin queue. Retain the existing `(sessionId, normalizedEmail)` uniqueness rule. Null legacy emails remain permitted until the staged constraint decision.

### `codeReadyCommunityEmailIdentities`

This table stores immutable snapshots of each verified email identity used for a delivery generation. A snapshot is never updated to change its status. A current registration pointer may identify the active snapshot, but it must not rewrite prior identity evidence or invitation relationships.

| Field | Type | Notes |
|---|---|---|
| `id` | bigint primary key | Server-generated immutable identity-snapshot row. |
| `registrationId` | int not null | The session-specific registration. |
| `identityVersion` | int not null | Monotonic per registration. |
| `normalizedEmail` | varchar(320) not null | Historical verified address. Protect with application-level access controls and encryption at rest where supported. |
| `emailHmac` | varchar(128) not null | Keyed HMAC for audit/reporting correlation. |
| `verifiedAt` | timestamp not null | Ownership verification time. |
| `deliveryGeneration` | int not null | Links the identity snapshot to Calendar delivery rows. |
| `createdAt` | timestamp not null | Creation time; never changed. |

Required uniqueness: `UNIQUE(registrationId, identityVersion)` and `UNIQUE(registrationId, deliveryGeneration)`. The Calendar invitation table references the immutable identity snapshot row. A later email change creates a new snapshot and delivery generation; it never rewrites the previous snapshot.

### `codeReadyCommunityEmailIdentityEvents`

This append-only table records lifecycle events for an immutable identity snapshot. It is the source of supersession, revocation, and approved redaction history without mutating the snapshot itself.

| Field | Type | Notes |
|---|---|---|
| `id` | bigint primary key | Server-generated event row. |
| `emailIdentityId` | bigint not null | The immutable identity snapshot affected. |
| `eventType` | enum `verified`, `superseded`, `revoked`, `redaction_approved` | Event, not mutable status. |
| `occurredAt` | timestamp not null | Event time. |
| `actorUserId` | int nullable | Authenticated administrator for administrative events. |
| `reason` | varchar(500) nullable | Required for supersession, revocation, or redaction. |
| `metadataRedacted` | json nullable | Non-sensitive operational context only. |
| `createdAt` | timestamp not null | Append time. |

The original verification event and all later lifecycle events remain queryable. Approved redaction may remove or transform protected address material under the privacy process, but it does not delete the identity snapshot’s delivery relationships or erase the fact that a redaction event occurred.

### `codeReadyCommunityEmailVerificationChallenges`

This table owns verification attempts, not Calendar invitations.

| Field | Type | Notes |
|---|---|---|
| `id` | bigint primary key | Server-generated. |
| `registrationId` | int not null | References the registration logically; add a foreign key only if the project’s migration policy permits it safely. |
| `emailVersion` | int not null | Prevents an old token verifying a newer address. |
| `emailHmac` | varchar(128) not null | Keyed HMAC of normalized address for audit correlation. |
| `tokenHash` | varchar(128) not null unique | Hash of single-use random token. |
| `status` | enum `pending`, `consumed`, `expired`, `superseded`, `revoked` | State machine. |
| `expiresAt` | timestamp not null | Short expiry. |
| `consumedAt` | timestamp nullable | Set once. |
| `requestedIpHmac` | varchar(128) nullable | Keyed HMAC for abuse investigation without storing the raw IP. |
| `createdAt` | timestamp not null | Creation time. |
| `updatedAt` | timestamp not null | State-change time. |

Indexes: `(registrationId, emailVersion, status)`, `(expiresAt, status)`, and the unique token hash.

### `codeReadyCommunityCalendarInvitations`

This table is the source of truth for one registration’s invitation delivery to its one session. A participant with multiple session registrations has one row per registration. It must not be merged into attendance.

| Field | Type | Notes |
|---|---|---|
| `id` | bigint primary key | Server-generated. |
| `registrationId` | int not null | Registration being delivered. |
| `sessionId` | int not null | Target community session. |
| `deliveryGeneration` | int not null | Matches the registration’s current email version/generation. |
| `emailIdentityId` | bigint not null | Exact immutable verified-email identity used for this delivery generation. |
| `recipientEmailHmac` | varchar(128) not null | Keyed HMAC correlation value; never use an ordinary unsalted email hash. |
| `calendarId` | varchar(255) not null | Usually `primary` or a configured calendar ID. |
| `calendarEventId` | varchar(255) not null | Existing event ID copied from the mapping version. |
| `mappingId` | bigint not null | Exact authoritative mapping version used for this delivery. |
| `status` | enum `pending`, `processing`, `invited`, `confirmed_by_readback`, `failed_retryable`, `failed_permanent`, `blocked_manual_review`, `cancelled`, `superseded` | Delivery state. `blocked_manual_review` means an unresolved provider outcome prevents any automatic notification retry. |
| `leaseOwner` | varchar(128) nullable | Random worker identity holding the processing lease. |
| `leaseExpiresAt` | timestamp nullable | Lease deadline. |
| `lastHeartbeatAt` | timestamp nullable | Last successful lease renewal. |
| `attemptCount` | int not null default `0` | Bounded retry count. |
| `nextAttemptAt` | timestamp nullable | Backoff scheduler. |
| `providerEventEtag` | varchar(255) nullable | Last event version observed. |
| `providerAttendeeResponse` | enum nullable | Google attendee response after readback. |
| `lastProviderRequestId` | varchar(255) nullable | Correlation where available. |
| `lastErrorCode` | varchar(128) nullable | Stable provider/application category. |
| `lastErrorMessageRedacted` | varchar(1000) nullable | Never store access tokens or raw participant data. |
| `firstAttemptAt` | timestamp nullable | Operational timing. |
| `lastAttemptAt` | timestamp nullable | Operational timing. |
| `invitedAt` | timestamp nullable | Calendar acceptance time. |
| `providerMutationStartedAt` | timestamp nullable | Time the external attendee mutation was submitted. |
| `providerMutationCompletedAt` | timestamp nullable | Time a provider response or readback was recorded. |
| `providerMutationOutcome` | enum nullable | `not_submitted`, `succeeded`, `failed`, `unknown`, `succeeded_after_cancel`, `succeeded_after_identity_supersession`, `succeeded_after_mapping_change`. |
| `completionDisposition` | enum nullable | `normal`, `late_external_success`, `late_external_failure`, `ambiguous_readback`. |
| `createdAt` | timestamp not null | Creation time. |
| `updatedAt` | timestamp not null | State-change time. |

Required uniqueness: `UNIQUE(registrationId, deliveryGeneration)`. The row’s `sessionId` must match the registration’s session ID and is retained for indexed operational queries and defensive integrity checks.

Add indexes on `(status, nextAttemptAt)`, `(status, leaseExpiresAt)`, `(sessionId, status)`, `(registrationId, status)`, and `(calendarEventId)`.

The worker must never treat `processing` as permanently owned. A row with an expired `leaseExpiresAt` is recoverable, even if its previous worker process is still running. Before any retry that could produce a notification, the worker must also inspect the delivery’s unresolved provider-operation gate.

The uniqueness rule prevents duplicate logical invitations for a session-specific registration, but it does not by itself prevent duplicate provider calls or duplicate notifications after a timeout. For each delivery generation, at most one provider operation may be in `submitted` or `unknown` state. While such an operation is unresolved, another worker may perform readback and journal reconciliation, but it must not issue another `sendUpdates=all` mutation.

A bounded reconciliation window is configurable and must be finite; the first release should use a maximum of 15 minutes with readbacks at bounded intervals, such as immediately, one minute, five minutes, and at expiry. A retry is safe only when readback or a provider response establishes one of two facts: the prior attendee update was accepted, so the attendee is already present and no new notification-producing mutation is needed; or the prior operation was definitively rejected before acceptance. If the attendee is absent or the provider remains ambiguous at the end of the window, the delivery status becomes `blocked_manual_review` while the provider journal outcome remains `unknown`. It must not automatically send another `sendUpdates=all`, because an unseen prior success could otherwise create a duplicate notification. An authorised administrator or a provider-supported idempotency mechanism must resolve the ambiguity before another notification-producing mutation is permitted.

### Provider side-effect journal

Because a worker can lose its database lease after submitting a provider request, add a durable side-effect journal or extend the project’s existing durable operation log. It must be written before the provider call and finalized after the response or readback. The journal also acts as the per-delivery notification gate: a new notification-producing operation cannot be created while an earlier operation for the same delivery generation is `submitted` or `unknown`.

Minimum fields are `id`, `deliveryId`, `registrationId`, `sessionId`, `deliveryGeneration`, `emailIdentityId`, `mappingId`, `leaseOwnerAtSubmission`, `operationKey` unique, `providerRequestId` nullable, `submittedAt`, `completedAt` nullable, `outcome` enum `submitted`, `succeeded`, `failed`, `unknown`, `succeeded_after_cancel`, `succeeded_after_identity_supersession`, `succeeded_after_mapping_change`, `readbackConfirmed` boolean, `reconciliationDeadlineAt`, `readbackAttemptCount`, redacted provider error, and timestamps. Enforce one open provider operation per delivery generation with a transactional uniqueness/claim rule. The journal is append-only apart from finalizing the same operation row. It is the historical record when the delivery row’s conditional completion affects zero rows.

### `codeReadyCommunityCalendarMappings`

This table is the server-controlled authority for session-to-Calendar identity. The worker must use this mapping and must never infer an event from a title or date.

| Field | Type | Notes |
|---|---|---|
| `id` | bigint primary key | Server-generated mapping-version identity. |
| `sessionId` | int not null | The mapped Code Ready Community session. |
| `mappingVersion` | int not null | Monotonic version per session. |
| `isCurrent` | boolean not null | Exactly one current version per session. |
| `calendarId` | varchar(255) not null | Exact Google Calendar identifier. |
| `calendarEventId` | varchar(255) not null | Exact Google Calendar event identifier. |
| `expectedMeetCode` | varchar(64) not null | Expected Meet code from the approved mapping. |
| `expectedStartsAt` | timestamp not null | Expected event start in UTC. |
| `expectedEndsAt` | timestamp nullable | Expected event end in UTC. |
| `verificationStatus` | enum `pending`, `verified`, `mismatch`, `disabled` | Delivery eligibility gate. |
| `verifiedAt` | timestamp nullable | Last successful identity verification. |
| `verifiedByUserId` | int nullable | Administrator or verifier. |
| `changedByUserId` | int nullable | Actor who created this mapping version. |
| `changeReason` | varchar(500) nullable | Required for a mapping change. |
| `previousMappingId` | bigint nullable | Previous mapping version. |
| `lastVerifiedEventEtag` | varchar(255) nullable | Event version used for the verification. |
| `lastErrorCode` | varchar(128) nullable | Redacted mismatch/provider category. |
| `lastErrorMessageRedacted` | varchar(1000) nullable | No access tokens or unnecessary attendee data. |
| `createdAt` | timestamp not null | Creation time. |
| `updatedAt` | timestamp not null | Change time. |

Recommended constraints are `UNIQUE(sessionId, mappingVersion)` plus an index on `(sessionId, isCurrent)`. The application must enforce exactly one current version per session in the same transaction that creates a new version.

The worker first reads the current mapping version and then verifies the mapped event’s organiser, calendar ID, event ID, start/end time, conference entry point, and expected Meet code. Every invitation row stores the exact `mappingId` used. It may add an attendee only when that mapping version is current, verified, and the event readback still matches. Any mismatch blocks delivery and creates an authenticated administrative error. A title/date match alone is never sufficient.

A mapping change is a separate authenticated, audited operation. It creates a new mapping-version row with the new event identity, actor, reason, verification result, and a link to the previous version. It never silently overwrites the old event identity. Existing invitation records remain tied to their original mapping version.

Mapping state transitions are:

```text
pending -> verified
pending -> mismatch
verified -> mismatch   (event identity no longer matches)
verified -> disabled   (separate administrative action)
verified -> pending    (new mapping version awaiting verification)
```

A `mismatch` or `disabled` mapping blocks new delivery. Existing invitation history remains queryable. A new verified mapping version does not retroactively rewrite previous delivery records.

## First-release schema and infrastructure scope

**Mandatory first-release tables:**

- `codeReadyCommunityEmailIdentities` for protected verified addresses and immutable identity generations;
- `codeReadyCommunityEmailVerificationChallenges` for single-use verification;
- `codeReadyCommunityCalendarInvitations` for current per-registration/per-session delivery state and leases;
- `codeReadyCommunityCalendarMappings` for versioned authoritative event identity; and
- a provider side-effect journal, either as a new narrowly scoped table or as an approved extension of an existing operation log that meets the requirements below.

**Reusable existing infrastructure:** Reuse `server/email-service.ts` for SendGrid/SES transport, the existing authenticated admin procedures, the existing durable `adminAuditLog` for operator actions when its fields are sufficient, and the existing job/cron execution mechanism. The current simulated `server/google-workspace.ts` is not reusable as production Calendar state.

**Conditional additions:** Add a dedicated email outbox only if an existing durable email-delivery table cannot provide a unique message key, retry state, provider message ID, and redacted error. Add a dedicated provider side-effect journal unless an existing durable operation log supports a unique operation key, delivery/session/mapping references, submission and completion timestamps, provider outcome, readback result, and append-only historical finalization. The current admin audit log is an operator audit record, not a per-provider-attempt journal, so it must not be used as a substitute unless its schema and transaction semantics are first verified against those requirements.

The provider side-effect journal is required because the delivery row is the current operational state, while a provider request can succeed after the row becomes cancelled, superseded, or owned by another worker. Without a separate journal, the system could lose the fact that Google accepted an external attendee mutation when conditional delivery-row completion correctly refused to overwrite current state.

### Optional durable email outbox

If the existing email system has no durable outbox with idempotency, add `codeReadyCommunityEmailOutbox` or extend the project’s existing email delivery tables. The minimum fields are `id`, `messageKey` unique, recipient hash, template key, payload JSON with no secrets, status, attempts, next attempt time, provider message ID, redacted error, and timestamps. This is required for verification email reliability but is independent of Calendar invitation records.

## State model

### Registration state

`registered` and `cancelled` remain business states. Email eligibility is separate:

```text
registered + pending verification -> no Calendar invitations
registered + verified -> invitation rows eligible
cancelled -> cancel/suppress future invitation work
legacy_unverified -> historical record; no automatic invitation
```

### Invitation state

```text
pending
  -> processing
  -> invited
  -> confirmed_by_readback

processing -> failed_retryable -> processing
processing -> failed_permanent
processing -> blocked_manual_review when the provider outcome remains ambiguous after bounded reconciliation
blocked_manual_review -> invited or confirmed_by_readback only after provider readback confirms acceptance
blocked_manual_review -> failed_permanent only after an authorised resolution establishes definitive rejection
pending/failed_retryable -> cancelled when registration is cancelled
any current generation -> superseded when the verified email changes
```

`blocked_manual_review` is terminal for automatic retry. It may not transition to `pending`, `processing`, or `failed_retryable` merely because a worker lease expires. It exits only through a documented provider readback that confirms prior acceptance, a definitive provider rejection, or a separately supported provider idempotency result. Cancellation or identity supersession may move it to `cancelled` or `superseded` while preserving the journal outcome. `invited` is the operational success state. `confirmed_by_readback` is optional and means a subsequent read found the participant in the provider event. Neither state is attendance.

### Worker lease and crash recovery

A worker claims a row atomically. In one database transaction it selects a due row whose status is `pending` or `failed_retryable`, or whose status is `processing` with `leaseExpiresAt < now()` only when no provider journal operation for that delivery generation is `submitted` or `unknown`. It updates that row only when the same eligibility predicate still holds, setting `status = processing`, a cryptographically random `leaseOwner`, `leaseExpiresAt = now() + leaseDuration`, and `lastHeartbeatAt = now()`. The worker proceeds only when exactly one row was claimed.

If an expired lease has an open `submitted` or `unknown` provider operation, recovery first reconciles the provider journal and mapped Calendar event. If the outcome remains ambiguous after the bounded reconciliation window, recovery changes the delivery to `blocked_manual_review`, clears the expired lease, records the reason and reconciliation evidence, and does not make the row eligible for automatic retry.

The worker renews the lease before expiry and during any long provider operation. A heartbeat updates `lastHeartbeatAt` and extends `leaseExpiresAt` only when `status = processing` and `leaseOwner` matches. A worker that loses the lease must stop processing and must not write a success result.

After a provider call, the worker updates the row only when the owner and unexpired lease still match. It records `invited`, `failed_retryable`, or `failed_permanent` and clears the lease fields. If the process crashes, the stale row becomes claimable after the lease deadline. The next worker re-reads the mapping and Calendar event and first reconciles any open provider journal row. If the attendee is present, it records prior acceptance and completes the delivery without another notification-producing mutation. If the provider operation is definitively rejected, a new operation may be claimed. If the outcome is still ambiguous, the row remains blocked for reconciliation or authorised manual review; recovery never treats mere attendee absence as proof that another `sendUpdates=all` is safe.

Two active workers cannot independently own the same row because the claim and owner predicate are atomic. A stale worker may still exist after its lease expires, but its conditional heartbeat and completion updates affect zero rows and it must abandon the operation.

## External provider side-effect race handling

A database lease controls database ownership. It cannot revoke a Google Calendar request after that request has been submitted. The system must therefore record the external operation separately from the database completion and must distinguish a normal success from a late success.

Immediately before the provider mutation, the worker performs a final transactionally consistent eligibility check. It re-reads the delivery row, registration status, current email identity version, delivery generation, current mapping version, mapping verification status, lease owner, and unexpired lease. It submits the attendee mutation only when all of these still match the claimed values and the registration is not cancelled.

The worker records `providerMutationStartedAt` before submission. After the provider responds, it performs a readback when the result is ambiguous. It then completes the delivery row with a conditional update that requires the same `leaseOwner`, delivery generation, email identity ID/version, mapping ID, and eligible processing state. If the conditional update affects zero rows, the worker does not overwrite the current state. It finalizes the durable provider side-effect journal with the provider result and leaves the current delivery state for the owning or recovery worker to reconcile.

The race outcomes are:

| Race | Database guarantee | Required external handling and historical result |
|---|---|---|
| Registration cancelled while request is in flight | The final check blocks a request that has not started. A conditional completion cannot mark a cancelled row as a normal success. | If Google accepted the attendee before cancellation became visible, read back the event and record `providerMutationOutcome = succeeded_after_cancel` and `completionDisposition = late_external_success`. Do not remove the attendee automatically. |
| Email identity superseded while request is in flight | The final check blocks the old generation after supersession. A conditional completion cannot attach the result to the new identity generation. | If the old address was accepted, preserve the old identity, generation, mapping, timestamps, and outcome. Record `succeeded_after_identity_supersession`. The new identity gets a separate delivery row. |
| Calendar mapping changes while request is in flight | The final check blocks a request using a non-current or unverified mapping. A conditional completion cannot claim success for the new mapping. | If the old mapped event accepted the attendee before the mapping changed, preserve the old `mappingId` and record `succeeded_after_mapping_change`. Do not move the result to the new event or remove the old attendee automatically. |
| Worker loses its lease while provider request executes | The lease prevents the stale worker from renewing or conditionally completing after expiry. It cannot cancel the provider call. | The recovery worker reads the event and determines whether the attendee exists. It records the result against the original delivery/mapping generation or creates an auditable late-side-effect record. It does not send a blind duplicate request. |

A provider success after cancellation, supersession, mapping change, or lease loss is still a real external side effect. The system records it accurately and exposes it to an authorised administrator. It does not pretend that the database prevented it and does not use automatic attendee removal as compensation. Removal remains a separate authorised and audited operation.

### Attendance state

Attendance remains independent from registration and invitation state:

```text
registered -> checked_in -> attended
registered -> no_show
```

Registration cancellation changes only the registration business state. Invitation cancellation stops eligible pending invitation work. Neither operation changes an existing attendance record or rewrites attendance history. Attendance correction is a separate authorised and audited operation, with the original value, corrected value, actor, reason, and timestamp preserved. A Calendar invitation failure must not mark a participant absent. A Meet join must not automatically overwrite the existing attendance state unless a separately approved attendance integration is designed and validated.

## Reconciliation authority

The Calendar invitation row is authoritative for current operational eligibility and workflow state. It answers whether the system should process, retry, pause, cancel, or supersede delivery now.

The provider side-effect journal is authoritative for what was submitted to Google and what Google later confirmed. It preserves historical external outcomes even when the delivery row cannot be updated by the original worker.

Recovery reconciles the two records by reading the current registration, identity generation, mapping version, delivery lease state, journal outcome, and Calendar event. It may move a current eligible delivery from `processing` to `invited` only when the current generation and mapping still match and the provider journal outcome is `succeeded` or readback-confirmed. A delivery with status `blocked_manual_review` remains blocked until its provider journal outcome is resolved; the delivery row has no `unknown` status. If the registration is cancelled or the identity is superseded, recovery leaves the delivery row in `cancelled` or `superseded` and records the provider success as a late outcome in the journal and delivery outcome fields. It never silently restores cancelled or superseded work to `pending` or `processing`. If the mapping is no longer current, recovery preserves the old `mappingId` and requires a new verified mapping before any new delivery.

## Google authorization and provider architecture

### Preferred authorization model

Use a dedicated Google Workspace organiser account or service identity owned by Paeds Resus. The account must own or have edit access to the target calendar and must be the meeting organiser for the 15 events if Meet admission is to be controlled through that organiser’s policy.

Preferred production options, in order:

1. **Workspace OAuth with offline refresh token:** A Paeds Resus administrator authorises the application once. Store the encrypted refresh token in the platform secret store. This is the smallest practical route for a solo facilitator when the organiser account is a Workspace or Google account that can grant Calendar access.
2. **Service account with domain-wide delegation:** Use only if the organiser is on Google Workspace and an administrator can grant domain-wide delegation. Impersonate the organiser account. The service account itself is not the meeting organiser. Google’s Calendar reference states that service accounts need domain-wide delegation to populate attendee lists. [1]
3. **Manual export/import:** Not Option B. It cannot provide reliable registration-linked delivery or retry state.

Do not store a Google password. Do not put a refresh token in GitHub, logs, database payload JSON, or chat.

### Least-privilege Calendar scopes

Start with `https://www.googleapis.com/auth/calendar.events.owned` if the target events are owned by the authorising account and the library accepts the scope for all required operations. Otherwise use `https://www.googleapis.com/auth/calendar.events`, limited by application logic to the configured calendar and event IDs. The broad `https://www.googleapis.com/auth/calendar` scope should be a last resort.

The Calendar update reference lists `calendar.events`, `calendar.events.owned`, `calendar.app.created`, and `calendar` as accepted scopes for event updates. [1]

No Gmail scope is required if verification and participant notices continue through the existing SendGrid or SES service. No Drive scope is required. The repository has a working SendGrid/SES provider adapter, but no confirmed generic durable verification outbox was identified. Reuse the provider adapter and add only the smallest narrowly scoped outbox/idempotency record needed for verification messages if the implementation review confirms that existing delivery tables cannot provide it.

For Meet configuration, use the Google Meet REST API only if the account, Workspace edition, and API access permit reading or updating the relevant meeting spaces. Request only the Meet scope needed for the chosen API operation. Verify the exact scope and admin policy in a disposable project before selecting it for production.

### Calendar update details

The Google Calendar `events.update` endpoint accepts an attendee list and requires a full event resource. The API documentation recommends a read followed by an update with ETags when doing a partial change. `sendUpdates=all` sends notifications to all guests. The event property `guestsCanSeeOtherGuests=false` hides the guest list from attendees. [1]

The implementation must:

- use `sendUpdates=all` for the first invitation to a participant;
- avoid sending another invitation when retry finds the attendee already present;
- never modify `guestsCanSeeOtherGuests`, `guestsCanInviteOthers`, or `guestsCanModify` during registration-triggered delivery;
- never modify Meet access type, Host management, or any other meeting-space setting during attendee delivery;
- require a separate authenticated and audited event-configuration operation for those settings;
- never put a full attendee list in participant-facing email;
- re-read after update when the provider response is ambiguous;
- handle `412` or equivalent stale-version errors with bounded backoff;
- treat a provider timeout as unknown until a readback confirms whether the attendee exists;
- perform a final eligibility check immediately before submitting the provider mutation;
- complete the database row only with the current `leaseOwner`, delivery generation, identity version, and mapping ID;

## Calendar and Meet configuration is a separate operation

The invitation worker manages attendee insertion and delivery only. It must not change guest-list visibility, guest invitation rights, guest modification rights, Meet access type, Host management, or any other event/meeting configuration.

A separate configuration workflow may read and, after explicit approval, update those settings. It must have its own permission check, audit record, idempotency key, verification report, and rollback plan. Production event-setting changes require separate approval from registration and invitation delivery. The system must verify the required settings before enabling production invitations, but verification itself must remain read-only unless configuration approval is separately granted.

## Meet admission design and verification gate

The Calendar invitation and Meet admission are separate facts.

The Google Meet Spaces API defines `TRUSTED` as allowing members of the host organisation, invited external users, and dial-in users to join without knocking. Everyone else must knock. It defines `RESTRICTED` as allowing only invitees to join without knocking, with everyone else required to knock. `OPEN` allows anyone with the join information to enter without knocking. [2]

For this programme, the target behavior is:

- verified registered external participants invited to the relevant Calendar event: enter without knocking;
- uninvited visitors: cannot enter without knocking;
- facilitator: remains host and sole operational owner initially;
- no manual admission for each registered participant.

The first preferred setting is `TRUSTED` if the organiser’s Workspace policy and test results show that invited external participants are admitted without knocking. If `TRUSTED` is unavailable or behaves differently for the account, test `RESTRICTED` with a Calendar-invited external account. Do not use `OPEN` for this requirement.

Host management is a separate Meet control. Google states that Host management is off by default when configured through Google Calendar and that hosts can use it to control participants and add co-hosts. [3] The design therefore requires host management and the selected access type to be verified before publication. The application must not claim that it can control admission merely because it has added an attendee to Calendar.

### Required disposable-account test

Use one disposable external Google account that is not in the organiser’s Workspace domain and is not already an attendee. Use a second disposable account as an uninvited visitor.

For at least one disposable event, and then for all 15 production events in a read-only inspection where possible:

1. Confirm the organiser and event identity.
2. Read the Meet space configuration or inspect the organiser UI where the API does not expose the control.
3. Confirm the access type and Host management state.
4. Add the invited disposable account through the Calendar invitation workflow.
5. Join with the invited account before the facilitator joins.
6. Record whether it enters directly or knocks.
7. Join with the uninvited account.
8. Record whether it is blocked or must knock.
9. Confirm that the facilitator can admit a knocking visitor if the test requires that behavior.
10. Remove all disposable attendees and restore the test event after the test.

The production 15-event set must not be changed during design validation. A separate disposable Calendar event should be used for mutation testing. Before production configuration, the owner must approve the exact event-setting change.

Any event whose access type, Host management state, organiser authority, or test behavior cannot be verified is a launch blocker for automatic admission.

## Privacy model

The registration email is personal data and a Google Calendar attendee address. The actual verified email remains only in the protected email-identity record. Invitation rows contain `emailIdentityId` and a keyed HMAC, not the address. Only the authorised Calendar delivery process and administrators with a documented operational need may read the actual address, and the worker should fetch it just before provider delivery. Other services, logs, analytics, exports, and admin summaries use a keyed HMAC of the normalized email, with the HMAC key held outside the database. Use a separate keyed HMAC for IP-derived identifiers. Ordinary unsalted hashes are not sufficient for these correlation values.

Set `guestsCanSeeOtherGuests=false` on each event where supported through the separate event-configuration operation. This is an event-level privacy setting and must be verified on the actual events. The invitation worker must preserve the value and never change it. Do not assume the setting is inherited from a global Calendar preference.

Apply rate limits per registration, per normalized-email HMAC, and per IP-derived HMAC. Rate-limit registration attempts, verification requests, verification completion attempts, and admin retry actions. Return the same public response shape for an existing registration and a new registration where possible, and do not reveal whether an email is registered. Verification endpoints must not reveal whether a token was valid beyond the minimum user-facing result. Repeated verification requests supersede older pending challenges, keep only bounded active challenges, and use exponential backoff.

Historical email identities are visible only to authorised platform administrators with a documented operational need. Participant-facing responses show a masked address, never the full address. Logs, analytics, exports, and provider errors contain identifiers, categories, and correlation IDs only. Redact email addresses, phone numbers, verification tokens, OAuth tokens, Calendar attendee arrays, Meet URLs where not operationally required, and provider request bodies.

Do not expose:

- the full attendee list in the public programme page;
- another participant’s email in a registration confirmation;
- raw Google access tokens or provider payloads in application logs;
- verification tokens in analytics events;
- provider error payloads containing email addresses in admin exports.

The public page may expose the approved Meet links only under the previously accepted programme-owner decision. That acceptance does not remove the need for Meet admission controls. If public Meet links are visible, uninvited visitors must still be prevented from entering automatically.

Retain delivery history long enough to support programme operations, dispute handling, and audit. A proposed default is 24 months for invitation records and 90 days for raw provider error text, followed by redaction. Retain the registration and attendance history under the project’s existing historical-record policy. Deleting a participant’s current email does not delete immutable registration or attendance evidence unless the applicable privacy process requires it.

## Admin workflow

Add a community-specific invitation panel to the existing authenticated admin page. Do not create a general-purpose API console.

The panel shows:

- registered count;
- verified-email count;
- pending verification count;
- invited count by session;
- failed and retryable count by session;
- last provider error category;
- Calendar authorisation health;
- Meet verification status for each session;
- a per-registration/per-session delivery detail view;
- a bounded “Retry failed invitations” action.

The retry action only selects `failed_retryable` rows for the current generation. It does not resend to rows already marked `invited`, `confirmed_by_readback`, or `blocked_manual_review`.

Resolving `blocked_manual_review` requires an authenticated platform administrator with the dedicated community-invitation-resolution permission. The administrator must review the provider journal, reconciliation attempts, mapped event readback, current registration/identity/mapping state, and redacted error evidence. The permitted outcomes are: confirm prior acceptance and move to `invited` or `confirmed_by_readback`; record definitive rejection and move to `failed_permanent`; cancel or supersede the delivery when the business state requires it; or, only where a supported provider idempotency mechanism establishes safety, authorise a new notification operation. The administrator may not select “retry” solely because the lease expired or the attendee is not visible in an inconclusive readback.

Every resolution is server-side authenticated and authorisation-checked and is written to the durable admin audit mechanism or a community delivery audit table if the existing log cannot capture the required fields. The audit record includes actor, permission, operation, registration/session/delivery identifiers, provider operation key, correlation ID, selected outcome, evidence summary, timestamp, and redacted details. A resolution never deletes or rewrites the provider journal.

## Cancellation behavior

Cancellation is a business state, not an invitation or attendance state. When a participant cancels, the system atomically changes the registration to `cancelled` and changes only pending, processing-with-owned-lease, or retryable delivery work to `cancelled` when the ownership conditions allow it. A worker that loses its lease must stop.

Historical invitation rows remain intact with their prior status, timestamps, mapping version, and redacted errors. Existing Calendar attendees are not automatically removed. If removal is necessary, an authorised administrator uses a separate removal operation that names the registration, session, event mapping version, reason, and actor. The operation is audited and does not alter attendance history. Re-registration creates a new business registration and a new delivery generation; it does not revive or rewrite the cancelled record.

## Failure handling

| Failure | State | Operator action |
|---|---|---|
| Invalid email | Registration rejected | Participant corrects the address. |
| Verification link expired | Challenge expired | Request a new link. |
| Repeated verification requests | Rate limited | Wait or use admin support path. |
| Calendar token revoked | All pending rows paused | Re-authorise organiser account; retry pending rows. |
| Calendar event deleted | Permanent failure for that session | Admin repairs event mapping after explicit review. |
| Calendar event changed | Delivery worker re-reads event and preserves fields | Retry with ETag handling. |
| Attendee already present | Success by readback | No second invitation. |
| Provider timeout | Unknown then readback | Do not blindly resend. |
| Rate limit or transient 5xx | Retryable failure | Exponential backoff with jitter and a bounded attempt count. |
| Invalid attendee or policy rejection | Permanent or policy-blocked | Show exact redacted reason and admin retry after correction. |
| Registration cancelled | Cancel future pending work | Preserve historical delivery rows. |
| Email changed after verification | New generation | Verify new address, supersede future old-address delivery. |
| Participant uses another Google account | Invitation may not match join identity | Tell participant to join with the verified address; support can update and reverify. |
| Meet access type unavailable | Launch blocker | Do not publish automatic-admission claim. |

A worker crash after the provider update and before the database commit is safe if the next run reads the event and sees the attendee. A worker crash before the provider update leaves the row retryable. A duplicate provider call is avoided by readback and attendee-set merge, not by trusting a process-local lock.

## Duplicate registration and email-change rules

Duplicate detection remains scoped to `(sessionId, normalizedEmail)` and `(sessionId, normalizedPhone)`. The application must handle a unique-key race by returning the existing registration rather than creating a second record.

A duplicate submission for an existing verified registration returns the existing registration and its current invitation summary. It does not create new delivery rows.

A participant may register for multiple sessions. Each registration is linked to exactly one session and receives one delivery row for that session. The delivery uniqueness key is `(registrationId, deliveryGeneration)`. Programme-wide registration is out of scope. If it is proposed later, it requires a separate product decision and a new uniqueness model.

An email correction is a new verified identity event. Keep the original email and delivery outcome as historical data. Mark old future delivery rows `superseded` and create a new generation only after the new email is verified.

## Exact 15-session event mapping

The current approved event mapping is the following. Store this mapping in configuration or a server-side programme-session integration table. Do not infer an event from title or date at delivery time. Revalidate every mapping before implementation; do not modify the 15 production events during design validation.

| Session date | Topic | Calendar event ID | Meet code |
|---|---|---|---|
| 2026-12-28 | BLS | `8pood75lnc1h6tutbhb5csrp4o` | `nfm-fkwr-akz` |
| 2026-12-29 | ACLS | `t9u6v6n6t14habc4s34mk227eo` | `ijm-jqcz-moe` |
| 2026-12-30 | BLS & ACLS | `jbihve3husqav1nh83706eatvg` | `cij-mmnc-tbt` |
| 2027-01-04 | BLS | `gp9bh5emahg479f1o8rnujr9g0` | `her-tyqn-yqy` |
| 2027-01-05 | ACLS | `2pdu851c9gg5tc9a9g2k7fph8s` | `yev-ewvw-ofk` |
| 2027-01-06 | BLS & ACLS | `lsfnnh09m0rphv3ta5esghvdao` | `yum-pjzc-fsk` |
| 2027-01-11 | BLS | `nvn6d0o86lilqj81gk51i6mioc` | `jxk-dkym-qvt` |
| 2027-01-12 | ACLS | `rbpb4qerh4r7hgk1thr7s5r6io` | `yau-ckja-vsy` |
| 2027-01-13 | BLS & ACLS | `ipt6p03m4vj56g0dq9a91dog80` | `sbb-qffg-vus` |
| 2027-01-18 | BLS | `f6bgnr2i9g1lma92vbfanmufq8` | `dqp-xaog-dzp` |
| 2027-01-19 | ACLS | `fbh6diqt4gf4b6fhahhfimrgio` | `bfj-byau-epg` |
| 2027-01-20 | BLS & ACLS | `d9g08e9s46eujro31helb58lo8` | `xpj-nohk-izg` |
| 2027-01-25 | BLS | `8su64ld3opdlj2ecncjl4hbigo` | `hac-cgza-tdd` |
| 2027-01-26 | ACLS | `lbq41kqnac4aepmk8vtjni5hgg` | `jxr-shob-qgv` |
| 2027-01-27 | BLS & ACLS | `ctmnum2n9ukbtj3drftvpjgjnc` | `tve-gxtw-vwu` |

The event IDs are production identifiers observed during read-only inspection. They must be revalidated immediately before any implementation rollout. They must not be embedded in a public client bundle.

## Smallest viable implementation versus comprehensive workflow

| Area | Smallest viable implementation | Recommended implementation |
|---|---|---|
| Verification | Add verified flag and send email directly from registration | Single-use challenge table plus durable outbox and rate limits |
| Calendar | Synchronous update of 15 events during registration | Per-session durable delivery rows and worker retries |
| Idempotency | Query attendee list before update | Unique delivery key plus attendee merge, ETag, readback, and retry state |
| Admin visibility | Server logs | Authenticated dashboard with per-session failure and retry |
| Meet admission | Manual configuration | API/UI verification gate with disposable invited and uninvited accounts |
| Privacy | Hide attendee list if possible | Enforce and verify guest-list visibility plus redacted logs and notices |
| Email changes | Reject changes | Versioned verification and delivery generations |

Recommend the comprehensive workflow’s data model but deliver it in two increments. First deliver verification, durable invitation rows, Calendar worker, admin status, and disposable Meet verification. Then add automated Meet-space configuration only if the account and Workspace plan support it. This avoids making a live registration request depend on Google API latency and avoids claiming automatic admission before it is proven.


## Incremental implementation and evidence gates

Each increment is independently reviewable. No later increment is implicitly approved by approval of an earlier one.

### Increment 0 — Google account and Meet feasibility

Establish whether `karuejob@gmail.com` is a personal Google account or a Google Workspace account. Record the applicable Meet edition, administrator restrictions, available access types, supported Calendar and Meet API scopes, event ownership, and whether settings can be read or controlled through supported APIs.

Use a disposable Calendar event and two disposable external Google accounts. Demonstrate that an invited external account enters without knocking and that an uninvited account does not enter automatically. If this cannot be demonstrated, record a feasibility failure. Do not weaken the admission requirement or claim automatic entry. Do not modify the 15 production events.

### Increment 1 — Email verification and durable delivery records

Implement only the mandatory email, single-use verification, immutable email identity history, session-specific invitation row, authoritative Calendar mapping, privacy-safe state, and durable outbox decision. Validate legacy registrations without rewriting them.

### Increment 2 — Calendar invitation worker

Implement the real Calendar client, mapping verification, attendee merge, ETag/readback handling, `sendUpdates=all`, bounded retries, and failure classification. Validate against disposable Calendar events before any production event update is considered.

### Increment 3 — Admin monitoring and retry

Add the authenticated community-specific status view, mapping mismatch visibility, Calendar authorization health, failed-invitation retry, and durable audit entries. Keep the workflow out of a general-purpose execution console.

### Increment 4 — External participant admission testing

Repeat the invited and uninvited external-account test against the chosen organiser configuration and document the result for the programme owner. This increment is a launch gate, not an automatic fallback to manual admission.

### Increment 5 — Controlled production pilot

After explicit approval, pilot one approved test identity or a small approved participant group. Verify email ownership, the exact mapped event, attendee privacy, invitation status, and real Meet admission. Expand only after the evidence is accepted.

The essential first release contains verified email ownership, one Calendar invitation per session-specific registration, idempotent delivery, durable status, authenticated recovery, and a passed Meet feasibility test. Defer programme-wide registration, participant-profile linking, automatic attendance from Meet events, and complex reporting. Migration 0238 and unified participant-profile activation remain out of scope.

## Google account feasibility findings

The current evidence establishes that the 15 existing events are organised by `karuejob@gmail.com` and have unique Meet links. It does not establish whether that address is a personal Google account or a Workspace account. It does not establish the Meet edition, administrator restrictions, availability of `TRUSTED` or `RESTRICTED`, invited-external behavior, uninvited-visitor behavior, or supported API control over the relevant settings.

The feasibility result is therefore **not yet demonstrated**. This is an open gate, not evidence that the design is infeasible. Increment 0 must close it using a disposable event and two disposable external accounts. The 15 production events remain unchanged during this assessment.

The pass criteria are:

- an invited external account enters without knocking;
- an uninvited account does not enter automatically;
- the facilitator retains host control;
- attendee-list privacy is available and verifiable; and
- the required Calendar and Meet operations are supported by the chosen authorization model.

A failure leaves email verification and Calendar invitation as potentially usable features, but it prevents the system from claiming automatic Meet admission. Any alternative manual-admission model requires a separate operational decision.

## Monday 28 December 2026 operational recommendation

Do not rush an untested Option B integration into production for the first session. The safe Monday path is a controlled manual session using the already scheduled event, with the facilitator joining early and using the actual Meet host controls. Registration may be collected through the existing legacy flow, but no participant should be told that Calendar invitation or automatic admission is active until Increment 0 and the later testing gates have passed.

If the Meet event cannot be configured and tested before Monday, distribute the link only through a controlled participant channel or keep the session private. If the link is publicly visible, treat all joiners as untrusted and be prepared for manual admission or removal. A solo facilitator should proceed only if the expected group size is small enough for manual control and a backup communication channel exists. Otherwise, defer the live session rather than expose participants to an untested admission workflow.

This recommendation is operational guidance for 28 December. It authorises no Calendar or Meet change.

## Files and components expected to change during implementation

No files are changed by this design. An implementation would likely touch:

- `drizzle/community-schema.ts` and migration metadata for the proposed tables;
- `server/routers/community.ts` for mandatory email, verification start/complete, invitation status, and admin retry procedures;
- a new `server/services/community-email-verification.ts`;
- a new `server/services/community-calendar-invitations.ts`;
- a real Google Calendar client module replacing the simulated Calendar path for this workflow;
- a worker entry point using the project’s existing job/cron approach, with bounded concurrency;
- `server/email-service.ts` only where the durable outbox needs a provider adapter;
- the existing Code Ready Community admin page and public registration form;
- tests for state transitions, duplicate handling, provider retries, and privacy-safe responses.

Do not reuse `server/google-workspace.ts` as a source of production truth until its in-memory queues are removed or isolated from this workflow.

## Testing plan

### Unit tests

- Email normalization and valid/invalid address handling.
- Token hashing, expiry, single-use consumption, supersession, and replay rejection.
- Mandatory email validation while preserving legacy rows.
- Registration duplicate handling under concurrent requests.
- Invitation state transitions and retry classification.
- Idempotency key generation and uniqueness.
- Attendee merge that preserves existing guests.
- Redaction of email addresses, tokens, OAuth data, and provider payloads.
- Cancellation and email-change generation behavior.

### Disposable database tests

- Verification and delivery-row creation commit together.
- A failed transaction creates neither a partially verified registration nor orphan delivery rows.
- Two workers claiming the same delivery row cannot both perform an uncoordinated mutation.
- A crashed worker’s expired lease is reclaimed, while the stale worker cannot complete the row.
- Lease renewal and conditional completion reject the wrong lease owner.
- Cancellation stops pending work without deleting historical delivery evidence.
- A retry after a simulated timeout finds the existing attendee and ends in success.
- A cancelled registration suppresses future work without deleting historical rows.
- Attendance remains unchanged when invitation delivery fails.

### Disposable Calendar tests

Use separate non-production Calendar events. Verify:

- first attendee insertion with `sendUpdates=all`;
- retry after success;
- retry after timeout;
- stale ETag conflict and merge retry;
- existing unrelated attendees preserved;
- guest-list visibility setting;
- no duplicate attendee after repeated processing;
- event deletion and permission failures;
- mapping-version mismatch blocks delivery;
- attendee delivery never changes guest or Meet configuration fields;
- rate-limit backoff.

### Real Meet behavior tests

Use a disposable organiser event and two disposable external accounts. Verify invited external entry, uninvited visitor knocking/blocking, host management, and the facilitator’s ability to control the room. Capture screenshots or provider responses as evidence. Do not use production participant data.

### Production read-only checks before rollout

- Confirm all 15 event IDs still resolve.
- Confirm event organiser and calendar ID.
- Confirm unique Meet links and matching session dates.
- Confirm current attendee list is understood before adding anyone.
- Confirm the organiser authorization is valid and least-privilege.
- Confirm Meet setting status for every event.
- Confirm no production record changes during the check.

No production registration, invitation, Meet setting, or publication test is authorized by this design.

## Rollout and rollback

### Stage 0 — hold

Keep the current programme, Calendar events, Meet settings, and registration records unchanged. Obtain explicit approval for implementation and a separate approval for any production Calendar or Meet mutation.

### Stage 1 — non-production

Implement the schema and worker in a disposable database. Run unit tests, provider contract tests, and disposable Calendar/Meet tests. Confirm that migration 0238 is not involved.

### Stage 2 — Google-account feasibility and shadow/read-only validation

First establish whether `karuejob@gmail.com` is a personal account or a Workspace account, which Meet edition applies, whether `TRUSTED` or `RESTRICTED` is available, whether invited external users enter without knocking, whether uninvited visitors are prevented from entering automatically, and whether the settings can be read or controlled through supported APIs. Use a disposable event and two disposable external accounts. Do not modify the 15 production events.

Then authorise only read-only checks against the 15 events. Validate event mapping, organiser authority, event privacy settings, and Meet behavior.

### Stage 3 — controlled production pilot

After explicit approval, use one approved test identity or one small pilot group. Verify email ownership, Calendar invitation, attendee privacy, and actual Meet admission. Monitor failures before enabling all 15 sessions.

### Stage 4 — full registration-linked delivery

Enable verified, session-specific registrations. Each verified registration receives only the invitation for its registered session. Keep invitation processing asynchronous. Review the admin delivery dashboard after each session’s registration wave.

### Rollback

- Disable new invitation work at the worker feature flag.
- Leave existing registration and attendance records intact.
- Do not remove historical delivery rows.
- If a Calendar attendee must be removed, require a separate administrator action and record it. Do not bulk-remove attendees automatically.
- Revoke the application refresh token if authorization is compromised.
- Restore application schema only through the project’s approved migration rollback or forward-fix process. Do not use manual production DDL.

## Google account and Workspace limitations

- A personal Google account may not provide the same organisation-level Trusted access behavior as a Google Workspace organiser. The exact account type and Meet edition must be confirmed.
- `TRUSTED` depends on the host organisation and invited external-user behavior. It is not equivalent to “anyone with the link.” [2]
- `RESTRICTED` may be the safer fallback, but it still requires a real invited-external-account test.
- Host management is off by default when configured through Calendar, so it must be explicitly enabled and checked. [3]
- Service accounts require domain-wide delegation to populate Calendar attendee lists. [1]
- A Calendar invitation does not prove that the participant will join using the same Google account. The product must communicate the account requirement and provide an email-change flow.
- Provider API quotas, event ownership, revoked consent, Workspace admin restrictions, and external-recipient policies can stop delivery without changing the registration state.
- Google may send some notifications even when a caller attempts to suppress them. The implementation must use the documented `sendUpdates` behavior and record provider results. [1]
- Meet API availability and writable access settings depend on the account, Workspace edition, administrator policy, and API surface available to the organiser. The design must fail closed when a setting cannot be read or verified.

## Unresolved decisions requiring approval

1. Which Google account will own the Calendar events and Meet spaces?
2. Is that account on Google Workspace, and which edition and administrator policy apply?
3. Will the application use OAuth offline consent or Workspace domain-wide delegation?
4. What is the retention period for delivery errors and invitation history?
5. Is the public Meet-link visibility decision still accepted after the access-type test?
6. Which person besides the solo facilitator can re-authorise Google access or operate invitation retries if the facilitator is unavailable?
7. Can an existing durable operation log satisfy the provider side-effect journal contract, or is a narrowly scoped journal table required?
8. Will the project add a durable email outbox, or extend an existing email-delivery table?

## Acceptance criteria for implementation approval

Implementation is ready for separate approval only when:

- new registrations require email and explain the Google-account requirement;
- verification is single-use, expiring, rate-limited, and durable;
- every verified email identity has immutable/versioned history with supersession and delivery-generation links;
- unverified registrations cannot receive automatic Calendar invitations;
- each registration/session pair has one unique delivery record per email generation;
- retries are safe after provider timeouts and stale event versions;
- mapping mismatches block delivery and create an authenticated administrative error;
- each delivery has a crash-safe lease with atomic claim, heartbeat, expiry recovery, and conditional completion;
- attendee delivery cannot modify Calendar or Meet configuration settings;
- cancellation stops pending work, preserves history, and does not remove attendees automatically;
- email and IP correlation uses keyed HMACs with rate limits and enumeration protection;
- existing attendees and event fields are preserved;
- invitation status and redacted errors are visible to an authenticated admin;
- `invited` means Google accepted the attendee update, not confirmed email delivery;
- recovery reconciles operational delivery state with the provider side-effect journal without reviving cancelled or superseded work;
- attendance remains independent;
- attendee-list privacy is configured and verified;
- every session has an authoritative mapping that is read-validated before delivery;
- production rollback and token-revocation steps are documented;
- migration 0238 and participant-profile activation remain untouched.

### Separate readiness gates

**Calendar invitation readiness requires:**

- the registration, email verification, immutable identity snapshot/event history, delivery, mapping, lease, provider-operation gate, reconciliation, privacy, and admin controls pass their approved tests;
- Google Calendar accepts attendee updates for the exact mapped events;
- ambiguous provider outcomes enter `blocked_manual_review` after bounded reconciliation and block further notification-producing mutations until safely reconciled or manually resolved; and
- separate implementation approval authorizes Calendar invitation rollout.

**Automatic Meet admission readiness additionally requires:**

- Increment 0 establishes the actual organiser account, Meet edition, policies, API permissions, and supported access controls;
- invited and uninvited disposable external accounts demonstrate the required behavior;
- attendee-list privacy and Meet configuration are verified through the separate authenticated/audited workflow; and
- no workflow requires the solo facilitator to admit each invited participant.

## Implementation-readiness assessment

The design is ready for a separate implementation decision, with Calendar invitation readiness and automatic Meet admission readiness assessed independently.

**Calendar invitation readiness:** The design is structurally ready for separate implementation review when email verification, protected identity snapshots and event history, delivery records, provider-operation gating, authoritative mappings, leases, privacy controls, retry/reconciliation behavior, and admin monitoring are implemented and pass their own technical, security, privacy, and operational tests. This readiness does not depend on proving that Meet admits participants without knocking.

**Automatic Meet admission readiness:** Not ready. Increment 0 is not completed. The organiser address `karuejob@gmail.com` is known from read-only event inspection. Account type, Workspace status, Meet edition, administrator restrictions, availability of `TRUSTED` or `RESTRICTED`, invited external entry behavior, uninvited visitor behavior, and supported Calendar/Meet API permissions remain unverified. The required test uses a disposable event and two disposable external Google accounts. Until that test and later admission tests pass, the design must not claim automatic admission or authorize production Meet configuration dependent on it.

A Calendar invitation confirms only that Google accepted an attendee update. It does not guarantee admission without knocking, and a failure of Increment 0 does not by itself invalidate independently approved Calendar invitation functionality.

**Production readiness:** Not ready. No production invitation, Calendar mutation, Meet setting change, or programme publication is authorised by this design. Migration 0238, unified participant-profile activation, PR #1808, Gate 3, Gate 4, and Gate 5 remain excluded.

## Four-point design-review resolution table

| Review issue | Resolution |
|---|---|
| Duplicate-notification race | A delivery generation may have only one open provider operation. `submitted` or `unknown` blocks another `sendUpdates=all` mutation. Readback runs within a bounded 15-minute reconciliation window. Persistent ambiguity transitions the delivery to `blocked_manual_review`; lease expiry cannot make it retryable, and only authorised resolution or a supported provider idempotency result can permit exit. |
| Calendar invitation versus Meet admission readiness | These are independent gates. Calendar invitation readiness can be approved on its own technical, privacy, security, and operational evidence. Automatic Meet admission requires Increment 0 and later invited/uninvited external-account tests. A Calendar invitation does not guarantee entry without knocking. |
| Attendance cancellation state | Registration cancellation changes registration state; invitation cancellation stops pending invitation work; neither changes attendance. Attendance corrections are separate authorised and audited operations. |
| Identity immutability | Email identity rows are immutable verified snapshots. A separate append-only identity-event table records verification, supersession, revocation, and approved redaction while preserving original verification evidence and delivery references. |

**Increment 0 remains unverified.** No production invitation, Calendar mutation, Meet setting change, or programme publication is authorised by this design.

## References

[1]: https://developers.google.com/workspace/calendar/api/v3/reference/events/update "Google Calendar API Events: update"
[2]: https://developers.google.com/workspace/meet/api/reference/rest/v2/spaces "Google Meet REST API Spaces"
[3]: https://support.google.com/meet/answer/16229038?hl=en&co=GENIE_PLATFORM%3DDesktop "Google Meet host management"
