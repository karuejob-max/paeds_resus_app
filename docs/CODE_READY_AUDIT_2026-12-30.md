# Code Ready audit — 30 December 2026

**Verdict: Code Ready is a real product foundation with a usable full-pathway pilot, but it is not yet a fully proven end-to-end commercial product.** The strongest parts are the one-account model, staged payment ladder, team-based progression, production migration 0242, practical review controls, AHA boundary wording, and the Community registration/certificate architecture. The largest failures are the incomplete BLS-only pathway, incomplete proof of production Calendar delivery, inconsistent credential and certificate lifecycle controls, and gaps between the intended learner experience and the current implementation.

This is a Code Ready-specific audit. It does not assess ResusGPS, institutional IERS, or the wider Paeds Resus platform except where they affect Code Ready. No application code, production data, payment, enrolment, certificate, invitation, Calendar event, or deployment was changed during this audit.

## Summary

- **Full Code Ready:** suitable for a controlled pilot. The core learner journey exists and the live authenticated smoke test loaded correctly for an already-enrolled full-pathway account.
- **BLS-only:** **not release-complete**. The UI and pricing exist, but hands-on sign-off still requires ACLS data in the server path.
- **Community:** public legacy page and no-payment pilot are usable. Production invitation delivery and 15-session Calendar mapping remain unproven.
- **Pricing:** the intended KES 7,000 Code Ready ladder and KES 7,500 BLS-only ladder are defined in shared code. Public and learner wording still needs one governed pricing contract.
- **Payments:** staged progression is visible and M-Pesa foundations exist. Reconciliation, stalled-learner reminders, transferred-learner treatment, and every edge case need one canonical state model.
- **AHA integration:** the product correctly describes AHA eCards as optional add-ons and keeps Paeds Resus completion separate. External pre-work capture is useful, but evidence storage and review need stronger privacy and operational controls.
- **Credentials:** ResusPass and course certificates are useful evidence records. They are not yet sufficiently revocable, expiring, or historically immutable to support a high-trust professional credential claim.
- **Hands-on:** instructor approval, course qualification, holds, checklist versions, sampled review, video evidence, and payout records are strong foundations. The sign-off path is currently hard-coded around both BLS and ACLS.
- **Conversion:** Community-to-Code Ready conversion is present conceptually, but the learner must understand the next step, amount due, what attendance means, what creates CPD, and what Code Ready adds. Some of that is currently scattered across pages.

## Decision by Code Ready product surface

| Surface | Status | Honest assessment | Highest-impact action |
|---|---|---|---|
| Public Code Ready landing | **Partial / live** | Clear recommended Code Ready route, KES 7,000 headline, KES 1,000 start, BLS-only alternative, and optional AHA add-ons. | Replace scattered copy with one pricing and credential contract. Explain exactly what each payment unlocks and what is excluded. |
| Enrolment and pathway choice | **Implemented / partially tested** | One account and one dashboard are present. Full Code Ready and BLS-only choices are visible. | Test clean unenrolled, BLS-only, upgrade, partial-payment, legacy-transfer, duplicate-payment, and failed-payment journeys with labelled identities. |
| Full Code Ready ladder | **Implemented / pilot-ready** | Four stages are defined: KES 1,000, then KES 2,000, KES 2,000, and KES 2,000. Feature unlocking is explicit. | Make stage, amount remaining, unlocks, and next action consistent everywhere. Prevent contradictory old “team simulation” language. |
| BLS-only pathway | **Unsafe to claim complete** | Three KES 2,500 stages and AHA BLS eCard processing are defined. The UI offers upgrade to Code Ready. | Create a genuinely BLS-only hands-on, sign-off, exam, evidence, and credential path. Remove any ACLS dependency from server completion logic. |
| Team creation and invitations | **Implemented / needs funnel proof** | Team organiser, team membership, invite link, paid-member thresholds, and team readiness calculations exist. | Explain that joining a team is not attendance, competence, or completion. Test invite expiry, duplicate joins, inactive members, and team changes after payment. |
| BLS/ACLS coursework | **Implemented / partially tested** | Course and simulation steps are represented. Code Ready and AHA pre-work boundaries are visible. | Reconcile course count/labels, state ownership, and completion evidence. Ensure a payment cannot open a step that the learner cannot complete. |
| ACLS bridge | **Implemented / useful** | Learners can use official AHA eLearning while saving, record 70%+ attempts, weak areas, and upload score/completion evidence. | Add clear privacy/retention language, review status, accepted evidence rules, and a non-blocking support route for external-account mismatch. |
| Online simulations | **Implemented / wording needs correction** | Self-paced and team simulations are both represented. | Stop calling the entire area “team simulations” when some work is self-paced. Show which activity is individual and which requires the team. |
| Hands-on booking and sign-off | **Strong foundation / pathway defect** | Instructor qualification, approval, holds, sampled review, checklist versions, video upload, sign-off, and payout tracking exist. | Split BLS-only and full Code Ready assessment rules. Add privacy retention and learner-visible scheduling SLA/fallback. |
| Final exams | **Implemented / evidence not fully audited** | Verified final exam records are used in learner steps. | Define attempts, pass mark, retake, reviewer, result correction, and audit semantics in one policy. |
| ResusPass and certificates | **Partial** | A single pass aggregates Paeds Resus course certificates and shows validity. Public QR verification exists. | Add expiry, revocation, supersession, historical snapshots, and authoritative-name rules. Keep gate passes distinct from certificates. |
| AHA card add-ons | **Partial / wording mostly correct** | BLS, ACLS, and conditional PALS add-ons are priced separately. | Confirm live provider fees, issuance workflow, eligibility, and refund/cancellation language before public promotion. |
| Community entry funnel | **Pilot-ready** | Accountless registration, email verification, session briefs, county selector, international location fields, certificates, and CPD configuration exist. | Prove production Calendar mapping and delivery before claiming “register once and automatically join every session.” |
| Reminder and series enrolment | **Implemented foundation / delivery evidence needed** | Series enrolment and reminders have migration 0240 and reminder delivery tables. | Test actual email delivery, cancellation, opt-out, retry, duplicate prevention, timezone, and reminder state in production-safe conditions. |
| Admin operations | **Partial** | Programme/session management, publication readiness, invitation monitoring, retry, manual review, attendance, and certificate tools exist. | Add session-scoped authorisation, durable awaited audit for critical actions, and a single operational dashboard. |
| Reporting and conversion | **Partial** | Conversion cohorts and distinct states are modelled. | Separate registered, verified, attended, interested, claimed, paid, progressing, completed, and certified populations in every report. |

## What is actually proven

### Production evidence

Migration 0242 is applied and verified in production. The `codeReadyEnrollments.pathway` field is present, non-null, and defaults to `code_ready`. The authenticated smoke test loaded the live full Code Ready home for an already-enrolled account. It displayed the staged journey, M-Pesa amount, team, BLS, ACLS, simulations, hands-on, and ResusPass areas. The public Code Ready page loaded and displayed the Code Ready and BLS-only choices.

That smoke test did not cover a clean unenrolled account, BLS-only enrolment, BLS-only upgrade, failed payment, partial payment, transferred learner, or new team invitation. No payment or new enrolment was submitted during the test.

The Community increment has production migration 0239 evidence, including certificate tables, session learning objectives, location fields, and indexes. The public Community page and 15 sessions are live. A pilot registration and email verification were completed. The original verification-link defect pointed to `localhost:3000` and was fixed through the deployed base-URL changes.

Production Calendar invitation delivery remains unverified. The pilot did not capture provider acceptance, Calendar readback, an invitation email, or a participant join link. Marketing must not promise automatic access on the basis of the disposable event test.

### Disposable-event evidence

The personal Gmail organiser account was tested with a disposable event. The invited account `paedsresus254@gmail.com` entered through “Join anyway.” The uninvited account `masterskitchenacademy@gmail.com` received “Ask to join” and remained waiting for host admission. This proves the tested disposable event behaviour for those accounts. It does not prove Workspace Trusted/Restricted controls, all 15 production meetings, second-host authority, or production invitation delivery.

### Code and test evidence

The Community requirement matrix records passing TypeScript, protected CI, build, focused Option B, scheduler, public API, certificate, and disposable MariaDB rehearsal checks. The matrix also records certificate issuance idempotency, independent attendance state, manual review for ambiguous provider outcomes, and production migration 0239 verification.

These are valuable implementation and rehearsal results. They do not replace production evidence for external Calendar side effects, invitations, participant admission, email delivery, or every learner pathway.

## P0 Code Ready blockers

### 1. BLS-only cannot be sold as complete

The public page says BLS-only is a three-stage KES 7,500 pathway. The learner dashboard says the final stage covers BLS hands-on training and AHA BLS eCard processing. The shared ladder also defines BLS-only correctly.

The server hands-on logic still loads both BLS and ACLS rows, evaluates both checklists, requires both courses to be paid in full, and signs off both course records. That is a direct contradiction. A BLS-only learner can reach a state that the server cannot complete without ACLS data.

**Required gate:** a BLS-only learner must complete coursework, simulations, hands-on assessment, final exam, and authorised BLS evidence without any ACLS row or ACLS checklist. The final output must state exactly what is a Paeds Resus record and what is AHA eCard processing.

### 2. Production Community access is not proven

The disposable event passed invited and uninvited admission behaviour. Production mapping and invitation delivery remain blocked in the evidence matrix. The system can be technically ready while the live organiser account, event mapping, provider permission, worker environment, or guest configuration is wrong.

**Required gate:** for each production session, verify the authoritative event ID, Meet code, date/time, guest visibility, invitation acceptance, delivery state, and participant join behaviour. Capture evidence without exposing participant emails publicly.

### 3. Credentials need lifecycle controls

The working definition says Code Ready can lapse and ResusPass courses have two-year validity. The implementation audit found that the bearer ResusPass lacks expiry, revocation, rotation, and historical snapshot controls. Certificates lack first-class revoked, void, and superseded states.

**Required gate:** add server-enforced expiry and revocation, immutable issued snapshots, replacement history, QR behaviour after revocation, and clear “current” versus “historical” display. Do not allow a copied bearer link to remain authoritative forever.

### 4. Payment and progression states need one source of truth

The shared pricing model is clear. Learner views also show the next amount. Legacy learner treatment, payment reminders, stage overrides, and sponsored or transferred learners introduce additional states. If these are computed differently by page, a learner can receive conflicting instructions.

**Required gate:** one server-owned progression contract must answer: amount paid, amount due, current stage, unlocked features, next action, payment status, failure state, refund/chargeback state, legacy override, and support action. Every page reads that contract.

## P1 gaps affecting conversion and trust

- **The landing page is too compressed.** It gives the price and start button, but not a complete decision explanation for a learner comparing Code Ready with BLS-only. It should state who each route is for, what the learner gets at each stage, what the AHA card means, and when hands-on access opens.
- **BLS-only is positioned as an alternative without explaining the strategic difference.** Code Ready should remain the recommended pathway. BLS-only should be clearly labelled as a standalone employment-oriented route with a direct upgrade path and no loss of progress.
- **The next action is better than before but not fully transparent.** A learner should see “You have paid,” “You need,” “This payment opens,” “What you can do now,” and “What happens after completion.”
- **Team simulation wording is misleading.** The product includes individual self-paced work and team activities. The labels should distinguish them at the step level.
- **The ACLS bridge can create evidence debt.** Learners may upload screenshots or certificates that require review. The UI needs a visible submitted, under review, accepted, rejected, and resubmit state.
- **Hands-on scheduling is an operational bottleneck.** Learners need a response time, available locations, cancellation rules, and manual fallback if no date is available.
- **The learner does not always know the difference between a gate pass, course certificate, AHA eCard, CPD point, and ResusPass entry.** This is a conversion and trust issue, not only a legal-copy issue.
- **Community conversion needs explicit states.** Registration, verification, series opt-in, session attendance, certificate issuance, CPD credit, account claim, Code Ready interest, payment, and completion must remain separate.
- **Community CPD must write to the canonical CPD ledger.** A community certificate that shows points without a corresponding ledger record creates future reconciliation problems.
- **Historical identity matching should not rely on email alone.** Email can change, be shared, or be mistyped. Explicit claims and unresolved states are safer.
- **Hands-on video evidence needs a retention policy.** The product stores and serves learner video to authorised reviewers, but the learner-facing consent, retention period, deletion process, and access audit need to be explicit.
- **Reminder automation needs outcome evidence.** The reminder tables and worker exist. The business needs delivery, open, click, payment continuation, and opt-out evidence before calling the reminders effective.
- **Admin critical actions require durable audit.** Publishing, changing Meet links, attendance correction, certificate issuance, revocation, and manual invitation resolution need an awaited auditable operation record.

## What is strong and should be preserved

- Keep the **one account, one dashboard** model. Do not split Community, Code Ready, AHA preparation, certificates, and CPD into separate learner identities.
- Keep the **KES 7,000 full Code Ready ladder**: KES 1,000 to start, followed by KES 2,000 stages. The ladder reduces the first-payment barrier while preserving a clear total.
- Keep the **KES 7,500 BLS-only price and three KES 2,500 payments**, but do not promote it as complete until the server pathway is repaired.
- Keep **first payment before paid content unlocks**. This protects both learner expectation and revenue integrity.
- Keep **AHA eCards as optional separate add-ons**. Never present a Paeds Resus certificate as an AHA card.
- Keep the **ACLS bridge**. It gives learners productive work while they save. It should remain complementary evidence and must not be described as paid ACLS completion.
- Keep **sampled practical review, instructor holds, checklist versions, and instructor approval**. These are stronger than an unchecked “completed” flag.
- Keep **attendance separate from invitation and registration**. A person registered for a session has not necessarily attended it.
- Keep the **server-owned 15-session manifest and publication readiness checks**. The browser must not decide what a valid programme is.
- Keep **blocked manual review for ambiguous provider outcomes**. A Calendar worker must never blindly retry a side effect after lease expiry.
- Keep the conservative runbook rule: no automatic Calendar/Meet claim until provider evidence exists.

## Remediation sequence

### Days 1–3: stop unsafe claims

Freeze promotion of BLS-only completion, automatic production Meet access, guaranteed email delivery, and any language that equates Code Ready, ResusPass, CPD, competence, licensure, or AHA certification. Publish one internal claim matrix.

### Days 4–7: repair BLS-only

Refactor hands-on learner state, checklist evaluation, sign-off, final exam, certificate, and ResusPass logic by pathway. Add a BLS-only fixture with no ACLS rows. Test the full route from first payment to final evidence.

### Days 8–12: unify progression and credentials

Make one server-owned learner progression response. Add certificate and ResusPass lifecycle states. Reconcile gate passes, certificates, CPD, AHA eCards, and expiry wording.

### Days 13–17: close Community production evidence

Verify production mapping and invitation delivery for all sessions using approved test identities. Confirm Calendar guest visibility and Meet admission. Verify reminder delivery and cancellation. Keep automatic access claims disabled until all evidence passes.

### Days 18–22: strengthen operations

Add session-scoped admin authorisation, durable audit for critical mutations, video retention/consent, manual scheduling fallback, and CPD ledger linkage.

### Days 23–30: run the commercial pilot

Test fresh enrolment, BLS-only, upgrade, full Code Ready, Community-to-account claim, team invite, payment pause, reminder continuation, hands-on scheduling, certificate download, QR verification, and support recovery. Use labelled identities and record actual outputs.

## Validation

- Code Ready public page and authenticated full-pathway home were verified in the live smoke test.
- Production migration 0242 was applied and verified read-only.
- Production Community migration 0239 and certificate-related verification are recorded as passed in the requirement matrix.
- The Community requirement matrix records protected CI, TypeScript, build, focused tests, scheduler tests, public API tests, certificate tests, and disposable MariaDB migration rehearsal as passing.
- The disposable personal-Gmail event tested invited direct entry and uninvited host-controlled admission.
- Production Calendar mapping and invitation delivery remain blocked in the current evidence record.
- Fresh unenrolled, BLS-only, upgrade, failed-payment, and transferred-learner smoke tests were not completed with the available already-enrolled account.
- No code, production data, schema, configuration, payment, invitation, certificate, or Calendar record was changed during this audit.

## Risks

- Selling BLS-only before repairing its server path can strand paying learners at hands-on sign-off.
- Inconsistent payment state can cause learners to pay again, lose confidence, or receive the wrong next action.
- A permanent ResusPass bearer link can expose stale or revoked evidence.
- Unproven production Calendar delivery can make Community marketing generate registrations without usable session access.
- Ambiguous CPD and certificate records can create disputes with learners and institutions.
- Stored hands-on videos create privacy and retention obligations.
- Reminder emails without reliable delivery and opt-out evidence can damage trust.
- Legacy learner imports and email-only matching can create duplicate or misattributed records.

## Next best step

The highest-impact Code Ready action is to **repair and independently test the BLS-only pathway before further sales promotion**. It is the clearest current contradiction between what the product sells and what the backend can complete. In parallel, keep Community marketing limited to registration and attendance language until production Calendar invitation delivery is evidenced.

## Evidence base

- [`DEFINITIONS.md`](/tmp/paeds_resus_app_assessment/docs/code-ready/DEFINITIONS.md)
- [`CodeReadyLanding.tsx`](/tmp/paeds_resus_app_assessment/client/src/pages/CodeReadyLanding.tsx)
- [`CodeReadyHome.tsx`](/tmp/paeds_resus_app_assessment/client/src/pages/CodeReadyHome.tsx)
- [`code-ready-pricing.ts`](/tmp/paeds_resus_app_assessment/shared/code-ready-pricing.ts)
- [`code-ready-handson.ts`](/tmp/paeds_resus_app_assessment/server/lib/code-ready-handson.ts)
- [`code-ready-community-mvp-requirement-matrix.md`](/tmp/paeds_resus_app_assessment/docs/code-ready-community-mvp-requirement-matrix.md)
- [`PAEDS_RESUS_CERTIFICATION_MODEL.md`](/tmp/paeds_resus_app_assessment/docs/PAEDS_RESUS_CERTIFICATION_MODEL.md)
- [`PROFESSIONAL_EVIDENCE_LEDGER.md`](/tmp/paeds_resus_app_assessment/docs/PROFESSIONAL_EVIDENCE_LEDGER.md)
