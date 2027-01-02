# Paeds Resus platform audit — 30 December 2026

**Verdict: NO-GO for broad claims and uncontrolled clinical or operational use.** Paeds Resus has a substantial working product with real authentication, learning, community, institutional, records, and ResusGPS foundations. It is not yet a release-safe single product claim. The largest gaps are governance and evidence, not visual polish: clinical content ownership is incomplete, offline ResusGPS is unsafe to claim, anonymous reporting identity rules contradict the blueprint, BLS-only is not end to end, reporting contains legacy non-truthful paths, and several production workflows remain unproven.

This audit reviewed the current code, governing blueprint, relevant stale implementations, documented runbooks, and the authenticated production smoke test. No code, database, configuration, production data, payment, or marketing campaign was changed during the audit.

## Summary

- The platform is **substantial but not release-ready as a broad clinical, institutional, or community operating system**.
- ResusGPS has meaningful safety controls, but its clinical governance register and offline architecture prevent a bedside-safety claim.
- The public and authenticated product surfaces are fragmented by duplicate routes, stale links, inconsistent naming, and a provider home that violates the locked minimal Today contract.
- Code Ready has a working staged-payment foundation and production migration 0242 is verified, but BLS-only hands-on completion still depends on ACLS data and is therefore functionally incomplete.
- The Community product has strong accountless registration and operational foundations, but automatic Calendar/Meet access, participant admission, invitation delivery, and several session-scoping controls are not production-proven.
- My Records and certificates have useful evidence foundations, but ResusPass is a permanent bearer credential and certificate revocation/supersession semantics are incomplete.
- Institutional workspace foundations are stronger than the public claims justify. Tenant scope, roles, Staff 360, IERS records, and CPD authority exist, but production notification, lifecycle, route, and tenant-isolation evidence is incomplete.
- Care Signal and Safe-Truth are not yet aligned with the blueprint. Anonymous submissions can still create user-linked analytics or downstream identity-bearing records, and the server accepts weaker data than the canonical observation model requires.
- The correct near-term strategy is to freeze claims, close safety and truthfulness defects, establish staging and release evidence, then run a controlled pilot with manual fallbacks.

## Launch posture

| Area | Decision | Reason |
|---|---|---|
| Broad marketing | **NO-GO** | Product claims, pricing, credentials, automatic access, and clinical readiness are not governed by one verified contract. |
| Code Ready sales expansion | **LIMITED / CONTROLLED ONLY** | Full Code Ready has a working foundation. BLS-only and some credential boundaries are not complete enough for unrestricted promotion. |
| Community public launch | **NO-GO for automatic-access claims; controlled pilot possible** | Registration is real, but Calendar/Meet mapping, invitation delivery, admission behaviour, and session-scoped administration lack sufficient production evidence. |
| Institutional pilots | **LIMITED PILOTS ONLY** | Workspace and IERS foundations exist. Operational notification, lifecycle, route, and tenant-isolation evidence remain incomplete. |
| ResusGPS bedside clinical use | **NO-GO as a production clinical claim** | Governance ownership/source fields are incomplete, offline support is unsafe to claim, and broad mobile/offline clinical validation is absent. |

A controlled pilot means named owners, written clinical and credential disclaimers, manual fallback, a defined incident route, no automatic-admission promise, and evidence capture for every critical workflow.

## Surface-by-surface findings

| Surface | Current status | What is implemented | Highest-impact gap |
|---|---|---|---|
| Public marketing and entry | **Partial** | Audience segmentation, legal/support discoverability, product entry pages, and public Safe-Truth access exist. | Duplicate `/resources` registration, `/institutional` versus `/institution` ambiguity, weak ResusGPS discovery, gated URLs in sitemap, SEO/prerender drift, and inconsistent pricing/credential claims. |
| Authentication and onboarding | **Partial** | Email/password auth, reset flow, consent capture, and authenticated recovery foundations exist. | Legacy `userType` model remains; institutional onboarding does not enforce tenant creation and two-admin continuity; provider cadre is not mandatory; session fallback may last about one year when unset. |
| Provider Today / home | **Partial and misaligned** | Provider hub, activation card, duties, readiness, learning, and records components exist. | `/home` is a catalogue rather than minimal Today. It eagerly loads non-urgent content, can silently collapse child errors, and can imply “no team” while data is still loading. Mobile navigation conflicts with the locked IA. |
| ResusGPS | **Partial; clinically gated** | Provider/activation gating, weight-source and dose review, structured evidence gates, fluid/perfusion reassessment, unavailable-resource capture, persisted timers, sanitised events, and idempotency exist. | Clinical safety register lacks completed owners, governed sources, versions, and reviewer evidence. The public offline worker uses a different IndexedDB/store/API contract from current `PaedsResusDB v5` and the `resusEvent` outbox. The session model under-captures the required observation schema. |
| Learn and courses | **Partial** | Canonical Learn, course filtering, prerequisite/completed-state patterns, AHA foundations, and Code Ready staged flow exist. | Course counts and labels are stale in places. Credential issuer, validity, competence, licensure, and readiness boundaries need stronger copy. Hands-on evidence lacks a clear privacy/retention contract and visible scheduling fallback. |
| Code Ready | **Partial; full pathway stronger than BLS-only** | Production migration 0242 is applied and verified. Full pathway shows Team, BLS, ACLS, Simulations, Hands-on day, and ResusPass. M-Pesa amount and staged payment foundation are visible. | BLS-only creates BLS steps but server logic still requires ACLS rows/checklists for hands-on sign-off. Do not claim BLS-only is end to end. Existing authenticated smoke test could not verify unenrolled, BLS-only, or upgrade journeys because the account was already enrolled in full Code Ready. |
| Code Ready Community | **Partial; controlled pilot** | Accountless registration, expiring email verification, publication gates, reminder scheduling, attendance/certificate separation, conversion cohorts, and audited admin operations exist. | Automatic Calendar/Meet access is not proven. Public APIs expose `meetUrl`; registration does not consistently require a published programme; interest protection is weak; attendance operations are not fully session-scoped; post-verification delivery lacks durable retry evidence; community CPD certificates do not necessarily create CPD ledger rows. |
| My Records, ResusPass, certificates | **Partial** | Attendance-gated CPD, owner-scoped downloads, public certificate verification, signed snapshots, and evidence aggregation exist. | ResusPass is a permanent bearer credential without expiry, revocation, rotation, or historical snapshot controls. Certificates lack first-class revoked/void/superseded states. Historical CPD matching still relies on email in places, and unresolved historical records are not always visible as unresolved. |
| Institutional workspace and IERS | **Partial; pilot only** | `/institution`, tenant resolution, scoped roles/departments, two-admin design, IERS activation records, CPD authority, Staff 360, and broad unit coverage exist. | Actor migration is pending. Production emergency notification is unproven. Prospect/pilot/operational status is not sufficiently gated. Some generated links still point to retired routes. Route-level tenant-negative tests and overnight/multi-pole production evidence remain incomplete. |
| Admin, reports, operations | **Unsafe in parts** | Admin hub, feature/deployment scaffolding, reports, M-Pesa reconciliation, and operational tools exist. | Legacy reporting exposes placeholder, hard-coded, or random metrics through protected procedures. Audit is shallow and non-blocking, retention is only 90 days, canonical funnel coverage is incomplete, and no evidenced kill-switch/rollback control exists. Some admin navigation routes are not clearly registered. |
| Safe-Truth and Care Signal | **Partial and governance-incomplete** | Public Safe-Truth v1 procedure, Care Signal v3 form and analytics, facility matcher, scheduled workers, and observation documentation exist. | Anonymous Care Signal can still emit user-linked analytics and identity-bearing downstream records. Server validation is permissive, client controls event/schema IDs, raw narrative immutability is not enforced, facility matching lacks visible confidence/review, and recommendation-to-intervention-to-outcome measurement is absent. |

## P0 blockers

### 1. Clinical governance is not release-grade

`docs/CLINICAL_SAFETY_REGISTER.md` has unfilled ownership and source fields. It does not provide the exact governed source, version, reviewer, approval date, and test evidence needed for a bedside clinical release. A disclaimer does not repair an incomplete governance record.

**Required exit evidence:** every bedside-critical pathway has a named clinical owner, authoritative source and version, review date, conflict decision, test pointer, change history, and release approval. The release must also include a tested rollback path.

### 2. Offline ResusGPS support is unsafe to claim

`client/public/resus-offline-worker.js` does not match the current `PaedsResusDB v5` and `resusEvent` outbox architecture. A user can receive an offline signal while the actual current queue, schema, replay, or conflict behaviour is different.

**Required exit evidence:** either remove the offline claim and unregister the stale worker, or replace it with one tested architecture. Test cold install, offline load, event capture, reconnect replay, duplicate replay, failed replay, schema upgrade, logout, device restart, and low-storage behaviour on supported mobile browsers.

### 3. Anonymous observation identity is contradictory

The blueprint requires Safe-Truth accountless access and separates anonymous Care Signal identity from named identity. Current Care Signal handling can still produce user-linked analytics and downstream identity-bearing records for an anonymous submission. Server-side canonical validation is also weaker than the event specification.

**Required exit evidence:** server-generated event and schema identifiers, strict canonical validation, explicit anonymous mode, no user ID or account-linked analytics in anonymous mode, protected pseudonymous token only where intentionally enabled, and tests proving identity separation across submission, analytics, facility matching, and recommendations.

### 4. Actor model migration is still open

The source of truth requires Individual Actor and Organisation Actor. The schema still uses legacy `individual|institutional` values in places, with old parent-oriented Safe-Truth code retained. This creates routing, access, reporting, and migration ambiguity.

**Required exit evidence:** one migration plan, backward-compatible rollout, route matrix, data conversion rules, account recovery behaviour, negative tests, and explicit removal or isolation of legacy authenticated Safe-Truth paths.

### 5. BLS-only is incomplete

`server/lib/code-ready-handson.ts` and related logic still require ACLS records or checklists even when the selected pathway creates only BLS steps. The user-facing pathway can therefore promise a route that the completion logic cannot safely complete.

**Required exit evidence:** BLS-only has its own server-owned stage model, checklist, assessment evidence, sign-off, certificate/eCard boundary, and end-to-end tests. Until then, keep the pathway available only as an explicitly incomplete pilot or remove its sales prominence.

### 6. Production evidence is weaker than product language

The authenticated smoke test verified the live full Code Ready account and public Code Ready page. It did not verify an unenrolled user, BLS-only enrolment, upgrade, or payment. Community automatic access and institutional emergency notification also lack independent production evidence.

**Required exit evidence:** labelled test identities, read-only production checks, staging mutation tests, controlled production test where approved, timestamped outputs, database assertions, and a named owner for each operational dependency.

## P1 remediation sequence

| Order | Work | Exit condition |
|---:|---|---|
| 1 | Freeze public and sales claims. Create one claim matrix for product, price, issuer, validity, attendance, CPD, competence, licensure, AHA eCards, Meet access, and clinical use. | Every public claim maps to an implemented feature and evidence record. Unsupported claims are removed or labelled as planned. |
| 2 | Quarantine unsafe paths. Disable or correct the stale offline worker, legacy Safe-Truth route, legacy reporting procedures, stale generated links, and gated sitemap entries. | No retired or unsafe path is reachable through normal navigation or public indexing. |
| 3 | Fix Care Signal/Safe-Truth identity and validation. | Anonymous and named modes are provably separate in server tests and analytics. |
| 4 | Complete the actor/account migration design and implementation. | Individual/Organisation Actor behaviour is consistent across auth, routing, tenant access, records, and reporting. |
| 5 | Make BLS-only internally coherent. | A BLS-only learner can complete the authorised flow without ACLS data, with correct evidence and credential wording. |
| 6 | Establish canonical pricing, course, certificate, and CPD contracts. | Public, learner, admin, and certificate views read the same source definitions. |
| 7 | Make Community publication and access safe. | Published-programme invariant, session-scoped admin actions, protected Meet DTOs, durable invitation retries, verified contact requirement, and Calendar/Meet evidence are complete. |
| 8 | Replace unsafe reporting and strengthen admin audit. | Every executive metric is database-backed, definition-compliant, EAT-aware, reproducible, and auditable. Sensitive mutations fail closed if audit persistence fails. |
| 9 | Close clinical governance and ResusGPS release testing. | Clinical register complete, current offline decision made, mobile/offline tests passed, and rollback evidence recorded. |
| 10 | Simplify Today and the learner next action. | One visible next action, no premature “no action” state, lazy non-urgent loading, clear errors, and direct destinations. |

## P2 product quality and growth work

After P0 and P1 gates, improve conversion and user experience. Add institution and county reference data with country-aware handling rather than Kenya-only free text. Show the current Community session first, hide completed sessions by explicit rule, and give each session a short reason-to-attend brief. Separate registration, attendance, CPD, and certificate states in the UI. Make the next Code Ready step and amount due visible without conflating free learning with paid completion. Add a clear “join the series” choice with cancellation and reminder controls. Preserve a direct, non-confusing path from Community to Code Ready.

These changes matter for conversion, but they should follow truthfulness and safety work. A smoother funnel that creates inaccurate records or misleading credentials increases operational risk.

## Strengths to preserve from older or stale versions

The stale implementations contain several good decisions that should not be lost in cleanup:

- The older provider attention-priority logic should remain the sole visible next-action arbiter. It is closer to the minimal Today contract than the current catalogue-style hub.
- The older CourseCatalog prerequisite, completed-state, and filtering patterns should be reconciled into canonical Learn rather than discarded.
- The Code Ready first-payment-first rule and separation of free Community from paid participation protect both conversion clarity and financial integrity.
- Sampled practical review, instructor holds, checklist versioning, and explicit ACLS Bridge non-equivalence copy are stronger than a simplistic completion flag.
- Institutional historical audit failure modes are valuable regression tests for tenant and lifecycle safety.
- ResusGPS weight and dose review, structured evidence gates, timer safeguards, and unavailable-resource capture should remain. The old clinical flow should not return as a competing live route.
- The distinction between a gate pass and a final credential, attendance-only CPD credit, certificate disclaimers, and signed historical snapshots is correct and should be made consistent across all records surfaces.
- Admin feature-flag and deployment scaffolding is a useful base for a real release-control plane, provided it gains durable audit and tested rollback.
- The Community launch runbook is appropriately conservative. Its language prohibiting automatic Calendar/Meet claims until provider evidence exists should be preserved.

## Validation completed

- Structured ten-surface repository audit completed successfully.
- Current source-of-truth requirements re-read before finalising this report.
- Repository status checked: no uncommitted changes; current commit `9c11e6e`.
- Production Code Ready deployment evidence reviewed: PR `#1850`, merge/deployment commit `fadd718f1c3e4e37f717a30811400ce5b02de4f5`, Render deployment `dep-dcqd2blbedkc73fcl3eg`, service `srv-dc63ktuc6qcc73b065dg`, status `live`.
- Migration 0242 evidence reviewed: applied, verifier status `verified`, `readOnly: true`, pathway column `NOT NULL` with default `code_ready`.
- Authenticated smoke test reviewed: live full Code Ready home loaded; public Code Ready page loaded; no payment or new enrolment submitted.
- Unenrolled, BLS-only, and upgrade-specific smoke tests were not completed because the available authenticated account was already enrolled in full Code Ready.
- No code, production data, schema, configuration, payment, certificate, invitation, or marketing records were modified during this audit.

## Risks

- **Clinical harm risk:** users may interpret a governed-looking ResusGPS flow as clinically validated even when ownership, source version, offline behaviour, or release evidence is incomplete.
- **Identity and privacy risk:** anonymous reporting can become linkable through analytics, facility matching, or downstream records.
- **Credential risk:** a permanent ResusPass or incomplete revocation model can allow stale or unauthorised evidence to circulate.
- **Operational risk:** Community users may register but fail to receive or use meeting access, while administrators believe automation is working.
- **Financial and trust risk:** inconsistent pricing, pathway, issuer, or certificate language can create disputes and reduce conversion.
- **Reporting risk:** placeholder or random legacy metrics can drive incorrect executive decisions or external claims.
- **Tenant risk:** incomplete negative testing can expose institutional information across facilities or departments.
- **Lock-in risk:** undocumented provider integrations and weak export/reconciliation paths can make recovery dependent on one operator or one external account.

## Next best step

The single highest-impact next action is to run a **P0 release-control sprint** that freezes unsupported claims and closes the six blockers above before adding growth features. The sprint should end with an independent go/no-go review using a signed claim matrix, completed clinical register, anonymous-identity tests, coherent BLS-only test evidence, quarantined legacy reporting, and an evidence-backed production test plan.

## Evidence base

The principal governing and implementation sources reviewed were:

- [`PLATFORM_SOURCE_OF_TRUTH.md`](/tmp/paeds_resus_app_assessment/docs/PLATFORM_SOURCE_OF_TRUTH.md)
- [`CLINICAL_SAFETY_REGISTER.md`](/tmp/paeds_resus_app_assessment/docs/CLINICAL_SAFETY_REGISTER.md)
- [`EVENT_MODELS_V1.md`](/tmp/paeds_resus_app_assessment/docs/EVENT_MODELS_V1.md)
- [`PROFESSIONAL_EVIDENCE_LEDGER.md`](/tmp/paeds_resus_app_assessment/docs/PROFESSIONAL_EVIDENCE_LEDGER.md)
- [`PAEDS_RESUS_CERTIFICATION_MODEL.md`](/tmp/paeds_resus_app_assessment/docs/PAEDS_RESUS_CERTIFICATION_MODEL.md)
- [`code-ready-community-mvp-end-to-end-runbook.md`](/tmp/paeds_resus_app_assessment/docs/code-ready-community-mvp-end-to-end-runbook.md)
- [`code-ready-community-mvp-requirement-matrix.md`](/tmp/paeds_resus_app_assessment/docs/code-ready-community-mvp-requirement-matrix.md)
- [`ResusGPS.tsx`](/tmp/paeds_resus_app_assessment/client/src/pages/ResusGPS.tsx)
- [`ProviderToday.tsx`](/tmp/paeds_resus_app_assessment/client/src/pages/ProviderToday.tsx)
- [`CodeReadyHome.tsx`](/tmp/paeds_resus_app_assessment/client/src/pages/CodeReadyHome.tsx)
- [`server/lib/code-ready-handson.ts`](/tmp/paeds_resus_app_assessment/server/lib/code-ready-handson.ts)
- [`server/routers/community.ts`](/tmp/paeds_resus_app_assessment/server/routers/community.ts)
- [`server/services/dashboards.service.ts`](/tmp/paeds_resus_app_assessment/server/services/dashboards.service.ts)
- [`server/routers/reporting.ts`](/tmp/paeds_resus_app_assessment/server/routers/reporting.ts)
- [`server/lib/resuspass.ts`](/tmp/paeds_resus_app_assessment/server/lib/resuspass.ts)
- [`server/routers/care-signal-events.ts`](/tmp/paeds_resus_app_assessment/server/routers/care-signal-events.ts)
