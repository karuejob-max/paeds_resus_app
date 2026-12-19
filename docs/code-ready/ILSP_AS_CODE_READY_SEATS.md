# ILSP as Code Ready for institutions: design note (DRAFT, needs owner approval before any build)

Owner decision, 2026-12-19: an ILSP-sponsored provider sees themselves as a normal Code Ready learner with a "sponsored by" label. Code Ready is a title for individuals, teams and institutions; ILSP is the institutional route.

## What ILSP is today (read from the code)
- One course, `paeds_resus_ils`, with its own enrolments, certificates, delivery sessions and practical assessments (`server/routers/institutional-life-support.ts`, `ils*` tables).
- An institution coordinator selects linked provider accounts and places one bulk order (KES 10,000 list, KES 7,000 per provider at the institutional rate). Bank transfer proofs are confirmed by an admin.
- Optional AHA add-on (KES 18,000, within 90 days of certification) and institutional AHA access codes.
- Pilot cohorts, operational cases and reminders sit alongside.
- The ILSP price equals the individual Code Ready price (KES 7,000), so "an institution buys Code Ready seats" needs no repricing.

## Proposal
1. **A seat is a paid Code Ready enrolment with a sponsor.** When an ILSP order is paid, each assigned provider gets a `codeReadyEnrollments` row credited through the existing ledger (a new ledger kind such as `institution_seat`, referencing the order), so the provider's ladder (1,000 / 2,000 / 2,000 / 2,000) is paid in full by the institution.
2. **The learner sees the normal Code Ready home**, plus "Sponsored by <institution>". They never see prices or payment prompts for the steps the institution paid.
3. **The institution keeps its portal** for ordering, assigning, replacing a provider, and seeing progress (existing roster, metrics and replace-provider procedures), now reading Code Ready progress.
4. **Teams:** providers sponsored by one institution can be placed in teams together (the same-team default), and still may invite colleagues.
5. **Certificates and ResusPass** are unchanged: ResusPass is built from issued certificates.

## Must be decided
- What happens to existing ILSP enrolments and certificates (leave in place; show them on ResusPass as they are today).
- Where the AHA add-on and access codes live (keep them in the institution portal for now).
- Whether the ILSP-only "Institutional Life Support" course stays a separate course or becomes the Code Ready BLS and ACLS path.
- Whether a replaced provider's seat can be reassigned, and what the former provider keeps.
- Terms of Use: payment and refund wording for institutions vs individuals.

## Risks
- Money: any change to order handling needs a migration plan and tests against real order shapes.
- Existing paid institutions must not lose what they bought or see their coordinators' workflows change without notice.
- No production schema change without explicit owner approval (see AGENTS.md).

## Suggested order
1. Add the `institution_seat` ledger kind and a read-only "sponsored by" label (no payment change).
2. Create seats from newly paid ILSP orders only.
3. Move the coordinator's progress views to Code Ready data.
4. Decide about existing orders after the first institution has run through the new path.
