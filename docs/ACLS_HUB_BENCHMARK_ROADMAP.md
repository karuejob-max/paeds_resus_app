# ACLS Simulation Hub: what an international benchmark needs

Status on 2 Dec 2026 (evening). Built: hub home, live monitor, simulated team, scored debrief, 17 scenarios (including 4 special circumstances), six role runs, drills, competency-based Phase 2, owner progress view, clinical review pack with learner flags, Angoff rating tool, item analysis, fair-play signals, anonymous team challenge board, real-team rooms, varied patients, formative team-skill feedback.
Guideline basis: 2025 AHA Guidelines (Part 9), 2025 ILCOR. Content status: clinical_review (no named reviewer yet).

## Tier 1: credibility (without these it cannot be called a benchmark)
1. Named clinical review and sign-off per scenario and per drill question, with version history and a public "reviewed by, on" line. (Owner decision: who.)
2. Resolve the engine simplifications listed in `shared/acls-guideline-basis.ts` (post-ROSC SpO2 94-98 and MAP at least 65, epinephrine timing in shockable rhythms, 2025 vector change / DSD teaching).
3. Pass standard set by method (modified Angoff with 5+ clinicians), not by a round 70. STATUS: rating tool and suggested-mark panel built; needs reviewer ratings. Scenario pass mark (70) still needs borderline-group or bookmark data.
4. Assessment integrity for anything credential-bearing: identity check, one attempt per sitting, question and case randomisation, attempt logs, retake rules. STATUS: randomisation, no-reroll, attempt logs and fair-play signals built; identity check and retake rules are policy decisions.
5. Validity evidence: item analysis (difficulty, discrimination), reliability, and a published validation note. STATUS: difficulty and scenario outcome analysis built; discrimination and reliability need more learner data.

## Tier 2: depth (what learners and institutions compare us on)
6. More cases: special circumstances. DONE: tamponade, hyperkalaemia, hypothermia, PE. TO DO: pregnancy, drowning, anaphylaxis, poisoning/opioid (need new commands), 12-lead and rhythm-strip interpretation, capnography waveform reading, post-ROSC care bundle, prognostication.
7. Case variation: randomised age, comorbidity, and distractors so learners cannot memorise a script. STATUS: name, age, sex and weight vary per run (presentation only); comorbidity and clinical variation still to do.
8. Non-technical skills: closed-loop communication, role clarity, and structured debrief scored as their own domain. STATUS: formative indicators from actions built (not scored); validated measurement still to do.
9. Real-team simulation (owner vision): live multiplayer where each learner is a real role. STATUS: first version built (shared room, role per person, simulated leader). Human team leader role still to do.
10. CPR quality from a phone or manikin sensor (rate, depth, recoil).

## Tier 3: reach and proof
11. Offline-first and low-data mode, Swahili, screen-reader support.
12. Outcome evidence: pre/post scores, 3 and 6 month retention, link to facility cardiac-arrest outcomes (Care Signal).
13. Institution view: team challenges and anonymous progress built (hidden under 5 people by design; no named leaderboards). Refresh compliance view still to do.
14. Interoperability: xAPI export, verifiable completion records.
