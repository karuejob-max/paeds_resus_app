# Code Ready Community unified participant profile and institutional intelligence investigation

**Status:** Feasibility and architecture report only. No application code, schema, or production data was changed for this investigation.

**Governing principle:** One participant. One evolving verified profile. Multiple entry points into the Code Ready journey. Multiple immutable historical snapshots.

## Executive decision

The existing Code Ready Community audit remains correct about anonymous registration, explicit verified claiming, canonical classification, and the prohibition on automatic identity matching. It needs one architectural extension: community registrations and paid Code Ready enrolment must converge on an editable participant profile without converting historical event records into mutable profile data.

The recommended model is:

```text
Anonymous community registration
  -> immutable registration snapshot
  -> explicit verified account claim
  -> one editable participant profile on the authenticated individual
  -> paid Code Ready enrolment prefilled from that profile
  -> participant reviews and approves changes
  -> profile revision recorded
  -> each registration/enrolment/attendance/report uses its own point-in-time snapshot
```

Direct-to-paid learners must enter the same professional, geographic, and optional affiliation information. They must not need to attend a free session, claim a community registration, or have an employer in order to enrol.

## 1. What exists today

### 1.1 Authenticated user profile

`drizzle/schema.ts` defines `users` with `name`, `email`, `phone`, broad `providerType`, `cadre`, and `cadreOther`. `users.cadre` and `users.cadreOther` are the appropriate existing classification fields, but `providerType` is too broad for Code Ready analytics. There is no canonical participant-profile layer for county, optional community affiliation, MFL facility identity, profile consent, or profile revision history.

`providerProfessionalRoles` already provides an additive role history for professional roles. It should remain separate from the participant profile’s current self-described classification and should not be silently rewritten by community or paid enrolment.

### 1.2 Community registration

`drizzle/community-schema.ts` and `server/routers/community.ts` now provide anonymous registration, canonical cadre snapshots, county, optional free-text institution, campaign attribution, attendance/history, explicit interest, and explicit verified account claims.

`codeReadyCommunityRegistrations` is an event/registration table. It must remain immutable as a historical record except for operational state transitions already defined for attendance, cancellation, claim, and explicit interest. It must not become the participant’s current profile.

### 1.3 Paid Code Ready enrolment

`codeReadyEnrollments` is one learner-level Code Ready access/payment progression row per `userId`. It currently stores payment and pathway state, not the full participant classification or affiliation profile. It should not become the canonical participant profile either.

`codeReadyPaymentEntries` is an append-only payment ledger and must remain financially authoritative. It is not a profile or conversion identity table.

### 1.4 MFL facility infrastructure

The existing `FacilityRegistryPicker` in `client/src/components/FacilityRegistryPicker.tsx` searches the existing public `institution.searchKmhflFacilities` procedure in `server/routers/institution-kmhfl-search.ts`. The picker searches facility name, official MFL code, and county, and displays facility name, code, county, and type.

`kmhflFacilities` is the existing canonical facility directory. `institutionalAccounts.kmhflFacilityId` is used for institutional verification and access. A participant’s optional affiliation must reuse this registry but must not create or modify an institutional account, membership, roster, verification state, or access permission.

## 2. Recommended canonical participant profile

### 2.1 Can `users` serve as the canonical record?

**Partly, but not safely as the whole model.** `users` is the right identity anchor because paid Code Ready is already keyed by `userId`, and the existing account/profile UI already edits name, contact, cadre, and cadre-other fields. However, putting every evolving participant field directly on `users` would mix identity, current self-description, institutional access, and historical reporting concerns.

Recommended boundary:

- Keep `users` as the authenticated identity and current basic profile anchor.
- Reuse `users.name`, `users.email`, `users.phone`, `users.cadre`, and `users.cadreOther` where they already have established meaning.
- Add a dedicated `codeReadyParticipantProfiles` table for Code Ready-specific current profile fields and provenance.
- Add a revision/history table or append-only profile-change ledger so current edits are auditable without treating the current profile as historical truth.
- Keep community affiliation separate from institutional membership and permissions.

This avoids a second person identity while also avoiding an overloaded `users` row.

### 2.2 Proposed current-profile fields

A future migration should add a single row per authenticated individual, keyed uniquely by `userId`, with fields such as:

- `userId`
- `cadre`
- `cadreOther`
- `cadreTaxonomyVersion`
- `county`
- nullable `kmhflFacilityId`
- optional `institutionOther` or `affiliationLabel` for facilities not in the registry
- `affiliationStatus`: `self_declared`, `not_affiliated`, or `not_provided`
- `profileVersion` or `updatedAt`
- `lastConfirmedAt`
- field-level provenance/consent metadata where needed

The existing `users` cadre fields may remain the compatibility surface for other platform features. The Code Ready profile service should update them only through an explicit, reviewed synchronization policy; it must never overwrite unrelated or more trusted professional records silently.

A participant without a current institution remains fully eligible. `kmhflFacilityId = NULL` must mean unaffiliated or not provided, not incomplete or ineligible.

### 2.3 Profile revisions

When a participant changes hospital, county, cadre, or affiliation:

1. The current profile is updated after explicit participant confirmation.
2. A profile revision is appended with the previous value, new value, effective/confirmed timestamp, actor, and reason/source.
3. Existing community registrations, attendance records, and paid enrolment snapshots remain unchanged.
4. New reports use the relevant event snapshot, not today’s profile, unless the report explicitly asks for current profile distribution.

A profile edit must not rewrite a historical community registration or retroactively move old campaign conversions from one hospital/cadre to another.

## 3. Information flow between entry points

### 3.1 Community-first pathway

1. A visitor registers anonymously with the canonical cadre snapshot, county, optional free-text affiliation, and optional MFL facility selection.
2. The registration stores both the selected MFL ID and display snapshots (`facilityName`, `facilityCode`, `facilityCounty`) so historical reporting remains stable if the registry later changes.
3. Attendance and interest are recorded independently.
4. The participant later creates or signs into an account.
5. `claimRegistration` remains the only authoritative bridge. No name, email, or phone similarity may attach a registration automatically.
6. After a successful claim, the paid Code Ready entry flow reads the verified community information as a prefill proposal.
7. The participant reviews and edits the proposed current profile.
8. On confirmation, the platform writes the current participant profile and creates the paid-enrolment snapshot. It does not rewrite the community registration.

The participant should not have to re-enter information merely because they claimed their history. They should only confirm or correct it.

### 3.2 Direct-to-paid pathway

The paid Code Ready entry flow must show the same fields and reuse the same components and server validators:

- `CadreProgressiveSelector`
- canonical cadre taxonomy and taxonomy version
- county
- optional `FacilityRegistryPicker`
- optional free-text affiliation when no registry match exists
- clear distinction between self-declared affiliation and institutional membership

A direct-paid learner can skip affiliation and still proceed. The paid flow creates or updates the participant profile after explicit confirmation and stores a paid-enrolment snapshot. It does not create a community registration merely to make the analytics work.

### 3.3 Prefill and edit rules

| Situation | Prefill | Save | Historical effect |
|---|---|---|---|
| Claimed community participant entering paid Code Ready | Verified community snapshot | Participant-approved current profile plus paid snapshot | Community registration unchanged |
| Direct paid learner with existing profile | Current participant profile | Participant-approved edits plus paid snapshot | Prior profile revision retained |
| Direct paid learner without profile | Empty fields plus required classification | New profile plus paid snapshot | No community record created |
| Participant changes hospital later | Current profile | New profile revision | Old event/enrolment snapshots unchanged |
| Participant clears affiliation | No facility | `not_affiliated` or `not_provided` state | Prior affiliation snapshots unchanged |

## 4. MFL affiliation and institutional separation

The platform should add nullable `kmhflFacilityId` and facility display snapshots to community registrations and paid-enrolment/profile snapshots. The server must validate a selected ID against an operational `kmhflFacilities` row before saving it.

Selecting an MFL facility is only a participant-declared affiliation signal. It must never:

- create an institutional account;
- create staff membership or a facility-link request;
- add the participant to a roster;
- grant institutional permissions;
- notify hospital administrators;
- alter `institutionalAccounts`; or
- imply employment, clinical readiness, purchase intent, or authorisation.

Where a matching institutional account exists, Platform Admin may see a non-authoritative opportunity association by MFL ID. This must not change access permissions or membership. Any institutional relationship still requires the existing explicit institutional onboarding and verification workflows.

Do not automatically map old free-text institutions to MFL facilities. Legacy records should remain unresolved unless a controlled review or explicit participant selection creates a new canonical association.

## 5. Historical reporting model

Every report must declare whether it is using **current profile** or **historical event attribution**.

### Historical attribution

For campaign, conversion, attendance, and facility reports, group the participant using the snapshot attached to the relevant event:

- community registration snapshot for acquisition and registration reports;
- attendance/session snapshot for participation reports;
- paid-enrolment snapshot for direct-paid acquisition and enrolment reports;
- profile revision effective at the selected event date only when an event lacks its own snapshot.

A participant who changes from Hospital A to Hospital B should remain attributed to Hospital A for the earlier community and conversion events, and to Hospital B for later events.

### Current-profile reporting

Current-profile reports answer a different question: “Where do currently active Code Ready participants say they are now?” These reports may group by the current profile, but must be labelled as current and must not be substituted for historical campaign conversion reporting.

### Direct-paid and community-paid deduplication

A linked participant is one `userId`, regardless of whether the journey began in the community or paid flow. Community-only anonymous records remain separate and are reported with identity coverage. No unverified contact-based merge should be presented as exact.

## 6. Meaningful engagement and institutional opportunity intelligence

Registrations alone are a weak opportunity signal. The dashboard must show engagement quality alongside volume.

### Required facility metrics

For a configurable rolling window, with denominators visible:

- registrations;
- distinct verified linked participants;
- anonymous/unresolved participant count and identity coverage;
- attended sessions;
- active participants: at least one attended session in the window;
- repeat participants: attended at least two distinct sessions in the window;
- attendance frequency: attended sessions per unique participant;
- repeat-attendance rate: repeat participants divided by active participants;
- retention/cohort return rate: participants attending again in a later session or week;
- cadence/trend by week or month;
- cadre diversity and unresolved classifications;
- paid Code Ready learners and conversion by historical attribution;
- direct-paid learners who voluntarily identified the facility;
- unaffiliated participant share;
- explicit Code Ready interest and application states;
- completed hands-on/sign-off counts, kept separate from payment.

The dashboard should make it possible to see that 15 people attending repeatedly can be more meaningful than 100 one-time registrations. A facility leaderboard must not rank only by raw registrations.

### Opportunity-intelligence safeguards

The dashboard may identify facilities with growing community engagement and possible outreach opportunity. It must not label a facility “ready to purchase,” “clinically ready,” or “prepared” based on community activity. Those are separate institutional readiness and commercial qualification decisions.

Use aggregate-by-default views. Person-level detail requires explicit Platform Admin permission and should be audit logged. Do not expose names, phone numbers, or email addresses in a general opportunity dashboard.

### Suggested facility opportunity view

Default columns:

- facility name and MFL code;
- county;
- reporting window;
- active participants;
- repeat participants and repeat rate;
- attendance trend;
- cadre diversity;
- explicit Code Ready interest;
- paid conversion;
- identity coverage;
- unaffiliated/unknown attribution counts.

Sort options should include active participants, repeat rate, growth trend, and paid conversions. Raw registrations should be available but not be the default ranking.

## 7. Reuse versus additions

| Existing asset | Decision |
|---|---|
| `users.id` | Canonical authenticated identity anchor |
| `users.name/email/phone` | Reuse for identity/contact compatibility |
| `users.cadre/cadreOther` | Reuse as existing compatibility profile fields; do not treat as historical event truth |
| `providerProfessionalRoles` | Keep as additive professional-role history; do not replace with Code Ready profile |
| `CPD_CADRE_TAXONOMY` and `CadreProgressiveSelector` | Reuse as the single classification source |
| `FacilityRegistryPicker` and `institution.searchKmhflFacilities` | Reuse for optional MFL affiliation |
| `kmhflFacilities` | Reuse; do not create a second hospital directory |
| `codeReadyCommunityRegistrations` | Keep as immutable/event snapshot table; add optional MFL snapshot fields if approved |
| `community.claimRegistration` | Keep as explicit verified identity bridge |
| `codeReadyEnrollments` | Keep as paid Code Ready access/progression row; add or associate an enrolment snapshot, not current profile semantics |
| `codeReadyPaymentEntries` | Keep append-only financial ledger |
| `codeReadyCommunityAttendance` and history | Reuse for actual participation and repeat metrics |
| `institutionalAccounts` and membership tables | Keep separate; no implicit institutional access |

## 8. Proposed implementation stages after approval

### Stage 1 — Contract and schema

- Confirm field names, provenance rules, profile revision semantics, and historical snapshot boundaries.
- Add the participant profile and revision tables.
- Add optional MFL ID and facility display snapshots to community registration and relevant paid-enrolment records.
- Add indexes for `userId`, MFL ID, county, historical event date, and reporting windows.
- Do not backfill ambiguous legacy free-text institutions or cadres.

### Stage 2 — Shared participant-profile service

- Extract shared cadre validation into a server/shared module rather than importing client code into server routers.
- Add read-current-profile and save-profile-with-revision procedures.
- Add server-side MFL validation.
- Add tests proving profile edits do not mutate historical snapshots or institutional permissions.

### Stage 3 — Journey integration

- Add optional MFL picker to community registration.
- Add profile-prefill and confirmation after explicit community claim.
- Add the same profile section to direct paid Code Ready entry.
- Keep unaffiliated participants eligible and keep account creation out of the free community path.

### Stage 4 — Meaningful-engagement analytics

- Build person-level aggregates before facility/county/cadre grouping.
- Add active, repeat, retention, cadence, and identity-coverage metrics.
- Separate current-profile views from historical attribution views.
- Add facility search, county/window filters, trend views, and aggregate-first permissions to the existing Platform Admin control centre.

### Stage 5 — Controlled rollout

- Test with synthetic community-first and direct-paid journeys.
- Verify a participant can change affiliation without moving historical conversions.
- Verify a participant without an institution can complete both routes.
- Verify institutional accounts and memberships remain unchanged.
- Apply additive migration only after CI and staging evidence.

## 9. Required tests

1. Anonymous community registration without affiliation succeeds.
2. Anonymous registration with a valid MFL facility stores ID and historical display snapshot.
3. Invalid or non-operational MFL facility ID is rejected server-side.
4. Selecting a facility does not create membership, roster, institutional account, or access.
5. Explicit claim links the registration to the authenticated `userId` only after verification.
6. Claimed community data prefills paid Code Ready without requiring re-entry.
7. Participant can edit prefilled data and the current profile updates only after confirmation.
8. The original community snapshot remains unchanged after profile edits.
9. Direct-paid entry collects the same classification, county, and optional affiliation fields.
10. Direct-paid unaffiliated participant remains eligible.
11. Hospital/county/cadre changes create a profile revision and do not rewrite prior event snapshots.
12. Community-first and direct-paid journeys for one verified user count as one participant.
13. Multiple sessions do not inflate unique active or repeat participant counts.
14. Repeat attendance is distinguished from one-time registration volume.
15. Historical facility conversion uses the facility at the relevant event, not the current profile.
16. Current-profile reports and historical reports return visibly different, correctly labelled results.
17. Unlinked and unresolved participants are reported separately from verified participants.
18. Aggregate institutional opportunity reports do not expose PII or grant institutional access.
19. Admin role boundaries protect person-level and facility-level analytics.
20. Payment, attendance, interest, hands-on completion, and sign-off remain separate metrics.

## 10. Main risks and mitigations

- **Profile/event conflation:** use dedicated snapshots and revisions; never update historical rows from current profile edits.
- **False identity joins:** retain explicit verified claiming; do not normalize-contact auto-merge for authoritative conversion.
- **Institutional overreach:** treat MFL affiliation as self-declared opportunity data, never membership or readiness proof.
- **Vanity engagement metrics:** default to active/repeat/retention and show denominators beside registrations.
- **Direct-paid disadvantage:** provide the same fields and taxonomy in paid entry; do not require community attendance.
- **Legacy ambiguity:** leave old cadre and free-text affiliation unresolved unless explicitly reviewed or reselected.
- **Multiple affiliation changes:** retain effective-dated revisions and event-level snapshots.
- **Privacy exposure:** aggregate by default, role-gate person-level views, and audit sensitive access.

## Recommendation

Approve this as the successor architecture to the original professional-classification audit. Do not add more conversion metrics to the current dashboard until the participant-profile and historical-attribution contracts are accepted. The next implementation should begin with the shared profile/snapshot schema and direct-paid/community parity, then replace raw registration emphasis with active and repeat engagement metrics.
