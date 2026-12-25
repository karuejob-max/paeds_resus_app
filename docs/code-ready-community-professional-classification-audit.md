# Code Ready Community professional classification and conversion analytics audit

**Audit status:** Complete for professional classification and first-phase conversion analytics. The approved extension covering one evolving participant profile, immutable historical snapshots, direct-paid parity, optional MFL affiliation, and meaningful-engagement intelligence is documented in [the unified participant-profile investigation](./code-ready-community-unified-participant-profile-investigation.md). No application code or database schema was modified during that investigation.

**Decision:** Keep the existing community registration and explicit account-claim design. Do not create a second professional taxonomy. Before building cadre-level conversion analytics, add a historical, taxonomy-compatible classification snapshot to community registrations and connect claimed registrations to the existing user-based Code Ready records.

The current community page already supports free, unauthenticated registration. It stores a participant’s submitted professional category, attendance state, location, institution, and campaign fields. It does not yet reuse `CPD_CADRE_TAXONOMY`, and its current admin export cannot produce reliable cadre-level paid conversion or time-to-paid metrics.

## 1. Existing professional classification architecture

### Canonical taxonomy

The existing taxonomy is in `client/src/lib/cadre-taxonomy.ts`.

The main export is `CPD_CADRE_TAXONOMY`. The file also provides `getAllCadreValues()` and `ALL_STANDARD_SPECIALTIES`. The taxonomy includes the required groups:

- Medical students.
- Nursing students.
- Clinical Officer students.
- MOI, NOI, and COI.
- Medical Officers.
- Registered Nurses.
- Registered Clinical Officers.
- Consultants and specialist pathways.
- Other staff and other student categories.

The taxonomy is therefore suitable for Code Ready classification. A new Code Ready-specific taxonomy would create duplicate labels and make cross-program reporting harder.

### User profile fields

The user profile is defined in `drizzle/schema.ts`.

- `users.providerType` is a broad enum containing `nurse`, `doctor`, `pharmacist`, `paramedic`, `lab_tech`, `respiratory_therapist`, `midwife`, and `other`.
- `users.cadre` is a 128-character string.
- `users.cadreOther` is a 128-character string.
- `providerProfessionalRoles` is an additive role table with `userId`, `cadre`, `cadreOther`, `specialization`, `isPrimary`, `status`, and timestamps.

`providerType` is too broad for the requested Code Ready analysis. `cadre` and `cadreOther`, together with the existing taxonomy, are the appropriate classification layer.

### CPD registration flow

The authenticated CPD registration page is `client/src/pages/CpdRegister.tsx`.

It uses the reusable `CadreProgressiveSelector`, `CPD_CADRE_TAXONOMY`, and `ALL_STANDARD_SPECIALTIES`. It prefills the authenticated user’s name, email, phone, cadre, other-cadre value or subspecialty, department, and facility relationship where profile data exists.

The server workflow is in `server/routers/cpd.ts`, in the registration logic around lines 1440–1575. It:

1. Requires an authenticated user.
2. Validates cadre and subspecialty values.
3. Prevents duplicate registration by event and email.
4. Inserts a `cpdAttendees` row containing `cadre`, `cadreOther`, `userId`, contact details, department, and facility relationship.
5. Updates `users.cadre` and `users.cadreOther` only when the user’s cadre is empty.
6. Synchronizes a permanent facility department to the user profile. Locum and outreach registration do not overwrite the permanent department.

The CPD attendee table is `cpdAttendees` in `drizzle/schema.ts` around lines 7226–7286. It stores the classification on the attendee record as well as the optional `userId`.

`cpdAttendees.attendanceStatus` distinguishes registration from `checked_in` and `attendance_verified`. This is the correct pattern for historical event records.

### Profile synchronization finding

CPD registration can synchronize professional classification to the user profile, but only when `users.cadre` is empty. It does not generally replace an existing profile classification. The submitted cadre remains on the `cpdAttendees` record, so later profile changes do not rewrite historical CPD attendee classification.

This historical snapshot behavior should be reused for Code Ready Community.

## 2. Current Code Ready Community architecture

The public page is `client/src/pages/CodeReadyCommunity.tsx`. It is reachable without login through `/code-ready-community`.

The server router is `server/routers/community.ts`. The supporting schema is `drizzle/community-schema.ts`.

### Current registration path

`community.registerGuest` is a public procedure. It accepts:

- `sessionId`
- `fullName`
- Optional email and phone
- `professionalCategory`
- `county`
- Optional institution
- Promotional consent
- `campaignSource`
- `campaignMedium`
- `campaignName`
- `campaignTerm`
- `campaignContent`

The procedure normalizes email and phone, checks the session, enforces capacity, prevents a duplicate registration for the same session using normalized email or phone, inserts the registration, creates an attendance row, and records a tracking event.

The registration does not create an account. It does not update a user profile. It does not force the participant to authenticate. This matches the audit requirement for free community participation.

### Current community tables

`codeReadyCommunityProgrammes` stores the programme definition.

`codeReadyCommunitySessions` stores individual sessions.

`codeReadyCommunityRegistrations` stores one registration per participant per session. Important fields are:

- `id`
- `sessionId`
- Nullable `userId`
- `fullName`
- Optional `email` and `phone`
- Free-text `professionalCategory`
- `county`
- Optional `institution`
- Normalized email and phone
- Campaign source, medium, name, term, and content
- Registration status and timestamps
- `claimedAt`

`codeReadyCommunityAttendance` stores the current attendance state for a registration. The allowed states are `registered`, `checked_in`, `attended`, `no_show`, and `cancelled`.

`codeReadyCommunityAttendanceHistory` records every attendance state transition.

`codeReadyCommunityAccountClaims` records explicit account linking. It stores the registration, the authenticated `userId`, the evidence type, the verified evidence value, and the timestamp.

### Current account-linking behavior

`community.claimRegistration` is protected and requires an authenticated account.

The user selects email or phone as evidence. The server normalizes the signed-in account’s matching contact value and compares it with the normalized value captured at community registration. It refuses the claim if the values do not match. It also refuses a second claim for the same registration.

A successful claim sets `codeReadyCommunityRegistrations.userId`, records `claimedAt`, and inserts a `codeReadyCommunityAccountClaims` row.

The claim does not overwrite `users.cadre`, `users.cadreOther`, or other profile fields. This is the correct behavior. The community record should remain a historical event record, and account linking should not silently alter a professional profile.

## 3. Current flow diagrams

### CPD and profile flow

```mermaid
flowchart TD
    A[Authenticated user] --> B[CpdRegister.tsx]
    B --> C[CadreProgressiveSelector]
    C --> D[CPD_CADRE_TAXONOMY]
    B --> E[server/routers/cpd.ts]
    E --> F{Validate cadre and event rules}
    F -->|valid| G[Insert cpdAttendees snapshot]
    G --> H[Store userId and attendance status]
    G --> I{users.cadre empty?}
    I -->|yes| J[Set users.cadre and users.cadreOther]
    I -->|no| K[Keep existing profile classification]
    J --> L[Historical attendee row remains unchanged]
    K --> L
```

### Current Code Ready Community flow

```mermaid
flowchart TD
    A[Logged-out visitor] --> B[/code-ready-community]
    B --> C[Select session and enter contact, county, institution, category]
    C --> D[community.registerGuest]
    D --> E[Normalize contact and check duplicate for session]
    E --> F[Insert community registration]
    F --> G[Insert current attendance row]
    F --> H[Store campaign attribution]
    G --> I[Admin updates attendance state]
    I --> J[Attendance history]
    F --> K{Later signs in and claims?}
    K -->|no| L[Remains anonymous community participant]
    K -->|yes| M[community.claimRegistration]
    M --> N[Verify email or phone match]
    N --> O[Set registration.userId and claimedAt]
    O --> P[Explicit link to existing user identity]
    P --> Q[Existing Code Ready enrollment and payments can be joined by userId]
```

## 4. Reusable components and exact integration points

The following existing components should be reused:

| Existing component | Reuse in Code Ready Community |
|---|---|
| `CPD_CADRE_TAXONOMY` | Source of canonical cadre values and labels. |
| `getAllCadreValues()` | Validation and option generation where a flat list is needed. |
| `ALL_STANDARD_SPECIALTIES` | Supporting specialty or subspecialty options. |
| `CadreProgressiveSelector` | Public community selection UI, adapted for no-login use. |
| CPD cadre validation in `server/routers/cpd.ts` | Shared validation helper should be extracted or reused rather than duplicated. |
| Contact normalization in `server/routers/community.ts` | Identity matching for duplicate protection and explicit claims. |
| Community attendance state and history tables | Session attendance and repeat-participation reporting. |
| `codeReadyEnrollments` | One paid Code Ready learner record per `userId`. |
| `codeReadyPaymentEntries` | Payment timing and paid amount history. |
| `codeReadyHandsOnDays` and `codeReadyHandsOnResults` | Completed hands-on training and learner sign-off. |

The current public page should not reuse the authenticated CPD registration flow itself. It should reuse its taxonomy selector and validation rules while retaining the separate anonymous community registration path.

## 5. Gaps and incompatibilities

### Community classification is currently free text

`codeReadyCommunityRegistrations.professionalCategory` is a required free-text field. `registerGuest` validates only string length. The public page currently presents a short local list: Nurse, Doctor, Clinical officer, Paramedic, Student, and Other.

This loses distinctions that the existing taxonomy supports. It cannot reliably separate MOI, NOI, COI, medical students, nursing students, clinical officer students, registered cadres, consultants, and specialists.

It also prevents reliable grouping with CPD records. Variants such as `RN`, `Registered Nurse`, and `nurse` would be separate values unless an analytics query performs fragile text mapping.

### Historical canonical snapshot is missing

The submitted free-text label is preserved, which is useful. The record lacks a canonical taxonomy value, taxonomy version, and structured `cadreOther` value.

A query-time mapping would not preserve the classification decision made at registration if the taxonomy changes later. The canonical classification should be written to the community registration at the time of registration.

### Paid conversion is user-linked only

Paid Code Ready data is already identity-based:

- `codeReadyEnrollments` has one row per learner and a unique `userId`.
- `codeReadyPaymentEntries` is an append-only ledger keyed by `userId`.
- `codeReadyEnrollments.paidKes` is the running paid total.

A community participant who never claims their registration cannot currently be connected to these paid records. Name, email, and phone should not be used as an automatic paid conversion join because contact details can be shared, changed, mistyped, or belong to more than one registration.

### Admin export is not conversion analytics

`community.adminExport` currently exports registration, attendance, county, institution, professional category, and selected campaign fields. It does not return `userId`, claim status, canonical cadre, paid Code Ready enrolment, payment date, completion status, or conversion timing.

`community.myConversions` gives an authenticated individual their own Code Ready, payment, course enrolment, and payment records. It is not a Platform Admin aggregate analytics procedure.

### Attendance and repeated participation need identity resolution

The attendance model is correct at the session level, but anonymous participants may register for several sessions without a `userId`. Exact unique-attendee and repeat-attendance metrics therefore require either:

1. a verified account claim; or
2. a clearly labelled contact-based operational estimate using normalized email or phone.

The reporting layer must not present the second method as an exact person count.

### Completed training is separate from paid enrolment

A paid Code Ready enrolment is represented by `codeReadyEnrollments` and its payment ledger. Completed hands-on training is represented by a `codeReadyHandsOnDays` row with `status = completed` plus learner-level `codeReadyHandsOnResults`, preferably with `signedOffAt` present.

These must remain separate metrics. Payment is not completion, and community attendance is not paid enrolment.

## 6. Recommended data model and linking approach

### Recommended registration snapshot

Keep `professionalCategory` as the original submitted label for traceability. Add a canonical snapshot alongside it:

- `cadre`: canonical value from `CPD_CADRE_TAXONOMY`.
- `cadreOther`: structured free text only when the selected value requires it.
- `cadreTaxonomyVersion`: the version or stable identifier used at registration.

The canonical `cadre` value should be validated against the same taxonomy used by CPD. The original `professionalCategory` should not be discarded because it records what the participant actually submitted.

For existing rows, leave the canonical snapshot null until a controlled backfill or an explicit reclassification process is approved. Do not invent historical classifications from ambiguous free text without a review rule.

### Keep anonymous registration

The public registration remains independent of authentication. It should not create a user account and should not require a password, login, or paid enrolment.

### Keep explicit verified account linking

Continue using `claimRegistration` with verified email or phone matching. Keep the unique claim per registration. Do not automatically attach a registration to a user merely because the email or phone resembles an existing profile.

After a successful claim, reporting can join:

```text
community registration.userId
    -> users.id
    -> codeReadyEnrollments.userId
    -> codeReadyPaymentEntries.userId
    -> codeReadyHandsOnResults.userId
```

The claim should remain the only authoritative bridge from anonymous community history to a paid learner identity.

### Avoid profile overwrites

Community registration must never set or replace `users.providerType`, `users.cadre`, `users.cadreOther`, or `providerProfessionalRoles`.

If a future user-facing flow offers to update a profile from a community snapshot, it should be a separate, explicit action. That action should preserve the community snapshot unchanged.

## 7. Is a new migration necessary?

**Yes, for the recommended implementation.** A new migration is needed to add the canonical historical classification snapshot to `codeReadyCommunityRegistrations` and to add any indexes required for reporting.

The existing migration is sufficient for the current campaign, anonymous registration, attendance management, attribution capture, and explicit claims. It is not sufficient for durable cadre-level reporting because the only professional field is free text.

A migration is also needed if the platform will run aggregate conversion analytics inside the application and must efficiently join community registrations by `userId`, canonical `cadre`, session, attendance, county, institution, and campaign source.

A new migration is not required for the audit itself. No migration should be generated or applied until the model and analytics contract are approved.

## 8. Analytics definitions and data flow

### Required identity layers

Use these distinct layers in reporting:

1. **Registration:** one active registration row for one community session.
2. **Unique participant:** one person across sessions, counted by verified `userId` where available. Anonymous contact-based counts must be labelled as estimates.
3. **Attendance:** a registration whose current state is `attended`, or the agreed verified attendance state if the programme adopts a stricter rule.
4. **Repeat attendee:** one unique participant with attendance in at least two distinct sessions.
5. **Paid Code Ready enrolment:** one `codeReadyEnrollments` row for a linked `userId` with `paidKes > 0`, or another explicitly approved paid threshold.
6. **Completed training:** a completed hands-on day with a learner result and `signedOffAt`, according to the operational completion rule.

A registration or attendance row must never be counted as a paid enrolment.

### Recommended conversion window

Use a 90-day conversion window by default. Measure paid conversion from the participant’s first eligible community registration date and from their first eligible attendance date.

The window should be configurable for future campaigns, but each report must show the window used. A later paid enrolment can be reported separately as delayed conversion rather than silently excluded.

### Metrics

| Metric | Definition | Deduplication rule |
|---|---|---|
| Registration count by cadre | Count active community registration rows grouped by the stored canonical cadre snapshot. | A participant can contribute once per session. |
| Unique attendees by cadre | Count distinct linked `userId` values with qualifying attendance. | Count each linked user once in the selected period. |
| Attendance rate by cadre | Qualifying attendance registrations divided by active registrations for that cadre. | Numerator and denominator use the same session and status rules. |
| Repeat attendance by cadre | Distinct linked users with qualifying attendance in at least two sessions. | Count the user once, regardless of session count above two. |
| Paid Code Ready enrolments by cadre | Distinct linked users with a paid Code Ready enrolment in the window. | Count the unique `codeReadyEnrollments.userId` once. |
| Registration-to-paid conversion | Paid linked users within 90 days of first registration divided by eligible registered linked users. | Denominator is unique people, not registration rows. |
| Attendance-to-paid conversion | Paid linked users within 90 days of first attendance divided by eligible linked attendees. | Denominator is unique attendees. |
| Conversion by county and institution | The same conversion definitions grouped by the registration’s county and institution snapshot. | Use the first eligible registration’s location for person-level attribution, and report multi-institution cases separately. |
| Acquisition source conversion | The same conversion definitions grouped by `campaignSource`, `campaignMedium`, `campaignName`, and referral fields when present. | Use first-touch attribution for acquisition reporting and retain later touches separately. |
| Time to paid enrolment | Paid enrolment or first positive Code Ready payment timestamp minus first registration or first attendance timestamp. | One duration per linked user per chosen start event. |
| Completed-training conversion | Distinct paid-linked users with a completed hands-on result. | Completion is joined by `userId` and is not inferred from payment. |

### Attribution gap

The current implementation captures source, medium, campaign, term, and content. It does not currently capture a dedicated referral code or referrer identity on the community registration.

Add a referral field only if the campaign needs person-level referral credit. Keep source attribution and referral attribution separate. For example, WhatsApp can be the acquisition source while a named community ambassador is the referral.

### Recommended data flow

```text
Public campaign URL with UTM values
    -> CodeReadyCommunity.tsx
    -> registerGuest
    -> community registration snapshot
       - original professional label
       - canonical cadre snapshot
       - county and institution
       - first-touch campaign values
    -> attendance current state and history
    -> explicit verified account claim
    -> userId join
    -> codeReadyEnrollments and payment ledger
    -> hands-on completion records
    -> Platform Admin aggregate analytics
```

The aggregate analytics procedure should materialize or query a person-level conversion view before grouping. This prevents multiple community registrations and multiple payments from inflating participant counts.

## 9. Implementation sequence after approval

1. Extract or share the CPD cadre validation logic so community and CPD use one source of truth.
2. Replace the public local category list with the existing taxonomy selector while keeping the form understandable for first-time, logged-out visitors.
3. Add canonical cadre snapshot fields and a taxonomy version to community registrations.
4. Preserve the original submitted label and do not overwrite user profiles.
5. Add admin aggregate analytics for registration, attendance, repeat participation, paid conversion, completion, attribution, and time-to-paid.
6. Add tests for anonymous registration, duplicate protection, explicit claims, historical snapshots, multi-session deduplication, and conversion-window boundaries.
7. Decide a controlled treatment for legacy free-text registrations before backfilling any canonical values.

## Risks and mitigations

- **Ambiguous legacy categories:** Keep the original label and leave canonical fields null when mapping is uncertain.
- **False identity joins:** Join paid data only after explicit verified account claiming.
- **Double-counting:** Build person-level aggregates before grouping and count paid users by distinct `userId`.
- **Profile corruption:** Never synchronize community registration into an existing profile automatically.
- **Misleading completion claims:** Keep attendance, payment, and signed-off hands-on completion as separate statuses.
- **Attribution loss:** Preserve first-touch campaign fields and add a separate referral field if ambassador tracking is required.

## Exact repository references

- `client/src/lib/cadre-taxonomy.ts`: canonical CPD taxonomy, cadre helpers, and specialty values.
- `client/src/pages/CpdRegister.tsx`: authenticated CPD form and profile-prefill behavior.
- `server/routers/cpd.ts`: CPD validation, attendee insert, duplicate checks, and limited profile synchronization.
- `drizzle/schema.ts`: `users`, `providerProfessionalRoles`, `cpdAttendees`, `codeReadyEnrollments`, `codeReadyPaymentEntries`, `codeReadyHandsOnDays`, and `codeReadyHandsOnResults`.
- `client/src/pages/CodeReadyCommunity.tsx`: public community registration UI and campaign query handling.
- `server/routers/community.ts`: `registerGuest`, `claimRegistration`, attendance updates, `myConversions`, admin registration listing, and `adminExport`.
- `drizzle/community-schema.ts`: community programmes, sessions, registrations, attendance, attendance history, and account claims.
- `client/src/lib/navigation.ts`: logged-out navigation entry for Code Ready sessions.
- `client/src/pages/PublicHome.tsx`: logged-out homepage campaign entry point.

## Audit validation

- Repository status checked: no uncommitted changes were present at the start of the audit continuation.
- No code or schema files were edited during this audit.
- Exact CPD attendee schema and indexes inspected.
- Exact community registration, attendance, claim, and export paths inspected.
- Exact paid Code Ready enrolment, payment, and completion tables inspected.
- Attached audit specification requirements checked against the report.
