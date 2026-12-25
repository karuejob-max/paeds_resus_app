# Gate 2 — Code Ready Participant Profile Implementation Report

**Status:** Gate 2 implementation prepared; migration is not applied to production.

**Scope boundary:** Gate 2 only. Gate 3 journey integration and Gate 4 analytics/institutional opportunity dashboards were not started.

## Summary

Gate 2 adds the additive persistence and backend foundation for one authenticated and participant-confirmed Code Ready profile with immutable historical records. It does not perform automatic identity matching, backfill ambiguous historical records, create institutional membership, rewrite payment records, or modify production data.

## Migration and exact schema changes

Migration `0238` is `scripts/apply-0238-code-ready-participant-profile.mjs`. It is idempotent and additive.

It creates:

- `codeReadyParticipantProfiles`: one current profile per user, with cadre, `cadreOther`, taxonomy version, county, three-state affiliation status, optional MFL facility/label, profile version, and confirmation timestamps.
- `codeReadyParticipantProfileRevisions`: complete-state append-only revisions with source, actor, revision number, prior revision link, idempotency key, and confirmation time.
- `codeReadyEnrolmentSnapshots`: immutable paid-entry snapshots with source route, optional community registration reference, optional profile revision reference, classification/county/affiliation/facility snapshots, and the confirming user.

It extends `codeReadyCommunityRegistrations` with MFL and facility display snapshots, affiliation status/label snapshot, profile source, and snapshot version.

It extends `codeReadyCommunityAttendance` with participant identity at attendance, immutable cadre/county/affiliation/facility attribution fields, `attributionSource ENUM('community_registration','unresolved')`, source ID, snapshot version, explicit `attributionSnapshotAvailability` (`available` or `legacy_unavailable`), attributed timestamp, and a unique idempotent attendance attribution key. Existing attendance rows receive `legacy_unavailable`; Gate 3 writes `available` only when a complete snapshot is captured. Paid enrolment is deliberately not a permitted community-attendance attribution source.

It extends `codeReadyHandsOnResults` with paid enrolment snapshot reference, resolved/unresolved attribution state, paid/unresolved source, activity-level classification/county/affiliation/facility snapshots, snapshot version, explicit `attributionSnapshotAvailability`, timestamp, and unique activity attribution key. Existing activity rows receive `legacy_unavailable` and are never guessed into a historical snapshot. The migration creates `acls_team_members` with its current shape when absent and then adds the paid attribution linkage fields deterministically; `codeReadyTeamMembers` is not changed into attendance.

The migration creates database triggers rejecting update and delete operations on profile revisions. The application service also exposes inserts only for revisions. A database-role restriction remains a deployment hardening step where supported.

## Backend services

- `server/lib/code-ready-participant-profile.ts` provides current profile reads and transactional profile updates.
- Every update validates the four-state semantics, applies optimistic profile-version checking, updates the current profile, appends one complete-state revision, and updates `users.cadre`/`users.cadreOther` as compatibility projections in the same transaction.
- Duplicate requests with the same idempotency key return the existing revision instead of creating a second revision.
- `server/lib/code-ready-enrolment-snapshots.ts` creates immutable paid enrolment snapshots after validating the enrolment owner, optional profile revision owner, route/source requirements, and affiliation state. It never changes payment state.

No service automatically links a guest registration to an account. Claim evidence remains an explicit account-linking operation and does not prove qualifications, employment, or institutional membership.

## Validation and tests

Passed checks:

- `pnpm exec tsc --noEmit --pretty false` — pass.
- `pnpm vitest run server/lib/code-ready-participant-profile.test.ts --reporter=dot` — pass, 4 tests.
- `node --check scripts/apply-0238-code-ready-participant-profile.mjs` — pass.
- `node --check scripts/verify-0238-code-ready-participant-profile.mjs` — pass.
- `git diff --check` — pass.

The unit tests cover `not_provided`, `not_affiliated`, `self_declared`, unresolved attribution semantics, contradictory affiliation fields, and required explicit community source references.

The database migration and verifier were not run against production. The verifier is `scripts/verify-0238-code-ready-participant-profile.mjs`; it checks required tables, the community attendance enum restriction, deterministic ACLS attribution columns, revision immutability triggers, and absence of paid community-attendance attribution rows.

Disposable MariaDB validation was completed against MariaDB 10.11.14 on port 3307; no production database was touched:

- **Existing-state fixture:** representative legacy community registration/attendance, hands-on result, enrolment, user, and ACLS membership rows were migrated successfully. Existing community attendance and paid activity remained `attributionSource=unresolved`, `attributionSnapshotAvailability=legacy_unavailable`, and had no invented source IDs. The ACLS paid snapshot column was added.
- **Fresh-state fixture:** a database containing only the representative pre-0238 tables and legacy rows passed `db:apply-0238` and `db:verify-0238`; a second apply and verify also passed. Legacy attendance and paid activity were confirmed as `unresolved`, `legacy_unavailable`, with `NULL` source/snapshot IDs.
- **Ambiguity refusal:** a disposable database with an old community-attendance enum containing `paid_enrolment` and one such row was refused with `Refusing to rewrite paid_enrolment community attendance rows; resolve them explicitly first.` The row and original enum were unchanged.
- **Service/database behavior:** the profile service emitted `DB_SERVICE_TEST_PASS` with `idempotentReplay=true`, one revision for the repeated idempotency key, and both direct revision update and delete rejected by database triggers. A forced profile-update failure inside the transaction left the current profile, `users` compatibility projection, and revision count unchanged.

The temporary service harness was terminated after emitting its pass result because the application pool did not close; this affected cleanup only, not the assertions or database results. The temporary MariaDB instance is sandbox-only and must be stopped after review.

## Data safety and deviations

No historical participant records are guessed or automatically matched. Existing payment ledgers and Code Ready enrolments remain authoritative for payment. Current profile edits cannot rewrite registration, attendance, enrolment, or activity snapshots. `unresolved` remains distinct from `not_affiliated`; `legacy_unavailable` means the historical record predates the snapshot fields or lacks a captured snapshot and is not an attribution conclusion.

The only small implementation addition beyond the Gate 1 schema wording is an optional revision `idempotencyKey`, required to make duplicate profile-update retries safe without inventing a second revision. Gate 3 is still required to wire community claim and direct-paid UI/API journeys to these services and to populate activity attribution at the actual event write points.
