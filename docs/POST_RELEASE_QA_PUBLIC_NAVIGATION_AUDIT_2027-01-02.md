# Post-release QA and public navigation audit — 2 January 2027

**Verdict: the deployed hardening release is live and the core separation between free Community Simulations and paid Code Ready referrals is working, but the public navigation surface is not trust-safe for broad growth promotion.** The most serious defect is the live ACLS duration claim. The site publishes **“Total time (AHA recommendation): 4 hours”** on the training hub and ACLS landing page. The American Heart Association currently lists approximately **15.50–16.50 hours with breaks for the full ACLS course**, **13.25–14.25 hours with Video Prework**, and **6.75–7.75 hours for the HeartCode ACLS hands-on session alone**.[1] The 4-hour claim must be removed or corrected before further public promotion.

The second major issue is positioning. The public home page offers hospital preparedness, Code Ready, free Community readiness sessions, AHA Direct courses, provider readiness, institutional readiness, family content, Fellowship, ResusGPS, and several legacy or specialist destinations. This is a lot of choice for a healthcare provider arriving with one immediate question: “Which path gives me the training or readiness I need?” The navigation works in many places, but it still makes the user compare product categories before understanding the difference between a Paeds Resus learning record, an AHA credential, a free practice session, and a paid course.

## 1. Controlled QA result

### What was tested safely

The walkthrough used the existing disposable-looking production QA account displayed as **QA**, associated with **Paeds Resus QA Test Institution**, Emergency Department, nurse. The account already had the confirmed profile and terms state. It was started on Code Ready without submitting a payment.

No real payment was made. No live learner’s account was modified. No referral was fabricated. No production certificate, attendance record, Calendar event, or instructor approval was created.

### QA evidence matrix

| Area | Live result | Evidence status | Assessment |
|---|---|---|---|
| Code Ready baseline | Home displayed the staged pathway, M-Pesa amount field, free Community sharing, and a separate paid Code Ready invitation action. | Confirmed live | Correct separation is visible. |
| Paid referral baseline | Team page displayed `0 joined through your link`, `0 have paid KES 3,000`, and `KES 0` earned credit. | Confirmed live | Correct zero-referral state. |
| Paid referral URL | QA referral link was `https://www.paedsresus.com/code-ready?ref=4sp0bd`. | Confirmed live | Correct attributed URL format. |
| Free Community URL | Free Community sharing was shown separately from the paid Code Ready invite. | Confirmed live | Correct commercial boundary. |
| Referral qualification | Live copy states credit applies only when a colleague joins Code Ready and makes the qualifying payment. | Confirmed live and source-supported | Correctly prevents free Community registrations from being counted as paid referrals. |
| WhatsApp fallback | Deployed implementation includes popup-block fallback to copying the referral link. | Confirmed in release validation/source | Good recovery for mobile browsers and popup blockers. |
| Native share | Deployed implementation avoids duplicating the URL in the share payload. | Confirmed in release validation/source | Good mobile UX fix. |
| PALS/NRP wording | Live team copy says two qualifying colleagues unlock Paeds Resus PALS and five add NRP. Source wording explicitly says these are not AHA provider courses or AHA eCards. | Confirmed live/source | Credential boundary is materially better than the pre-hardening wording. |
| PALS/NRP zero state | The live QA home did not render the dedicated bonus cards with `0 of 2`, `2 more`, `0 of 5`, or `5 more` messaging. The team page showed only the generic threshold copy. | Confirmed live absence; component capability confirmed in source | The user is told the rule, but not given a strong progress state. The source component is not live proof for this account. |
| Hands-on independence from referral count | Hands-on day was present in the steps. It links to the team page, where team setup and `Start without adding a place` are available. No referral gate was observed. | Confirmed live | Referral rewards do not block the hands-on route. Payment and team-readiness requirements remain separate and were not bypassed. |
| Hands-on completion | No payment or instructor sign-off was attempted. | Unverified | Do not claim the entire hands-on journey is independently completable for every pathway. |
| Two-referral PALS state | No safe production mechanism was available to create two confirmed paid referrals without modifying real commercial data. | Unverified | No evidence should be fabricated. |
| Five-referral NRP state | No safe production mechanism was available to create five confirmed paid referrals without modifying real commercial data. | Unverified | No evidence should be fabricated. |
| Approved Instructor state | The QA account is not an approved Instructor. No approved-Instructor test account was available. | Unverified | The source gate requires existing approval/certification plus completed PALS and NRP. The positive state remains untested. |
| Ordinary provider Instructor visibility | The QA account did not present an Instructor action in the ordinary Code Ready journey. | Confirmed for the tested account | Correctly avoids exposing Instructor access as an ordinary provider shortcut. |
| Payment integrity | No payment was submitted. The zero state remained zero. | Confirmed live | Safe result. |

### QA conclusion

The hardening release fixed the most dangerous conceptual problem: **free Community sharing is not treated as paid Code Ready referral progress**. Paid referral URLs are attributed, qualifying payment is explicit, and the PALS/NRP copy now separates Paeds Resus learning from AHA provider credentials.

The walkthrough did not prove the two-referral, five-referral, or positive Instructor states. Those states require safe fixtures or a staging database with controlled payment records. The correct release record is **unverified**, not “passed.”

The visible zero-referral experience is also weaker than the source component suggests. The user sees a generic promise about two and five colleagues, but not a clear progress card showing exactly how many remain. This is a conversion problem because a reward that is understood only after reading several paragraphs is not a strong referral loop.

## 2. Public route and link audit

### Primary production routes

The following production URLs returned HTTP 200 in an anonymous HTTP probe on 2 January 2027. Trailing-slash variants for the four training pages also returned HTTP 200.

| Route | Result | User-purpose assessment |
|---|---:|---|
| `/` | 200 | Public home loads. It is a broad hospital-preparedness entry page. |
| `/home` | 200 | Authenticated browser redirects into the provider workspace. Anonymous HTTP receives the app shell. This is not a suitable public campaign destination. |
| `/code-ready` | 200 | Public Code Ready landing loads with Code Ready and BLS-only choices. |
| `/training` | 200 | Public training catalogue loads. |
| `/training/bls` | 200 | Public BLS page loads. |
| `/training/acls` | 200 | Public ACLS page loads, including the incorrect 4-hour claim. |
| `/training/pals` | 200 | Public PALS page loads. |
| `/training/nrp` | 200 | Public NRP page loads. |
| `/for-providers` | 200 | Public provider chooser loads, but authenticated browser rendering showed a loading state before content resolved. |
| `/code-ready-community` | 200 | Public route exists and the client route is registered. The server-rendered HTML is only the generic shell, so the first meaningful content depends on client JavaScript and API success. |
| `/terms` | 200 | Legal page route exists. |
| `/privacy` | 200 | Legal page route exists. |
| `/help` | 200 | Support route exists. |
| `/about` | 200 | About route exists. |
| `/for-institutions` | 200 | Institutional marketing route exists. |
| `/aha-courses` | 200 | AHA Direct hub exists. |
| `/fellowship` | 200 to the app shell | Anonymous users may encounter an authentication gate rather than a public explanatory landing page. |
| `/verify` | 200 | Certificate verification route exists. |
| `/register` | 200 | Registration route exists. |

### Confirmed broken or misleading public destinations

**The footer’s “Care Signal appeals” link is broken.** `/care-signal/appeal` returned HTTP 404. It is visible in the public footer under Support & Legal. This is a direct trust defect because a user seeking help with a sensitive reporting issue is sent to a dead end.

**`/resus` and `/resusgps` are not useful anonymous destinations.** Anonymous HTTP requests returned HTTP 404. The application has an authenticated `/resus` route and a `/resusgps` redirect in the client router, but an anonymous visitor receives no public explanation or sign-in handoff. The public header labels ResusGPS prominently. A provider who clicks it while logged out can reasonably interpret a 404 as a broken product.

**`/institution` is not a useful public destination.** Anonymous HTTP returned HTTP 404, while the application contains authenticated institution routes. The public product family uses both `/institutional` and `/for-institutions`. The distinction is not obvious to a first-time hospital leader. Public links should lead to a public explanation or to a clear sign-in page, not a dead end.

**`/institutional-onboarding` returned HTTP 404 in the anonymous HTTP probe.** The client source contains a protected route and a compatibility redirect elsewhere, but the public response did not provide a usable page. This should be tested from the intended institutional invitation flow before being advertised.

**The server shell does not provide meaningful public content for several routes.** `/code-ready-community`, `/help`, `/terms`, and `/privacy` returned the generic app shell in the anonymous HTML extraction. The client application may render the content after JavaScript loads, but the server response does not give search engines, link previews, slow devices, or script-limited users the same content as the browser application. This is an SEO, trust, and resilience issue rather than a simple HTTP-status issue.

### Links that work but need better expectations

**The Code Ready start action goes to an authenticated home.** That is acceptable when the user understands that Code Ready is an account-based pathway. The page should say “Create or sign in to your learner account” before the click, because “Start Code Ready” sounds like immediate course access.

**The AHA Direct route is available as a separate path.** This is useful for people who need a standalone AHA course, but the homepage presents AHA Direct, Code Ready, and free Community sessions next to each other. The labels do not yet explain the commercial and credential differences at the point of choice.

**The free Community page has a clear separation statement.** It says registration is separate from paid Code Ready enrollment and that the sessions are not formal certification. This is a strong safeguard. The page still includes an “Explore paid Code Ready” link next to the next session, so the conversion path is present without silently turning attendance into payment or certification.

## 3. The ACLS duration claim is wrong and high risk

### What the live site says

The public training hub renders:

> Total time (AHA recommendation): 4 hours

The public ACLS landing page renders the same duration. Its narrative also says the course includes online cognitive content and a practical megacode session. A reader can therefore interpret 4 hours as the total ACLS course duration.

The live metadata source sets:

```text
ACLS total: 4 hours
ACLS cognitive coursework: ~3.5 hours online
```

The same shared metadata sets BLS at 1 hour total and NRP at 6 hours. The source comments acknowledge that the values are a “CEO-standard” set and that older catalogue values differ. The public copy nevertheless labels them **AHA recommendation**, which makes the claim authoritative rather than internal or approximate.

### What the AHA states

The official AHA ACLS course-options page states that all ACLS course options teach the same AHA science and result in the same Association ACLS Course Completion Card. It lists the following approximate times with breaks:[1]

| AHA option | Approximate time |
|---|---:|
| Full ACLS Course | 15.50–16.50 hours |
| ACLS Course with Video Prework | 13.25–14.25 hours |
| ACLS Update Course with Video Prework | 8.25–9.25 hours |
| ACLS Update Course | 8.50–9.50 hours |
| HeartCode ACLS hands-on session | 6.75–7.75 hours |
| HeartCode ACLS online portion | Varies by learner experience |

The AHA also states that the ACLS Provider Course Completion Card is valid for two years after successful completion.[1]

### Audit judgment

The live **4-hour ACLS duration claim is false as a description of the full AHA ACLS course**. It might have been intended to describe an internal online workload, but it is placed in a field labelled “Total time (AHA recommendation).” That is not a harmless rounding issue.

The claim can damage trust in four ways:

1. A learner may pay expecting a four-hour course and later discover a much longer AHA or hands-on requirement.
2. An employer may question whether the advertised pathway is an authentic AHA course pathway.
3. Search engines may surface the incorrect duration as structured course metadata.
4. The claim makes Paeds Resus appear to be shortening an AHA course while invoking the AHA’s authority.

The public wording should distinguish three things:

- **Full AHA course duration**, using the applicable AHA option and current official source.
- **Paeds Resus online cognitive workload**, labelled as an estimate based on the platform’s modules.
- **Paeds Resus practical session duration**, labelled as the local session requirement and never presented as the complete AHA course duration unless it is.

The same source-of-truth review must be applied to BLS, PALS, NRP, and Instructor durations. The AHA course pages should not use a single generic total-hour value when course delivery method changes the answer.

## 4. Credential and trust claims

### Correct safeguards already visible

The Code Ready landing page says the learner receives a **ResusPass**, which is a record of Paeds Resus courses completed. It presents an AHA eCard as optional. The authenticated Code Ready home says Code Ready gives Paeds Resus certificates and keeps AHA eCards separate.

The Community page says the sessions are free readiness sessions, not formal certification. The deployed PALS and NRP bonus wording says the pathways are Paeds Resus learning and simulations, not AHA provider courses or AHA eCards.

The training pages state that cognitive completion is separate from instructor practical sign-off. They also include an AHA Training Site trust component and a disclaimer to follow facility policy and local guidance.

These distinctions should be preserved.

### Remaining trust risks

**“AHA-aligned” and “AHA-certified” sit close together.** The public pages use “AHA-aligned” in headings and also answer FAQ questions with AHA certification language. The issuer and card boundary is explained, but it is not always placed beside the first payment CTA. A first-time learner can still read “AHA-aligned certification” as “an AHA card is included.”

**The NRP page uses high-authority language while its operational pathway is less concrete.** It says Paeds Resus coordinates NRP-style training and that a cohort may include AHA-recognized certification. This needs a clear course-by-course answer: whether the current public offer issues an AHA NRP card, a Paeds Resus learning record, or only an interest pathway at the time of enrollment.

**The Code Ready reward copy can be read as a certification reward.** “Free Paeds Resus PALS learning + simulations” is better than “free PALS,” but the generic team copy still says “Two colleagues unlock free PALS; five add NRP.” The shorter wording should use the full boundary everywhere: “Paeds Resus PALS learning and simulations; not an AHA PALS provider course or eCard.”

**The live AHA add-on prices are anchored to a static exchange rate.** The Code Ready page shows USD 27 as about KES 3,510 and USD 62 as about KES 8,060 at KES 130/USD. The page says the price is set in dollars and paid in shillings, which is honest, but it still looks like a current fixed Kenyan price. The user needs the actual payment amount, the provider fee source, and a statement that the final shilling amount may change before payment.

**ResusPass validity is stronger in copy than the wider lifecycle evidence.** The public Code Ready page says it is valid for two years and verifiable by QR code. Prior audits identified missing or incomplete expiry, revocation, rotation, and historical-snapshot controls. A high-trust credential claim should not rely on a permanent bearer link or an unclear revoked state.

## 5. Does the public navigation serve its purpose?

### The intended purpose

The public page should help a healthcare provider or hospital decision-maker answer four questions quickly:

1. Am I here for my own AHA course, Code Ready team readiness, free practice, or institutional readiness?
2. What does each route include and exclude?
3. What credential or record will I receive?
4. What is the next action and the real time and cost commitment?

### What works

The homepage has a strong high-level audience split. “My own readiness,” “AHA Direct courses,” “Our institution’s readiness,” and “As family or a caregiver” are understandable entry points.

The homepage’s Code Ready CTA is visible and the public Code Ready page is short. The Code Ready page communicates the KES 1,000 start and KES 7,000 total. It explains the four stages and keeps the optional AHA eCard in a separate expandable section.

The `/for-providers` page is strategically useful. It distinguishes AHA BLS, AHA ACLS, Code Ready, and Fellowship. It says the products have distinct jobs and directs a learner to choose an individual course or ward-team pathway.

The free Community page has a clear session list, session briefs, colour variation, share controls, and explicit separation from paid Code Ready. That is a meaningful improvement over the older shopping-list presentation.

The older product decisions that should remain are also sound: the minimal next action concept, the one-account model, first-payment-before-paid-content, distinct attendance and certification states, optional AHA card add-ons, and the ACLS bridge as complementary rather than equivalent to certification.

### What fails psychologically

**The homepage asks the provider to choose between too many categories before showing the simplest decision rule.** The most important rule is: “If you want to become ready with your ward team, choose Code Ready. If you need a standalone AHA card, choose AHA Direct. If you want to practise for free, choose Community Sessions.” That sentence should be the first decision aid.

**“Free BLS & ACLS readiness sessions” can be misread as free BLS and ACLS training.** The Community page later says the sessions are not formal certification, but the homepage CTA uses the word “BLS” and “ACLS” without the word “practice” in the button itself. A user scanning quickly may think free training is being offered.

**Code Ready is clear to an operator who already knows the product, but not to a new provider.** “Build the readiness to respond when your ward calls a code” is emotionally strong. It does not immediately say whether Code Ready provides an AHA card, a Paeds Resus certificate, a practical assessment, or all three. The page explains these later, but the first screen should answer them.

**The public Code Ready page makes BLS-only look like a fully finished alternative.** The wording says BLS-only has three KES 2,500 stages and can upgrade without losing progress. Earlier audit work identified a server-side BLS-only hands-on dependency on ACLS data. Until that path is independently verified end to end, the public prominence of BLS-only is commercially risky.

**The “team” idea is still overloaded.** Code Ready includes individual self-paced coursework, individual online simulations, optional team activity, referral rewards, and a hands-on day. “Team” can mean a ward team, a referral team, a practice team, or a commercial reward group. Each step needs a plain label such as “Your individual coursework,” “Your individual practice,” “Optional team practice,” and “Hands-on assessment.”

**The visual hierarchy is not yet optimized for a mobile provider under time pressure.** The public and authenticated pages show persistent Install App UI and an AI guide control. On the QA screenshots, the install bar occupies the bottom edge and can compete with the main content. The authenticated home also contains many workspaces and action cards below the Code Ready area. This is manageable for an existing user, but a new user needs one dominant next action rather than a catalogue of tools.

## 6. Priority findings

| Priority | Finding | Impact | Required decision |
|---|---|---|---|
| P0 | Live ACLS duration says 4 hours while AHA full-course options are about 13.25–16.50 hours and the hands-on component alone is about 6.75–7.75 hours. | High trust, commercial, SEO, and credential risk. | Correct the duration contract before public promotion. |
| P0 | BLS-only is marketed as complete while prior backend evidence identified an ACLS dependency in hands-on completion. | Paying learners may be stranded. | Keep public promotion limited until a clean BLS-only fixture completes end to end. |
| P1 | Free Community CTA can be read as free BLS/ACLS training. | Confusion and weak conversion quality. | Rename the CTA to “Free BLS/ACLS practice sessions — no certification.” |
| P1 | Footer Care Signal appeals link returns 404. | Direct support and trust failure. | Repair the route or remove the link. |
| P1 | Anonymous `/resus` and `/institution` requests return 404. | Public navigation dead end. | Send anonymous users to a public explanation or sign-in page. |
| P1 | `/code-ready-community`, `/help`, `/terms`, and `/privacy` do not provide meaningful server-rendered public text in the probe. | Slow-device, SEO, preview, and resilience risk. | Add stable public rendering or ensure the app shell has a reliable fallback and metadata. |
| P1 | PALS/NRP progress cards did not appear in the zero-referral live home. | Reward loop is harder to understand and share. | Make the zero state visibly show `0 of 2`, `2 more qualifying colleagues`, and the separate NRP threshold. |
| P1 | Code Ready, AHA Direct, Community, ResusPass, and Paeds Resus certificates are not distinguished at every first decision point. | Users can buy the wrong thing or expect the wrong credential. | Put a one-line “what you receive” and “what you do not receive” under each CTA. |
| P1 | AHA eCard prices use a static KES 130/USD display. | Payment surprise and outdated-price risk. | Show a live payable amount or label the amount as an estimate and confirm it again at checkout. |
| P2 | Public pages contain multiple route families: `/for-institutions`, `/institutional`, `/institution`, and `/institutional-onboarding`. | Hospital leaders can enter the wrong route. | Choose one public institutional entry route and redirect the rest intentionally. |
| P2 | Install app bar and AI guide remain visually persistent during core mobile flows. | CTA obstruction and attention competition. | Keep them dismissible and suppress them around registration, payment, and session joining. |
| P2 | Older minimal Today and course-prerequisite patterns are not consistently reflected in public and authenticated navigation. | Users see more catalogue than action. | Restore one next-action arbiter and use it across entry and learner pages. |

## 7. Recommended corrective sequence

### Before any further marketing

1. Replace the ACLS “4 hours” value with the correct AHA course-option wording. Do not substitute 4 hours with another unsupported single number.
2. Audit BLS, PALS, NRP, and Instructor duration values against their authoritative current course specifications.
3. Freeze any copy that implies a Paeds Resus certificate is an AHA card.
4. Remove or repair the broken Care Signal appeals link.
5. Replace anonymous 404s for ResusGPS and Institution with useful sign-in or public explanation pages.
6. Confirm that BLS-only cannot strand a paying learner at hands-on completion.

### Before scaling referral promotion

1. Make PALS and NRP bonus cards visible in the live zero state.
2. Use full wording in every reward surface: “Paeds Resus PALS learning and simulations, not an AHA provider course or AHA eCard.”
3. Add a progress summary showing qualifying referrals, remaining referrals, and the exact payment condition.
4. Create a safe staging fixture for two paid referrals and five paid referrals.
5. Test the positive Instructor state with a controlled approved-Instructor fixture. Keep Instructor hidden from ordinary providers.

### Before optimizing conversion

1. Rebuild the public decision model around three provider choices: standalone AHA credential, Code Ready ward readiness, or free practice.
2. Put time, price, payment stages, hands-on requirement, issuer, and exclusions beside the first CTA.
3. Rename Community sessions so “free” cannot be read as free certification.
4. Separate individual self-paced work from optional team practice in every Code Ready step label.
5. Reduce the number of competing public routes and consolidate institutional entry.
6. Measure the funnel as separate states: page visit, route selected, account created, registration, verification, attendance, payment, course progress, practical booking, certificate, and AHA card.

## 8. Final release position

**Code Ready hardening:** pass for the tested separation and zero-payment baseline. The free Community path and paid referral path are now conceptually separated. PALS/NRP wording is materially safer. Two-referral, five-referral, and positive Instructor states remain unverified.

**Public navigation:** fail for broad growth promotion until the ACLS duration claim is corrected and the broken/dead-end routes are repaired. The product has a good underlying structure, but the public surface still asks users to trust claims that are not governed by one consistent source of truth.

**Highest-impact next action:** correct the public duration and credential claim contract before adding more marketing traffic. A larger funnel will amplify the current confusion and make the eventual correction more expensive.

## References

[1]: https://cpr.heart.org/en/courses/advanced-cardiovascular-life-support-course-options "American Heart Association ACLS Course Options"
[2]: https://www.paedsresus.com/ "Paeds Resus public homepage"
[3]: https://www.paedsresus.com/code-ready "Paeds Resus Code Ready public landing page"
[4]: https://www.paedsresus.com/training "Paeds Resus public training hub"
[5]: https://www.paedsresus.com/training/acls "Paeds Resus public ACLS landing page"
[6]: https://www.paedsresus.com/code-ready-community "Paeds Resus Community Simulations page"
[7]: https://www.paedsresus.com/for-providers "Paeds Resus provider pathways page"
