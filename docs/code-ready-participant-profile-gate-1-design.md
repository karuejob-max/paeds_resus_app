# Gate 1 — Unified Code Ready Participant Profile Technical Design

**Status:** Gate 1 design for review and approval.

**Implementation status:** Design only. No application code, database schema, migration, user interface, analytics, or production data was modified.

**Approved principle:** One participant, one evolving authenticated and participant-confirmed profile, multiple entry points, and reliable historical data.

## 1. Design decisions

### 1.1 One logical participant profile

The canonical participant profile is a logical combination of:

1. The existing authenticated `users` row for identity and contact information.
2. A new `codeReadyParticipantProfiles` row for current Code Ready professional and affiliation information.
3. A new append-only profile revision table for approved changes.

This avoids creating a second identity record while preventing the `users` table from becoming a mixed store for current profile, historical event, institutional membership, and financial data.

The profile is current and editable. It is not the source of truth for historical campaign, attendance, conversion, or enrolment attribution.

For current Code Ready professional classification, `codeReadyParticipantProfiles` is the single authoritative source. The existing `users.cadre` and `users.cadreOther` fields are compatibility projections for legacy features only; they are not a second Code Ready profile. Code Ready reads use the dedicated profile. During Gate 2, every Code Ready profile write will update the dedicated profile and the compatibility projection in one transaction. Legacy features that write `users.cadre` directly will not silently change the Code Ready profile; they must be migrated to the profile service or reported as compatibility drift until retired. If the two records disagree, the Code Ready profile wins for Code Ready journeys and reporting.

### 1.2 Historical snapshots are immutable

Each community registration and each paid Code Ready enrolment receives its own point-in-time participant snapshot. Later profile edits never rewrite those snapshots.

Historical records may still contain operational state transitions such as attendance, cancellation, verified claim, payment, or completion. Those transitions do not change the original cadre, county, facility, or affiliation snapshot.

### 1.3 Identity linking remains explicit

A guest community registration is linked to a user only through the existing verified claim process. Names, email similarity, phone similarity, facility selection, and payment activity are never sufficient for automatic identity matching.

After a verified claim, the participant’s approved community information may prefill the current profile and paid enrolment form. The participant confirms or edits it; no stale snapshot silently overwrites the profile.

### 1.4 Community affiliation is not institutional membership

A selected MFL facility is a participant-declared affiliation or opportunity signal. It does not create:

- an institutional account;
- staff membership;
- a facility-link request;
- a roster row;
- institutional access;
- a role or permission;
- administrator notification; or
- proof of employment, clinical readiness, or purchase intent.

Professional classification, county, and affiliation in the current profile are **authenticated and participant-confirmed** data, not verified qualifications, verified employment, or verified institutional membership. Account verification and an explicit community-registration claim establish account identity/linkage only; they do not establish professional qualifications, employment, or institutional membership.

### 1.5 Affiliation and attribution resolution states

The schema and future APIs keep participant affiliation status separate from attribution-source resolution:

| State | Meaning |
|---|---|
| `not_provided` | No affiliation information has been provided. |
| `not_affiliated` | The participant explicitly declares no institutional affiliation. |
| `self_declared` | The participant has declared an affiliation, whether through an MFL facility or an allowed free-text label. |
| `unresolved` | The system cannot establish the authoritative attribution source. This is an attribution-resolution state, not a participant affiliation declaration. |

`unresolved` must never be stored as or interpreted as `not_affiliated`. A resolved participant may have `affiliationStatus = not_affiliated`.

## 2. Exact proposed schema

The names below are proposed implementation names. All timestamps are UTC database timestamps; reporting converts them to the selected reporting timezone, normally EAT for Kenya operational reports.

### 2.1 Existing `users` table — identity/contact anchor

The logical participant profile continues to use the existing `users` table for identity and contact fields:

| Field | Type/status | Ownership |
|---|---|---|
| `id` | Existing integer primary key | Canonical person identity |
| `name` | Existing text nullable | Current account name; edits follow existing account controls |
| `email` | Existing varchar nullable | Current account contact; verified claim evidence may use it |
| `phone` | Existing varchar nullable | Current account contact; verified claim evidence may use it |
| `cadre` | Existing varchar nullable | Compatibility field for existing platform features; synchronized only through explicit profile policy |
| `cadreOther` | Existing varchar nullable | Compatibility field; never historical truth |
| `providerType` | Existing enum nullable | Broad compatibility category; not the Code Ready analytics taxonomy |
| `updatedAt` | Existing timestamp | Current identity/profile update timestamp |

No second name, email, or phone identity should be added to `codeReadyParticipantProfiles` unless a later design proves a specific Code Ready need. The profile API can return these existing `users` fields as part of the combined participant profile.

### 2.2 `codeReadyParticipantProfiles` — one current profile per user

```text
codeReadyParticipantProfiles
----------------------------
id                         INT AUTO_INCREMENT PRIMARY KEY
userId                     INT NOT NULL UNIQUE
cadre                      VARCHAR(128) NULL
cadreOther                 VARCHAR(128) NULL
cadreTaxonomyVersion       VARCHAR(32) NULL
county                     VARCHAR(120) NULL
affiliationStatus          ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided'
kmhflFacilityId            INT NULL
affiliationLabel           VARCHAR(255) NULL
profileVersion             INT NOT NULL DEFAULT 1
lastConfirmedAt            TIMESTAMP NULL
createdAt                  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
updatedAt                  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
```

Required constraints and indexes:

- Unique index on `userId`.
- Index on `(kmhflFacilityId, updatedAt)`.
- Index on `(county, updatedAt)`.
- Index on `(cadre, updatedAt)`.
- Foreign-key-style validation of `kmhflFacilityId` against an operational `kmhflFacilities.id` at write time. Follow the repository’s existing migration conventions regarding database-level foreign keys.
- `kmhflFacilityId` is nullable.
- `affiliationStatus = not_affiliated` requires `kmhflFacilityId = NULL` and `affiliationLabel = NULL`.
- `affiliationStatus = self_declared` may have an MFL ID, a free-text label, or both.
- `affiliationStatus = not_provided` means no affiliation information has been provided and remains eligible for every Code Ready route.

Interpretation:

- `cadre` and `cadreOther` are current self-described professional classification.
- `county` is the participant’s current declared county, not necessarily an employment county.
- `kmhflFacilityId` is an optional current declared affiliation.
- `affiliationLabel` supports a legitimate non-registry facility or descriptive affiliation without creating a new facility directory.
- `profileVersion` increments on every approved participant-profile change.
- `lastConfirmedAt` records the last time the participant reviewed or confirmed the profile.

The profile is not evidence of employment, institutional membership, or readiness. `county` is participant-declared; `kmhflFacilityId` and `affiliationLabel` are participant-declared affiliation signals. Verified institutional membership and institutional readiness remain separate institutional-domain concepts.

The profile table does not contain institutional roles, membership, verification status, department permissions, or roster state.

### 2.3 `codeReadyParticipantProfileRevisions` — append-only approved profile history

```text
codeReadyParticipantProfileRevisions
------------------------------------
id                         BIGINT AUTO_INCREMENT PRIMARY KEY
profileId                 INT NOT NULL
userId                    INT NOT NULL
revisionNumber            INT NOT NULL
changeSource              ENUM('community_claim','paid_enrolment','profile_edit','admin_correction') NOT NULL
actorUserId               INT NULL
cadre                     VARCHAR(128) NULL
cadreOther                VARCHAR(128) NULL
cadreTaxonomyVersion      VARCHAR(32) NULL
county                    VARCHAR(120) NULL
affiliationStatus         ENUM('not_provided','not_affiliated','self_declared') NOT NULL
kmhflFacilityId           INT NULL
affiliationLabel          VARCHAR(255) NULL
previousRevisionId        BIGINT NULL
changeReason              VARCHAR(500) NULL
confirmedAt               TIMESTAMP NOT NULL
createdAt                 TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
```

Required constraints and indexes:

- Unique index on `(profileId, revisionNumber)`.
- Index on `(userId, confirmedAt)`.
- Index on `(kmhflFacilityId, confirmedAt)`.
- Index on `(county, confirmedAt)`.
- Index on `(cadre, confirmedAt)`.
- `actorUserId` is the authenticated participant for self-service changes, or an authorised admin for a documented correction.
- A revision is append-only. Corrections create another revision; they do not update or delete the prior revision.
- `previousRevisionId` creates an auditable chain.
- `confirmedAt` is the effective profile confirmation time for current-profile history. Historical event attribution uses event snapshots, not an inferred revision when a snapshot exists.

Append-only enforcement is required at both layers. The application repository will expose inserts only for this table and will reject update/delete operations. The database role used by the application should have INSERT/SELECT access but no UPDATE/DELETE access to revision rows; where the deployed MySQL/TiDB capability supports it, defensive UPDATE and DELETE triggers should raise an error. Administrative corrections append a complete new revision with `changeSource = admin_correction`, the acting admin, a mandatory reason, and `previousRevisionId`; they never edit or delete the earlier row. Gate 2 tests must attempt direct update/delete through the application path and the migration/database test role, verify rejection, and verify that the revision chain and prior values remain unchanged.

A revision stores the complete profile state, not only changed fields. This makes reconstruction deterministic and avoids dependence on a mutable “before” record.

### 2.4 Community registration snapshot fields

The existing `codeReadyCommunityRegistrations` row remains the registration/event record. The following fields should be added in the next implementation gate, alongside the already-shipped canonical cadre fields:

```text
kmhflFacilityId              INT NULL
facilityNameSnapshot         VARCHAR(255) NULL
facilityCodeSnapshot         VARCHAR(64) NULL
facilityCountySnapshot       VARCHAR(120) NULL
affiliationStatusSnapshot    ENUM('not_provided','not_affiliated','self_declared') NOT NULL DEFAULT 'not_provided'
affiliationLabelSnapshot     VARCHAR(255) NULL
profileSource                ENUM('guest_registration','claimed_profile_review') NOT NULL DEFAULT 'guest_registration'
snapshotVersion              VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1'
```

Existing fields retain their current purpose:

- `userId` and `claimedAt` record explicit identity linking and claim state.
- `professionalCategory` preserves the original submitted label.
- `cadre`, `cadreOther`, and `cadreTaxonomyVersion` preserve the canonical classification selected at registration.
- `county` preserves the submitted registration county.
- `institution` preserves the original free-text institution value for compatibility.
- Campaign fields preserve first-touch or captured campaign attribution according to the existing contract.

The MFL display snapshots are intentionally stored even when `kmhflFacilityId` is present. The registry name, code, county, or operational status may change later; historical reporting must display what was recorded at the time.

Community registration snapshot constraints:

- The selected MFL ID is validated server-side against an operational registry row at registration.
- Existing legacy free-text institutions are not automatically matched to MFL facilities.
- A later claim or profile edit never rewrites these fields.
- The registration may be linked to a user, but it does not become a copy of the current profile.

### 2.5 `codeReadyEnrolmentSnapshots` — paid journey snapshot

`codeReadyEnrollments` remains the mutable learner-level payment/progression row. A separate snapshot table records the participant information used when entering or confirming paid Code Ready.

```text
codeReadyEnrolmentSnapshots
---------------------------
id                         BIGINT AUTO_INCREMENT PRIMARY KEY
codeReadyEnrollmentId     INT NOT NULL
userId                    INT NOT NULL
snapshotType              ENUM('initial_enrolment','profile_refresh','admin_correction') NOT NULL
sourceRoute               ENUM('community_claim','direct_paid','returning_participant') NOT NULL
sourceCommunityRegistrationId INT NULL
profileRevisionId         BIGINT NULL
cadre                      VARCHAR(128) NULL
cadreOther                 VARCHAR(128) NULL
cadreTaxonomyVersion       VARCHAR(32) NULL
county                     VARCHAR(120) NULL
affiliationStatus          ENUM('not_provided','not_affiliated','self_declared') NOT NULL
affiliationLabel           VARCHAR(255) NULL
kmhflFacilityId            INT NULL
facilityNameSnapshot       VARCHAR(255) NULL
facilityCodeSnapshot       VARCHAR(64) NULL
facilityCountySnapshot     VARCHAR(120) NULL
confirmedByUserId          INT NOT NULL
confirmedAt                TIMESTAMP NOT NULL
snapshotVersion            VARCHAR(32) NOT NULL DEFAULT 'code-ready-profile-v1'
createdAt                  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
```

Required constraints and indexes:

- Index on `(codeReadyEnrollmentId, confirmedAt)`.
- Index on `(userId, confirmedAt)`.
- Index on `(kmhflFacilityId, confirmedAt)`.
- Index on `(county, confirmedAt)`.
- Index on `(cadre, confirmedAt)`.
- Index on `(sourceRoute, confirmedAt)`.
- Optional unique constraint only if the product decides that one exact initial snapshot is allowed per enrolment. Profile refreshes must remain permitted.

A paid enrolment snapshot is created only after the participant confirms the prefilled or newly entered information. Payment status remains in `codeReadyEnrollments` and `codeReadyPaymentEntries`; the snapshot does not establish payment.

### 2.6 Attendance and engagement records

Attendance-level attribution is mandatory for historical engagement reporting. The fields below belong on the participant/event records that represent attendance, not on the current participant profile.

#### Community attendance owner: `codeReadyCommunityAttendance`

`codeReadyCommunityAttendance` is the authoritative current attendance record for one community registration/session participation. Each row receives the immutable attribution snapshot at the time attendance is first recorded. `codeReadyCommunityAttendanceHistory` remains the append-only state-transition audit trail and references this attendance row; it does not replace the attribution snapshot.

Required additional fields on `codeReadyCommunityAttendance`:

```text
participantUserIdAtAttendance  INT NULL
cadreSnapshotAtAttendance     VARCHAR(128) NULL
cadreOtherSnapshotAtAttendance VARCHAR(128) NULL
cadreTaxonomyVersionAtAttendance VARCHAR(32) NULL
countySnapshotAtAttendance    VARCHAR(120) NULL
affiliationStatusAtAttendance  ENUM('not_provided','not_affiliated','self_declared') NOT NULL
kmhflFacilityIdAtAttendance   INT NULL
facilityNameAtAttendance      VARCHAR(255) NULL
facilityCodeAtAttendance      VARCHAR(64) NULL
facilityCountyAtAttendance    VARCHAR(120) NULL
affiliationLabelAtAttendance   VARCHAR(255) NULL
attributionSource              ENUM('community_registration','unresolved') NOT NULL
attributionSourceId            BIGINT NULL
snapshotVersion                VARCHAR(32) NOT NULL
attributedAt                   TIMESTAMP NOT NULL
attendanceAttributionKey       VARCHAR(128) NOT NULL UNIQUE
```

For community attendance, `attributionSource` is `community_registration` when the registration source is available and `attributionSourceId` is the registration ID. If the source registration cannot be established, the value is `unresolved` and `attributionSourceId` is null; this does not mean the participant declared `not_affiliated`. There is no legitimate current workflow in which paid enrolment is the attribution source for a community attendance record. If the participant changes their current affiliation after registration but before attending, attendance still uses the registration snapshot because it represents the participant’s declared affiliation for that event. The current profile is never consulted for historical attribution.

#### Paid Code Ready activity owners

Repository verification changes the ownership decision as follows:

- `codeReadyTeamMembers` is **persistent team membership/seat history**, not attendance. Its `activeUserId` unique index deliberately permits one active team per learner while retaining `moved` and `left` history. It must not receive activity-attendance snapshots and must not be counted as repeat activity engagement.
- `codeReadyTeamSessions` is a **booked team simulation session**, not participant attendance. It stores the team, scheduled time, scenario, room code, and session status.
- `acls_team_rooms` is the actual **individual team simulation activity instance** opened from a booked session. `acls_team_members` records the participants who join that particular room and is therefore the current participant-to-activity attendance association. `acls_team_answers` records participant responses within the room and is assessment evidence, not a substitute for room participation.
- `codeReadyHandsOnDays` is a **team hands-on day event**. `codeReadyHandsOnResults` is the actual participant-day record created/updated when an instructor saves a learner’s hands-on assessment. Its row represents participant assessment/participation evidence; `signedOffAt` separately represents successful completion/sign-off. A result row must never be counted as successful completion merely because it exists.

Therefore, the paid activity attribution snapshot belongs on `acls_team_members` for individual team simulation participation and on `codeReadyHandsOnResults` for participant-level hands-on assessment evidence. It does not belong on `codeReadyTeamMembers`.

#### Verified `acls_team_members` lifecycle

Repository paths verified for this lifecycle:

- `server/lib/acls-team-ddl.ts`: creates `acls_team_members` with `room_id`, `user_id`, `role`, `joined_at`, unique `(room_id, user_id)`, and unique `(room_id, role)`.
- `server/routers/acls-team.ts:create`: inserts the host row immediately after creating a room.
- `server/routers/acls-team.ts:join`: loads existing room members, returns `rejoined: true` without inserting when the user already belongs to the room, and inserts a row only after room/team/paid-access/age/status/role checks pass.
- `server/routers/acls-team.ts:state` and `answer`: require the user to be present in the room-member rows before exposing or accepting activity interactions.
- `server/routers/code-ready.ts:openSessionRoom`: creates the room for a booked `codeReadyTeamSessions` row and inserts the host into `acls_team_members`.

The current row therefore reliably means **the participant joined or opened a specific simulation room**. It does not prove that the participant stayed for the whole activity, answered every required step, passed, or completed the session. The current model has no participant departure operation, `leftAt`, or abandoned-member status. Failed joins create no row. A participant who joins and abandons leaves the membership row in place; the room may later remain incomplete or expire through the room lifecycle. Rejoining the same room is idempotent and cannot create a second row because `(room_id, user_id)` is unique.

The smallest Gate 1 correction is semantic: call this measure **team simulation activity participation/join**, not verified attendance. Gate 2 may add `participationStatus`/`endedAt` or a dedicated participant attendance state only if the product requires confirmed presence beyond joining. The immutable attribution snapshot may still be stored on this row because it identifies one participant in one room; it must not be interpreted as completion or success.

The common paid activity attribution fields are:

```text
participantUserIdAtActivity       INT NOT NULL
cadreSnapshotAtActivity           VARCHAR(128) NULL
cadreOtherSnapshotAtActivity     VARCHAR(128) NULL
cadreTaxonomyVersionAtActivity   VARCHAR(32) NULL
countySnapshotAtActivity          VARCHAR(120) NULL
affiliationStatusAtActivity       ENUM('not_provided','not_affiliated','self_declared') NOT NULL
kmhflFacilityIdAtActivity         INT NULL
facilityNameAtActivity            VARCHAR(255) NULL
facilityCodeAtActivity            VARCHAR(64) NULL
facilityCountyAtActivity          VARCHAR(120) NULL
affiliationLabelAtActivity        VARCHAR(255) NULL
attributionSource                 ENUM('paid_enrolment','unresolved') NOT NULL
snapshotVersion                   VARCHAR(32) NOT NULL
attributedAt                      TIMESTAMP NOT NULL
paidEnrolmentSnapshotId           BIGINT NULL
attributionResolution             ENUM('resolved','unresolved') NOT NULL
activityAttributionKey            VARCHAR(128) NOT NULL UNIQUE
```

`paidEnrolmentSnapshotId` is the explicit immutable reference to `codeReadyEnrolmentSnapshots.id`. It is nullable only when `attributionResolution = unresolved`; it must never ambiguously point to `codeReadyEnrollments.id`. When resolved, `attributionSource` is `paid_enrolment` and the snapshot reference is required. When unresolved, `attributionSource` is `unresolved`, `paidEnrolmentSnapshotId` is null, and the record means that the system could not establish the paid enrolment snapshot—not that the participant declared no affiliation. A resolved participant may still have `affiliationStatusAtActivity = not_affiliated`.

For `acls_team_members`, `activityAttributionKey` is scoped to the room participant, such as `team-room:{roomId}:user:{userId}`. For `codeReadyHandsOnResults`, the existing unique `(dayId, userId)` record is the activity idempotency boundary, with a corresponding key such as `hands-on-day:{dayId}:user:{userId}`. Neither key is constrained by `codeReadyTeamMembers.oneActiveTeam`, so a participant can have one immutable snapshot for every distinct simulation room and every distinct hands-on day. `paidEnrolmentSnapshotId` should be validated with a foreign key where repository conventions and the deployed database support it; otherwise the service must validate the referenced immutable snapshot in the same transaction.

The paid activity snapshot is copied from the confirmed paid enrolment snapshot when the participant joins the room or when the hands-on result row is first created. If the source snapshot cannot be resolved, the record is `unresolved` and excluded from facility-attributed reporting rather than guessed. Payment state remains in `codeReadyEnrollments` and `codeReadyPaymentEntries`; activity records carry participation/assessment attribution, not payment authority.

Each repeat community attendance, team simulation room participation, or paid hands-on day receives its own event-row snapshot. A state or assessment correction changes the relevant current state/result and is recorded in the relevant history/audit mechanism; it never changes the attribution fields. `attendanceAttributionKey` and `activityAttributionKey` make retries idempotent: repeating the same create request returns or reuses the existing participant/activity row, while a genuinely new room or hands-on day has a new key.

Future analytics must count these concepts separately:

1. **Team membership:** rows in `codeReadyTeamMembers`, grouped by active/history status. Not attendance and not repeat engagement.
2. **Team activity attendance:** distinct `acls_team_members` participants per `acls_team_rooms` activity, with repeat engagement measured across distinct rooms.
3. **Hands-on attendance/assessment evidence:** participant rows in `codeReadyHandsOnResults` for a hands-on day, or a future explicit attendance row if the product later needs attendance independent of an assessment attempt.
4. **Assessment result:** marks/checklist/video and any review outcome attached to `codeReadyHandsOnResults` or `acls_team_answers`.
5. **Completion/sign-off:** `codeReadyHandsOnResults.signedOffAt` and the existing completion/sign-off records; never inferred from membership, room joining, result-row existence, or attendance alone.

For anonymous participants, `participantUserIdAtAttendance` remains null. Their exact person-level identity remains unresolved unless they later claim the registration. A later claim may connect the person to the existing event, but it does not rewrite the event’s cadre, county, facility, or attribution source. Contact-normalized estimates may be used only when explicitly labelled as estimates and never as authoritative conversion joins.

## 3. Field-by-field ownership matrix

| Data element | Current participant profile | Profile revision | Community registration snapshot | Paid enrolment snapshot | Attendance/engagement record |
|---|---:|---:|---:|---:|---:|
| Account identity/user ID | `users.id` | `userId` | Nullable `userId` after explicit claim | Required `userId` | Nullable until claim |
| Name | `users.name` | Not duplicated; revision metadata identifies actor | Existing registration name snapshot | Add only if paid certificate/legal display requires a separate confirmed snapshot | Not required |
| Email | `users.email` | Not duplicated; account audit identifies actor | Existing optional registration email | Not required unless payment/certificate process needs confirmed contact snapshot | Not required |
| Phone | `users.phone` | Not duplicated; account audit identifies actor | Existing optional registration phone | Not required unless payment process needs confirmed contact snapshot | Not required |
| Broad provider type | `users.providerType` | Only if explicitly changed by an existing profile workflow | Not authoritative | Not authoritative | Not authoritative |
| Canonical cadre | Current `cadre` | Full state per revision | `cadre` snapshot | `cadre` snapshot | Required attendance snapshot |
| Cadre-other/specialty | Current `cadreOther` | Full state per revision | `cadreOther` snapshot | `cadreOther` snapshot | Required attendance snapshot |
| Taxonomy version | Current profile | Full state per revision | Registration taxonomy version | Enrolment snapshot version | Required attendance/activity snapshot |
| County | Current profile | Full state per revision | Registration county | Enrolment county | Required attendance/activity snapshot |
| Free-text affiliation | Current `affiliationLabel` | Full state per revision | Existing `institution` plus snapshot label | Enrolment snapshot label | Required attendance/activity snapshot |
| MFL facility ID | Current nullable ID | Full state per revision | Nullable ID plus display snapshots | Nullable ID plus display snapshots | Required attendance/activity snapshot |
| Facility name/code/county | Registry-derived current display only | Full state where confirmed | Immutable display snapshots | Immutable display snapshots | Immutable attendance/activity snapshot |
| Affiliation status | Current status | Full state per revision | Snapshot status | Snapshot status | Required snapshot status/source |
| Attendance attribution key/source | No | No | Registration source | Explicit `paidEnrolmentSnapshotId` | `codeReadyCommunityAttendance`, `acls_team_members`, or `codeReadyHandsOnResults` |
| Attendance/result correction state | No | No | Registration relation | Enrolment/activity relation | Current state plus existing history/audit; attribution fields immutable |
| Institutional membership | Never stored here | Never stored here | Never stored here | Never stored here | Never stored here |
| Attendance/participation state | No | No | Existing registration relation | No | Community attendance state/history; room participation in `acls_team_members`; hands-on participant record in `codeReadyHandsOnResults` |
| Explicit Code Ready interest | No | No | Existing interest fields | No; paid enrolment is a separate stage | No |
| Payment state | No | No | No | No; authoritative in enrolment/payment ledger | No |
| Completion/sign-off | No | No | No | No | Existing hands-on/completion records |
| Campaign attribution | No | No | Existing registration attribution | Paid acquisition attribution may be added separately if needed | No |

### 3.1 Meaning and limitations of affiliation data

The platform must use precise labels in storage, APIs, exports, and future dashboards:

- **Participant-declared county:** where the participant says they are currently based or practising. It is not proof of residence, employment, or facility location.
- **Participant-declared hospital affiliation:** a participant-selected MFL facility or free-text affiliation signal. It is not proof that the participant works there, is rostered there, or has authority to speak for it.
- **Verified institutional membership:** a separate institutional-domain relationship created only through the approved institutional onboarding and verification process. It is never created by community registration, profile entry, attendance, payment, or MFL selection.
- **Institutional readiness:** a separate measured or verified institutional outcome. It cannot be inferred from registrations, attendance, cadre, county, affiliation, repeat engagement, or purchase activity alone.

Hospital-level engagement reports may use participant-declared affiliation as a clearly labelled engagement signal. They must not label it as hospital readiness, employment, membership, or purchasing intent.

## 4. Data flows

### 4.1 Community-first: registration to claim to paid enrolment

```text
Visitor
  -> /code-ready-community
  -> selects canonical cadre
  -> optionally selects MFL facility
  -> enters county and optional free-text affiliation
  -> anonymous community registration snapshot
  -> attendance and explicit interest remain separate
  -> participant creates/signs into account
  -> claimRegistration verifies email or phone evidence
  -> registration.userId is set; no profile overwrite occurs
  -> paid Code Ready entry reads verified registration snapshot
  -> participant reviews/edits proposed current profile
  -> approved profile revision is written
  -> paid enrolment snapshot is written
  -> codeReadyEnrollments/payment ledger progress independently
```

The participant does not re-enter unchanged information. The review step is still required because a historical registration may be stale.

### 4.2 Direct paid enrolment

```text
Visitor creates/signs into account
  -> paid Code Ready entry asks for canonical cadre and county
  -> optional MFL facility and optional non-registry affiliation
  -> existing participant profile is prefetched if present
  -> participant reviews/edits information
  -> profile created or updated with a revision
  -> paid enrolment snapshot written
  -> payment and Code Ready progression proceed
```

No community registration is created solely to support analytics. Direct-paid participants are eligible without a hospital affiliation.

### 4.3 Returning participant update

```text
Participant opens profile or paid Code Ready entry
  -> current profile displayed
  -> participant changes cadre, county, or affiliation
  -> server validates taxonomy and MFL ID
  -> complete new profile revision appended
  -> current profile updated atomically
  -> future enrolment snapshots use new state
  -> prior community/enrolment/attendance snapshots remain unchanged
```

The update must be transactional: either the profile and revision are both written, or neither is written.

## 5. Historical reporting rules

### 5.1 Attribution hierarchy

When reporting a historical event, use the most specific immutable snapshot available:

1. Community registration snapshot for acquisition and registration reporting.
2. `codeReadyCommunityAttendance` attribution snapshot for community participation reporting.
3. `acls_team_members` activity attribution snapshot for paid team simulation participation.
4. `codeReadyHandsOnResults` activity attribution snapshot for paid hands-on assessment/participation reporting.
5. Paid enrolment snapshot for direct-paid entry and paid journey reporting.
6. A dated profile revision only as a fallback for events that predate snapshots, clearly labelled as reconstructed.
7. Current profile only for current-state reports, never as a substitute for historical attribution.

### 5.2 Example

A participant registers for a community session in January while affiliated with Hospital A and classified as Registered Nurse. In March they move to Hospital B and update their profile. In April they pay for Code Ready.

- January community campaign report: Hospital A, Registered Nurse.
- January attendance report: Hospital A, Registered Nurse.
- April paid enrolment report: Hospital B, unless the participant confirms Hospital A for the paid enrolment snapshot.
- Current participant profile report: Hospital B.
- Historical January reports are never rewritten to Hospital B.

### 5.3 Person-level deduplication

For linked participants, deduplicate by `userId` before grouping. A person with five sessions is one participant, five registration events, and potentially one repeat participant.

For unlinked participants, report registrations and attendance events separately, show identity coverage, and do not claim exact cross-session person counts unless the identity was explicitly resolved.

## 6. Migration and legacy-data strategy

### 6.1 Migration order

No migration is part of Gate 1. After Gate 1 approval, the implementation sequence should be:

1. Add current profile and revision tables.
2. Add nullable MFL and display-snapshot fields to community registrations.
3. Add paid enrolment snapshot table.
4. Add mandatory attribution snapshot fields and idempotency keys to `codeReadyCommunityAttendance`; keep `codeReadyCommunityAttendanceHistory` for state transitions only.
5. Add paid activity attribution fields, explicit nullable `paidEnrolmentSnapshotId`, resolution status, and room-participant idempotency keys to `acls_team_members`; add the same participant-day fields and explicit snapshot reference to `codeReadyHandsOnResults`. Do not use `codeReadyTeamMembers` or community attendance tables for paid activity participation.
6. Add referential-integrity validation for `paidEnrolmentSnapshotId`, with unresolved rows explicitly null and excluded from attributed reporting.
7. Add indexes and server validation.
8. Add profile service and transactional revision writes, including the `users.cadre`/`users.cadreOther` compatibility projection.
9. Backfill only safe structural values, never ambiguous participant classifications or facility affiliations.
10. Integrate community claim prefill.
11. Integrate direct-paid profile capture.
12. Add historical reporting contracts that prohibit current-profile joins for event attribution.

Migrations must be additive and idempotent, following the repository’s existing migration convention.

### 6.2 Existing users

Existing users receive no invented profile values. A profile row may be created lazily when the user first enters Code Ready, or through a carefully scoped idempotent backfill containing only explicitly safe existing values such as `users.cadre` and `users.cadreOther`. The preferred initial strategy is lazy creation to avoid silently asserting current county or affiliation.

### 6.3 Existing community registrations

- Preserve all existing rows and original labels.
- Preserve already-shipped canonical cadre fields where present.
- Leave MFL fields null for legacy rows unless the participant explicitly selects a facility later.
- Do not infer MFL facilities from free-text institution names.
- Do not infer canonical cadre from ambiguous legacy labels.
- Keep unresolved classifications and affiliations visible in data-quality reporting.

### 6.4 Existing paid learners

Existing `codeReadyEnrollments` rows do not receive invented county, cadre, or affiliation snapshots. A paid learner can establish or confirm their current profile the next time they enter the profile or Code Ready journey. Historical paid reporting before the snapshot exists must be labelled as unavailable or reconstructed from explicitly documented evidence.

Existing paid team or hands-on records likewise receive no guessed historical affiliation. If their participant-level activity record lacks an attribution snapshot, reporting marks it as unresolved or unavailable rather than joining to the current profile.

## 7. Privacy and access controls

### 7.1 Data minimisation

- Affiliation is optional.
- Unaffiliated participants are fully eligible.
- Store MFL ID and necessary display snapshots, not unnecessary employment evidence.
- Do not expose private contact information in aggregate opportunity views.
- Keep participant-declared affiliation distinct from verified employment or institutional membership.

### 7.2 Role boundaries

| Surface | Allowed data |
|---|---|
| Participant | Own current profile, own revisions in understandable form, own linked community history, own paid journey |
| Platform Admin aggregate | Counts, denominators, trends, identity coverage, facility/county/cadre aggregates |
| Platform Admin person-level | Explicitly permission-controlled operational review, audited access, minimum necessary PII |
| Institution administrator | No community participant detail by default; only authorised institutional data and explicitly approved aggregate opportunity views if later designed |
| Public | No participant, profile, facility-opportunity, or conversion data |

MFL affiliation must never expand the participant’s institutional permissions.

### 7.3 Auditability

Profile edits, admin corrections, profile reads exposing person-level data, and any future facility-opportunity export should be auditable with actor, timestamp, procedure, and scope.

## 8. Index and query design

Required first-order indexes:

- `codeReadyParticipantProfiles.userId` unique.
- Profile current-state indexes on `(kmhflFacilityId, updatedAt)`, `(county, updatedAt)`, and `(cadre, updatedAt)`.
- Revision indexes on `(userId, confirmedAt)`, `(kmhflFacilityId, confirmedAt)`, `(county, confirmedAt)`, and `(cadre, confirmedAt)`.
- Community registration indexes on existing `userId`, session, cadre, interest, plus `(kmhflFacilityId, createdAt)` and county where required.
- Paid snapshot indexes on `(userId, confirmedAt)`, `(codeReadyEnrollmentId, confirmedAt)`, `(kmhflFacilityId, confirmedAt)`, and `(sourceRoute, confirmedAt)`.
- Community attendance indexes on registration/session/state, `attributionSource`, `attributionSourceId`, and `attendanceAttributionKey`.
- Paid activity indexes on `paidEnrolmentSnapshotId`, `attributionResolution`, and `activityAttributionKey`; unresolved rows must remain distinguishable from resolved `not_affiliated` rows.
- Unique idempotency keys on each event-owner table, preventing retries from creating conflicting snapshots while allowing legitimate repeat sessions/days to create separate rows.

Analytics and reporting are Gate 4. Gate 1 only defines the keys and snapshot semantics needed to make later queries reliable.

## 9. Required Gate 2 test plan

### Schema and profile service

1. One profile row per `userId`.
2. Profile revision numbers are unique and sequential per profile.
3. Profile update and revision insert are atomic.
4. Failed validation writes neither profile nor revision.
5. MFL ID must refer to an operational registry facility.
6. `not_affiliated` cannot retain an MFL ID.
7. Unaffiliated participant remains eligible.
8. Existing institutional membership and permissions remain unchanged.

### Community-first flow

9. Anonymous registration with a valid canonical cadre succeeds; missing or invalid canonical cadre is rejected.
10. Anonymous registration works without facility affiliation.
11. Valid facility selection stores ID and display snapshot.
12. Explicit claim links only after verified evidence.
13. Claim does not overwrite the current profile automatically.
14. Claimed snapshot prefills paid entry without requiring re-entry.
15. Participant-approved edits create a profile revision and paid snapshot.
16. Original registration snapshot remains byte-for-byte unchanged.

### Direct-paid flow

17. Direct-paid learner sees the same cadre and county fields.
18. Direct-paid learner can skip affiliation.
19. Direct-paid learner can select a valid MFL facility.
20. Direct-paid learner can use a non-registry affiliation label.
21. Direct-paid learner does not receive a community registration automatically.
22. Existing profile values prefill and remain editable.

### Historical integrity

23. Changing current cadre does not change old community or paid snapshots.
24. Changing county does not change old snapshots.
25. Changing Hospital A to Hospital B does not move past attribution.
26. Profile revisions preserve complete prior state.
27. Current-profile reports and historical reports return intentionally different answers.
28. Linked community-first and direct-paid records count as one `userId`.
29. Anonymous registrations remain separate and identity coverage is visible.
30. Multiple attendance rows do not inflate unique linked participants.
31. Attendance copies cadre, county, and affiliation from the linked registration snapshot at attendance creation.
32. Changing the current profile before attendance does not change the attendance attribution snapshot.
33. Repeat attendance creates repeat engagement events while unique linked participants remain deduplicated.
34. Attendance without an authoritative source is marked unresolved and excluded from hospital-attributed counts.
35. Community attribution fields are owned by `codeReadyCommunityAttendance`, not only by attendance history.
36. `codeReadyTeamMembers` is counted as membership history only and is never counted as activity attendance.
37. Paid team simulation participation attribution is owned by `acls_team_members`, not `codeReadyTeamMembers` or community attendance.
38. Paid hands-on attendance/assessment attribution is owned by `codeReadyHandsOnResults`, not community attendance.
39. The attendance/activity snapshot includes `cadreOther`, taxonomy version, affiliation status, facility code, facility name, facility county, MFL ID, and affiliation label.
40. Hands-on result-row existence is not counted as successful completion; only `signedOffAt` and the established completion records count as completion.
41. Attendance/result state corrections do not modify immutable attribution fields.
42. Retrying the same community or paid activity creation is idempotent; a legitimate new room/day has a distinct attribution key.

### Paid team simulation lifecycle and snapshot references

43. Creating a room inserts exactly one host row in `acls_team_members`.
44. A successful participant join inserts exactly one `(room_id, user_id)` row.
45. Rejoining an existing room returns the existing participation and does not insert a second row.
46. Failed access, expired-room, non-lobby, duplicate-role, and non-team joins create no participant row.
47. An abandoned room-member row is not counted as completed or passed activity; it remains joined participation unless a future explicit status is added.
48. A participant can have distinct activity keys and snapshots for distinct rooms despite `codeReadyTeamMembers.oneActiveTeam`.
49. Resolved paid activity rows require a valid `paidEnrolmentSnapshotId` referencing `codeReadyEnrolmentSnapshots.id`.
50. Unresolved paid activity rows have `attributionResolution = unresolved`, `attributionSource = unresolved`, and null `paidEnrolmentSnapshotId`.
51. A resolved participant with `affiliationStatusAtActivity = not_affiliated` is not classified as unresolved.
52. Team membership, room participation, hands-on assessment evidence, assessment result, and completion/sign-off produce separate counts.

### Current-profile authority and revision integrity

53. Code Ready reads the dedicated participant profile when `users.cadre` disagrees.
54. A Code Ready profile update changes the compatibility fields transactionally.
55. Direct revision update/delete attempts are rejected at the application boundary.
56. Database permissions/triggers reject revision update/delete where supported.
57. Administrative correction appends a complete revision with actor and reason.

### Security, privacy, and meaning

58. Community affiliation cannot create institutional membership.
59. MFL selection cannot grant permissions.
60. Institution users cannot access platform-wide person-level data.
61. Aggregate views do not expose name, email, or phone.
62. Person-level profile reads are role-protected and audited.
63. Reports label participant-declared affiliation separately from verified membership and institutional readiness.

## 10. Gate 1 acceptance criteria

Gate 1 is complete when the reviewer accepts these decisions:

- `users` remains the identity/contact anchor; `codeReadyParticipantProfiles` is the current Code Ready profile layer.
- `codeReadyParticipantProfiles.cadre` and `cadreOther` are the sole authoritative current Code Ready classification; `users.cadre` and `users.cadreOther` are compatibility projections.
- Profile revisions are append-only complete-state records.
- Attendance records receive immutable attribution snapshots from the linked registration or paid enrolment event; unresolved attendance is never guessed into a hospital.
- `codeReadyTeamMembers` is membership history only; `acls_team_members` is room-join participation, not proof of completion.
- Paid activity records reference `codeReadyEnrolmentSnapshots.id` through explicit `paidEnrolmentSnapshotId`; unresolved attribution is separately represented and cannot mean `not_affiliated`.
- Community registrations and paid enrolments have immutable participant snapshots.
- MFL affiliation is optional, validated, and separate from institutional membership.
- Participant-declared county and affiliation are engagement signals, never proof of employment, membership, purchasing intent, or institutional readiness.
- Community claim is the only authoritative anonymous-to-user bridge.
- Direct-paid and community-first routes collect the same participant information.
- Historical reporting uses snapshots, not today’s profile.
- Existing legacy data is preserved and not guessed or silently backfilled.
- Gate 2 may begin only after these schema names, ownership rules, and snapshot boundaries are approved.

## 11. Implementation gates after Gate 1

- **Gate 2:** Schema, migration, and backend profile services.
- **Gate 3:** Community and paid enrolment journey integration.
- **Gate 4:** Institutional Opportunity Intelligence and conversion analytics.
- **Gate 5:** Controlled rollout and validation.

No Gate 2–5 work is included in this document’s implementation.
