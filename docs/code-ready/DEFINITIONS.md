# Code Ready and ResusPass: definitions

Status: owner approved the direction on 2026-12-19; wording below is the working definition. Public pages that still say "ward" are listed at the end and are changed separately.

## Code Ready

**Code Ready is a title that can be held by an individual, a team or an institution** (owner decision, 2026-12-19). It is earned by evidence, and it can lapse.

- **Individual:** a person whose Paeds Resus ResusPass courses are current.
- **Team:** colleagues who trained together and meet the team rule below.
- **Institution:** an institution that trains its staff through the Institutional Life Support Training Program (ILSP), which is Code Ready for institutions. The institution pays for its staff in bulk (KES 7,000 per provider at the institutional rate) and its providers train as individuals and teams. How ILSP and the individual route are presented as one offering is still to be designed; it must not change what ILSP institutions already pay or receive.

**The individual and team programme: Code Ready is a team-based Life Support programme from Paeds Resus Limited.** Colleagues who work, or will work, a code together train together: BLS and ACLS coursework, team simulations, and one hands-on day. It costs KES 7,000 in total, paid as you go from KES 1,000.

**Who it is for.** Nurses, interns, clinical officers and doctors. A team is the people who choose to train together: ward colleagues, classmates, or interns who rotate through different departments. A learner does not have to register a ward or facility to join. A team may state where it works, and that statement is the team's own, not checked by Paeds Resus.

**What a learner gets.**
- Paeds Resus certificates for the courses completed, collected in a ResusPass.
- Free AHA prework (videos and self-assessment).
- Optional AHA eCards, paid for separately, issued only after their AHA requirements are met with an AHA instructor.
- Free access to Paeds Resus PALS coursework and simulations when 2 invited colleagues have each paid KES 3,000, and NRP as well at 5. This is online coursework and simulations only: no hands-on session, exam or certificate is included.

**What Code Ready is not.** It is not an AHA course, licence, accreditation or guarantee of clinical outcomes. Fees are non-refundable as set out in the Terms of Use.

**What "ready" means.** "Ready" describes evidence, never a promise. A person is ready to the extent that their ResusPass courses are current. A team is ready to the extent that its members hold current ResusPasses, have cleared the core ward-board situations, and the team's hands-on day is signed off by an instructor. Readiness is a status that can lapse; it is not a permanent title.

## ResusPass

**A ResusPass is one credential per person that lists the Paeds Resus courses they hold, each with its expiry.** It is built only from provider certificates Paeds Resus has issued, so it can never claim more than those certificates do.

- **Courses it can list:** BLS, ACLS, PALS, NRP and Institutional Life Support.
- **Validity:** each course is current for 2 years from issue; if a certificate has no expiry date, it is worked out from the issue date.
- **Gate passes:** progress through Phases 1 to 3 is shown as gate passes, which are progress stamps and not certificates.
- **Checking it:** anyone can check a ResusPass by QR code on the public page `/resuspass/:code`. The page shows what is held and whether each course is current.
- **What it is not:** it is not an AHA card, a licence, an accreditation, or proof of competence on any given day. This matches Terms of Use section 6.

## Team readiness (built 2026-12-20, owner: 'proceed')

A team is Code Ready when it has at least 4 members, the ward board is fully cleared by the team, every member has passed the BLS and ACLS final exams, and every member has been signed off on a hands-on day. It is valid for 90 days from the latest sign-off, then shows as lapsed. The place is declared by the team, not verified. It is computed from existing data (`shared/code-ready-readiness.ts`, `server/lib/code-ready-readiness.ts`) and shown on the team page; there is no new table. A public check page and a printable certificate are not built yet.

## Public wording

Changed 2026-12-20 to say team instead of ward or cohort in the public price line, share prompt, FAQ, preparedness page, home button and receipt email.
