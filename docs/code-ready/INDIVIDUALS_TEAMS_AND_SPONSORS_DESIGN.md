# Code Ready: individuals, teams and (next) sponsors

Written 18 Dec 2026 from the owner's four instructions. This is the design the build follows. Part 4 is not built yet.

## 1. The owner's thoughts, organised

1. Move every NERP and IERP learner into Code Ready.
2. Keep "fees are not refundable" in the Terms only. Public pages must not say it. Ticking the Terms box is the agreement.
3. A shared invite link must put the sharer and the friend in the same team, including a sharer who came from NERP or IERP and is moved.
4. Build a funnel view so drop-off can be seen.
5. Then: wards or departments paying for their team, in full or in part, and a sponsor (for example a consultant) paying for a team's nurses.

## 2. Critique

| Thought | What is right | What could go wrong | Refinement |
|---|---|---|---|
| Move everyone | One programme, one support load, one set of pages. The move copies money and never touches old records. | A button that moves everyone can move records that need a person first (sponsored fees, two programmes, a total that does not add up). Moving without telling people is confusing. | Move everyone who is safe, list the rest for a person. Never email. Show a "You are now in Code Ready" welcome on their page. Keep "move" safe to repeat. |
| Refund wording off public pages | Fewer reasons to hesitate at the pay button. | Hiding a rule must not mean misleading. | Terms hold the rule and the tick box accepts it. Public pages stay silent: no "refundable" claim either way. The pay card links to the Terms. |
| Invite link = same team | Colleagues train together, which is the point of a team. | There are two links today (a personal link for the colleague bonus, a team link for seats), so people share the wrong one. A sharer with no team yet has nowhere to put the friend. Putting someone into a team without asking can feel wrong. | One idea: a friend who arrives on your link is your colleague. If you have a team they take a seat (held until their first KES 1,000). If you do not, they wait, you see them waiting, and they join the moment you start one. They are told who they are joining and can leave until the hands-on day is booked. The team link also carries the sharer's code so the colleague bonus is still counted. |
| Funnel | The only way to know which step loses people. | Counting from page views needs tracking we do not have. A funnel without "stuck" names is a report nobody acts on. | Count from the ledger and payments, which are exact. Show each step, the drop between steps, and the people stuck at each step (no names or phone numbers beyond what the admin pages already show). |
| Individuals and teams first | A learner alone or in a short team can stall on the last KES 2,000. | The hands-on day needs 4 teammates paid in full; one slow payer blocks three others. | Make the blocker visible to the learner and the organiser (who is short, by how much), to the admin (stranded teams), and to the funnel. Fixing the rule itself (open team, lower minimum, online day) is an owner decision, listed in part 5. |
| Sponsors next | Employers and senior staff are the larger payers. | If a sponsor pays "a team" as one lump, one learner's record can no longer say what they paid, and the 4-in-full rule becomes unreadable. | Keep one rule: the learner's own ledger is the only source of truth. A sponsor is a payment source that credits learner ledgers. See part 4. |

## 3. What is built in this change

No database change.

1. **Move everyone safe**: admin button runs the existing safe move for every NERP and IERP learner who is not blocked and not already moved, in batches, and reports how many moved and who needs a look. Writes only Code Ready tables. Sends nothing.
2. **Public wording**: "Fees are not refundable" removed from the Code Ready how-it-works strip, pay card, card add-on and switch card. The Terms are unchanged. Admin-only pages keep their internal notes.
3. **Colleagues share a team**: `server/lib/code-ready-colleagues.ts`.
   - A friend's arrival (claim), their first KES 1,000, and the sharer starting a team all trigger the same placement. Placement only fills a seat when the friend has no team and no held seat, and the team is open, not full and not locked. Otherwise nothing changes and the reason is logged.
   - The sharer sees colleagues waiting. The friend sees who invited them and which team they are joining or waiting for.
   - The team link now carries the sharer's code, so the colleague bonus counts for team links too.
4. **Funnel**: `server/lib/code-ready-funnel.ts` and an admin card. Steps: new accounts, payment started, KES 1,000 paid, in a team, team of 2 or more, KES 3,000, KES 5,000, KES 7,000, hands-on requested, scheduled, signed off. Plus by source, M-Pesa failures, money collected, a 14-day trend of first payments, and the stuck lists.

## 4. Next: sponsors (not built)

**Rule:** every shilling credits a named learner's ledger. A sponsor decides *whose* ledger and *how much*, never changes the rules.

- **Sponsor**: any signed-in person or an institution (a consultant, a ward in charge, a facility, an NGO). Needs a payer record (who, contact, how they pay).
- **Sponsorship**: sponsor, target (a team, or named learners), coverage, and an optional cap per learner. Coverage options:
  - full: tops each learner up to KES 7,000;
  - partial: a fixed share (for example the first KES 3,000 so BLS opens), the learner pays the rest;
  - per step: pays specific steps (for example every KES 1,000 first step).
- **Mechanism**: a sponsor payment (M-Pesa, bank, invoice) is split by the sponsorship into ledger credits with a new payment kind `sponsor`, tagged with the sponsorship id. The learner sees "Paid by Dr Wanjiru" against those lines. Hands-on readiness (4 paid in full) then works unchanged, because it reads ledgers.
- **Team-level sponsor** (a ward pays for whoever joins): a team may carry a standing sponsorship with a seat limit and a budget; each new member's first step is credited until the budget is used. The organiser sees remaining budget; the sponsor sees a statement.
- **Controls**: sponsor can pause or cap; credits are never reversed (non-refundable stays true for the learner); a sponsor statement lists each credit; sponsor payments for people who leave a team stay with that learner.
- **Needs from the owner**: who can sponsor (any user, or approved only), payment route for institutions (invoice or M-Pesa paybill), whether a sponsor sees learner progress (recommend: completion only, no scores), tax receipts.
- **Schema when built**: `codeReadySponsors`, `codeReadySponsorships`, `kind = 'sponsor'` plus `sponsorshipId` on payment entries. One migration.

## 5. Decisions still with the owner

1. Learners without a full team: open team, online hands-on day, or a lower minimum than 4 in full.
2. Whether a friend's placement should ask them first (recommended: no, held and reversible, as built).
3. Whether to email moved learners (nothing is emailed by this change).
4. Sponsor questions in part 4.

## 6. Update, 18 Dec 2026 (later): one link, one team per person

Owner idea, refined and built in the same change:
- **Everyone has a team named after them.** It is made real only when needed (a colleague arrives, or the founder starts it), so there are no empty teams in the admin. Founder can rename it.
- **No facility, ward or county at sign-up.** A team is the people who invited each other. Place matters only on the hands-on day, so county and venue are asked then.
- **Chains and overflow.** A colleague joins the inviter's team; when it is full (8, counting held seats) the next colleague joins a team founded by one of the inviter's earlier colleagues, or starts their own.
- **Founder credit.** KES 500 off the founder's own balance for each colleague who has paid KES 3,000 of their own money, up to KES 3,500, never above what they owe. Credit is not cash and is not refundable. It sits in the ledger as `referral_credit`, so every shilling is still on a named learner's record. The free PALS (2 colleagues) and NRP (5) stay.
- **Switch.** `CODE_READY_REFERRAL_CREDIT_KES` sets the amount; 0 turns it off.
- **Not built yet:** sponsors (part 4), instructors claiming hands-on days themselves, automatic nudges to founders, a WhatsApp link preview (needs server-rendered page tags).
