export type PublicResource = {
  slug: string;
  title: string;
  summary: string;
  audience: "Providers" | "Institutions";
  question: string;
  publishedAt: string;
  body: string[];
};

export const PUBLIC_RESOURCES: PublicResource[] = [
  {
    slug: "bls-certification-cost-kenya",
    title: "What to check before choosing BLS certification in Kenya",
    summary:
      "A practical guide to comparing BLS course delivery, assessment, evidence, and renewal expectations before you book.",
    audience: "Providers",
    question: "What should I compare when choosing BLS certification in Kenya?",
    publishedAt: "2026-09-04",
    body: [
      "Start by checking what the fee includes. A credible BLS pathway should make the learning format, practical assessment, completion evidence, and certificate pathway clear before payment.",
      "Next, check whether the course fits your role and current requirement. AHA BLS is an individual foundation pathway; institutional cohort delivery belongs in ILSP when an organisation needs managed scheduling and completion evidence.",
      "Finally, confirm how renewal and records are handled. Keep your certificate and completion evidence accessible, and use the provider pathway that matches the next shift, posting, or credential requirement.",
    ],
  },
  {
    slug: "acls-course-cost-kenya",
    title: "What to check before choosing ACLS training in Kenya",
    summary:
      "A practical guide to comparing ACLS course scope, blended delivery, practical megacode assessment, pricing, and renewal expectations before you book.",
    audience: "Providers",
    question: "What should I compare when choosing ACLS training in Kenya?",
    publishedAt: "2026-09-14",
    body: [
      "Start by confirming who the ACLS pathway is designed for. ACLS supports healthcare providers who respond to adult cardiac arrest, peri-arrest arrhythmias, acute coronary syndromes, stroke, and organised resuscitation-team events. Paediatric teams should also check whether they need PALS for child-specific emergencies and whether their employer requires both tracks.",
      "Then check the delivery sequence. A credible blended pathway should distinguish online cognitive learning from the instructor-led practical megacode session. Ask what must be completed before the practical assessment, what evidence is issued at each stage, how the final certificate is described, and how you can verify the record later.",
      "Paeds Resus lists ACLS at KES 17,500 per person (KES 15,000 during the Black November offer, which runs to 31 December 2026). Confirm the practical-session date and location during booking, because the online modules are not a substitute for hands-on sign-off.",
      "Finally, check the pathway against your employer, licensing body, facility protocol, and renewal requirements. Course content supports readiness; it does not replace local clinical governance, senior supervision, or emergency-care protocols.",
    ],
  },
  {
    slug: "hospital-emergency-readiness-checklist",
    title: "A hospital emergency-readiness checklist for leadership teams",
    summary:
      "A starting checklist for making response roles, activation, evidence, drills, and corrective actions visible across a facility.",
    audience: "Institutions",
    question:
      "What should a hospital include in an emergency-readiness checklist?",
    publishedAt: "2026-09-04",
    body: [
      "Begin with the response system rather than a single course: who activates the response, who leads, where the team assembles, and how the event is documented.",
      "Then test readiness in practice. Review role clarity, equipment and medication gaps, escalation routes, drills, and open corrective actions. Evidence should describe what was checked and what changed, without inventing outcome claims.",
      "Use ILSP when the immediate need is managed life-support training for staff cohorts. Use IERS when the need is hospital-wide emergency readiness with ResusGPS bedside guidance and Care Signal improvement workflows.",
    ],
  },
  {
    slug: "paediatric-shock-recognition-first-actions",
    title: "Paediatric shock recognition: why the first actions need a system",
    summary:
      "A safety-oriented overview of recognition, escalation, role clarity, and reassessment in paediatric emergency response.",
    audience: "Providers",
    question:
      "Why do paediatric shock responses need structured reassessment and role clarity?",
    publishedAt: "2026-09-04",
    body: [
      "Early recognition is only one part of a safe response. Teams also need a shared first-action sequence, explicit role allocation, and a prompt to reassess after each intervention.",
      "In low-resource settings, the system must also capture what was unavailable or delayed. That turns a difficult event into a learning signal for the next response rather than leaving the team with memory alone.",
      "This article is educational and does not replace local protocols, senior clinical judgement, emergency referral pathways, or formal training.",
    ],
  },
  {
    slug: "hospital-preparedness-kenya",
    title: "Hospital preparedness in Kenya: a practical guide for hospital leaders",
    summary:
      "What hospital preparedness really means, and how to find your weakest link across people, teams, systems and habits.",
    audience: "Institutions",
    question: "What does hospital preparedness mean and how do we improve it?",
    publishedAt: "2026-12-05",
    body: [
      "Hospital preparedness is how reliably a hospital responds when an emergency happens. It is more than a certificate on the wall or a crash trolley in the corridor. It depends on whether staff are trained, whether teams know their roles, whether systems work on the worst night, and whether the hospital learns from every event.",
      "We describe four links in a Preparedness Chain: prepared people, prepared teams, prepared systems and prepared habits. A chain is only as strong as its weakest link, so the most useful first step is an honest look at which link is weakest in your hospital.",
      "For people, check who holds current life-support training and when it expires. For teams, check whether units practise together and whether a team leader is named for every shift. For systems, check who activates the response, where the team assembles, and whether equipment gaps and corrective actions are visible to leadership. For habits, check whether staff can report a near miss without fear of blame and whether professional development is recorded and verified.",
      "Paeds Resus supports each link: NERP and IERP for nurses and interns, ILSP for cohort life-support training, IERS with ResusGPS bedside guidance and Care Signal for readiness systems, and the ICPD Portal for professional development. Course content and tools support readiness; they do not replace local protocols, senior clinical judgement or emergency services.",
    ],
  },
  {
    slug: "nurses-emergency-readiness-kenya",
    title: "Emergency readiness for nurses in Kenya: what a good pathway includes",
    summary:
      "What nurses should look for in an emergency-readiness pathway, and how NERP is structured.",
    audience: "Providers",
    question: "What should a Kenyan nurse look for in an emergency-readiness pathway?",
    publishedAt: "2026-12-05",
    body: [
      "Nurses are the backbone of health care in Kenya, and in many emergencies a nurse is the first responder. A good emergency-readiness pathway for nurses should combine structured learning, practice with a team, practical assessment and clear evidence of progress, not a single online quiz.",
      "NERP, the Nurses Emergency Readiness Program, is designed this way. It costs KES 15,000 in total, with instalments from KES 2,500, and includes the Complete Four: BLS, ACLS, PALS and NRP. ACLS carries the AHA eCard; BLS, PALS and NRP carry Paeds Resus certificates. Learners progress from BLS to ACLS, then PALS and NRP, with team simulations and practical sessions along the way.",
      "To begin, you upload your nursing licence. An expired licence is accepted to show that you are a nurse, and we send the usual reminders to renew it. Then you pay in instalments and start the coursework.",
      "Check your employer and licensing body requirements before you enrol. Certificates support your readiness and record; they do not replace local clinical governance or supervision.",
    ],
  },
  {
    slug: "intern-emergency-readiness-kenya",
    title: "How medical interns can prepare for emergencies during internship",
    summary:
      "Why interns benefit from structured emergency readiness early, and how IERP builds it.",
    audience: "Providers",
    question: "How can a medical intern in Kenya prepare for emergencies?",
    publishedAt: "2026-12-05",
    body: [
      "Internship is often when a doctor first carries real responsibility in an emergency. Preparing early, with named roles and repeated team practice, makes that first code less frightening and care more reliable.",
      "IERP, the Interns Emergency Readiness Program, builds a practical pathway: online coursework, role-based team simulations and practical progression with evidence gates. The standard fee is KES 15,000, payable in instalments from KES 2,500, and the pathway includes the Complete Four: BLS, ACLS, PALS and NRP. ACLS carries the AHA eCard; BLS, PALS and NRP carry Paeds Resus certificates.",
      "Start with your profile and upload the letters and documents asked for. Then work through the coursework and book team simulations with colleagues, because practising your role beside others is where confidence grows.",
      "Always follow your hospital protocols and supervision. Readiness training supports you; it does not replace senior judgement.",
    ],
  },
  {
    slug: "icpd-cpd-tracking-hospitals-kenya",
    title: "How hospitals can run CPD without paper registers",
    summary:
      "A simple approach to recording, verifying and reporting staff professional development across departments.",
    audience: "Institutions",
    question: "How can a hospital track staff CPD reliably?",
    publishedAt: "2026-12-05",
    body: [
      "Many hospital departments still run continuing professional development on paper registers. Attendance is hard to verify, presenters are not recorded, and leadership cannot see who has met their targets.",
      "A better approach gives each department a CPD coordinator who can schedule sessions, choose presenters from their own department, record attendance and issue certificates, while leadership sees aggregate progress. This is what the ICPD Portal, Institutional Continuous Professional Development, is built for.",
      "Start small: one department, one month. Agree the session types, who presents, and how attendance is verified. Review what worked, then extend to other departments.",
      "CPD records show professional-development activity. They do not by themselves prove emergency readiness or bedside competence, which is why hospitals pair ICPD with practical life-support training and readiness systems.",
    ],
  },
  {
    slug: "near-miss-reporting-without-blame",
    title: "Why safe, non-punitive reporting makes hospitals safer",
    summary:
      "How a blame-free approach to near misses helps a hospital learn, and how Care Signal supports it.",
    audience: "Institutions",
    question: "Why should a hospital encourage near-miss reporting without blame?",
    publishedAt: "2026-12-05",
    body: [
      "Near misses are free lessons: something went wrong, or nearly did, and nobody was harmed. Hospitals only learn from them when staff feel safe to report. If reporting leads to blame, people stay silent and the same risk returns.",
      "Psychological safety is a team's first rule. Leaders show it by thanking people who speak up, asking what the system allowed rather than who failed, and acting visibly on what is reported.",
      "Care Signal supports this inside IERS: staff report incidents and near misses honestly, the hospital reviews them, and corrective actions are tracked. It is an improvement tool, not a punitive tool, and not a substitute for the formal clinical record.",
      "Start by agreeing a simple rule with your teams: reports are used to improve systems, not to punish individuals, and every report receives a visible response.",
    ],
  },
  {
    slug: "emergency-roles-unit-team-leader",
    title: "Who leads when an emergency is called? Clear roles and the unit team leader",
    summary:
      "Why every shift needs a named team leader and how hospitals make emergency roles clear.",
    audience: "Institutions",
    question: "Who should lead an emergency response on a hospital unit?",
    publishedAt: "2026-12-05",
    body: [
      "When an emergency is called, confusion about who leads costs time. A prepared unit has a named team leader for every shift, and everyone knows who it is before anything happens.",
      "In Paeds Resus we call this person the unit team leader (UTL). The role is assigned from the duty rota, and the person accepts the duty or declines it with a reason so the department can find cover. Clear acceptance matters: a leader who does not know they are the leader cannot lead.",
      "Beyond the leader, roles such as airway, compressions, medications and recording should be clear and practised in team simulations, so the team works as one rather than as individuals.",
      "Role clarity is one part of a prepared system. It works best alongside trained people, regular team practice and a habit of reviewing every event.",
    ],
  },
];

export function getPublicResource(slug: string) {
  return PUBLIC_RESOURCES.find(resource => resource.slug === slug);
}
