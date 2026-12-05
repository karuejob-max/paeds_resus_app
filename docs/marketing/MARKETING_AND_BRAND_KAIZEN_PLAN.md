# Paeds Resus: marketing and brand plan (Kaizen)

> Positioning update 5 Dec 2026: the category is **Hospital Preparedness**; see `HOSPITAL_PREPAREDNESS_BRAND_SYSTEM.md`, which supersedes the master line and short line below.

Owner: Claude (marketing and branding), approved by Job Karue. Written 5 Dec 2026.
Rule for everything below: no number, testimonial or claim goes public unless it is verified. Blanks marked ▢ are filled from real data first.

## 1. The problem in one line
We built a complete platform (training, simulation, NERP, IERP, ILSP, IERS, ICPD, ResusGPS, Care Signal) and almost nobody outside our own circle knows it exists. This is an awareness and clarity problem, not a product problem. So the job is: say one clear thing to each audience, in the places they already are, and measure what works.

## 2. Brand core
- **Name:** Paeds Resus. Institutional wording uses "Life Support"; "AHA" only for AHA-specific courses and marketing. "Nursing Division" for nursing leadership.
- **Promise (master line):** Build the people, systems and habits that make paediatric emergency care more reliable.
- **Short line for profiles:** Practical life-support training and hospital readiness systems for Kenya's paediatric emergency teams.
- **Voice:** a trusted senior colleague. Plain, warm, practical, never preachy; clinical claims always modest ("supports", never "guarantees"). Psychological safety first: we never shame, we help teams learn.
- **Proof we can use now (verified in the product):** AHA-aligned Training Site; certificates; ResusGPS does not replace local protocols or senior judgement; Care Signal is not punitive.
- **Proof we must collect:** number of providers trained ▢, institutions served ▢, two named testimonials with written permission ▢, photos and short video from real sessions with consent ▢.
- **Visual rules:** one logo (`paeds-resus-logo.png`), consistent colours from the site, real photos over stock, no patient images.

## 3. Audience ladder (who, what they get, first message)
| Audience | Offer (current) | First message |
|---|---|---|
| Kenyan nurses | NERP: KES 15,000, instalments from KES 2,500; AHA ACLS + Paeds Resus BLS certification | "A readiness pathway made for nurses. Upload your licence (even an expired one) and start." |
| Medical interns | IERP: KES 15,000, instalments from KES 2,500 | "Your internship, with emergency confidence built in." |
| Individual providers | Self-pay BLS and ACLS; Fellowship micro-courses are free | "Start free with a Fellowship micro-course." |
| Hospitals | ILSP KES 7,000 per provider (optional AHA add-on); IERS; ICPD | "Book a 20-minute readiness conversation." |
| CPD coordinators | ICPD tracking, presenters, certificates | "Run your department CPD without paper registers." |

Cheapest door first: the free Fellowship micro-course is our top-of-funnel. Everything else is a step up from it.

## 4. First 30 days (highest impact first)
**Week 1: be findable and consistent**
1. Tag every link we share with `?utm_source=...&utm_medium=...&utm_campaign=...` (attribution is now recorded).
2. Fix trust gaps: expired offers removed from public text (done: Black November removed from the AI product guide); a monthly sweep for stale dates.
3. Google Business Profile live with the copy in `docs/GBP_PROFILE_COPY.md`.
4. Collect proof: 2 testimonials, 5 photos, one 60-second video (owner or trainers).

**Week 2: nurses and interns (warmest audience)**
5. WhatsApp: a short message plus a poster for nurse groups and ward in-charges; one link per group so we see which group converts.
6. Ask each learner who completes Phase 1 to invite two colleagues (referral link exists; reward policy is an open owner decision).

**Week 3: institutions**
7. Direct outreach to 20 hospital CPD coordinators and nursing leaders in Central Kenya with the readiness conversation offer; follow up once after 4 days.
8. LinkedIn: three posts (what IERS is, what ResusGPS is, one Care Signal safe-reporting story with consent).

**Week 4: authority**
9. Short guides ("First 5 minutes of paediatric cardiac arrest", "Why BLS before ACLS") as public pages for search and for sharing; each ends with the free micro-course.
10. Partner asks: nursing associations, county health teams, medical training schools.

## 5. Ready-to-send copy (edit names, keep the link tags)
**Nurses (WhatsApp)**
> Hello Nurse [Name]. Paeds Resus has an emergency readiness pathway made specially for nurses (NERP): learning, team simulations and AHA ACLS certification. You can pay in instalments from KES 2,500. Upload your nursing licence (an expired one is fine) to begin: https://www.paedsresus.com/programs/nerp-acls?utm_source=whatsapp&utm_medium=group&utm_campaign=nerp-dec

**Interns (WhatsApp)**
> Hello Dr [Name]. The Interns Emergency Readiness Program (IERP) builds your emergency confidence during internship: coursework, simulations and AHA ACLS. KES 15,000, instalments from KES 2,500. Start here: [IERP link with utm_campaign=ierp-dec]

**Hospitals (email)**
> Subject: A 20-minute emergency readiness conversation for [Hospital]
> Dear [Name], we help hospitals make paediatric emergency care more reliable through practical life-support training (ILSP), a readiness system with ResusGPS bedside guidance (IERS), and CPD tracking (ICPD). Could we book 20 minutes this week to see where your team is strongest and where one improvement would help most? Phones 0706781260 | 0710606854.

**LinkedIn (post)**
> In an emergency, the team's habits matter as much as the drugs. At Paeds Resus we build both: practical training and the systems that make it stick. Start free with a Fellowship micro-course: [link with utm].

## 6. Kaizen scoreboard (reviewed every Monday)
Read with `pnpm run db:report-acquisition`; the weekly review asks the same four questions:
1. Which source and campaign brought signups? Which brought paying users?
2. Where do people stop (licence upload, payment, first lesson)?
3. What do we stop, what do we double, what one thing do we try next week?
4. Is anything we say publicly now out of date or unverified?
Decision rule: a channel with no signups after 2 weeks of real effort is changed or stopped; the best one gets the next week's time.

## 7. What I need from Job
1. Approve the master line and the "specially for nurses" positioning.
2. Two testimonials with written permission; photos and one short video from a real session.
3. A decision on referral rewards (none, a discount, or a free micro-course certificate).
4. Which channels you personally will post on, so I draft for those first.
