export type PublicFaqItem = {
  question: string;
  answer: string;
};

export const PROVIDER_FAQ: PublicFaqItem[] = [
  {
    question: "What individual emergency-care products does Paeds Resus offer?",
    answer:
      "Paeds Resus offers AHA BLS, AHA ACLS, NERP for nurses, IERP for medical interns, and the Paeds Resus Fellowship for deeper paediatric emergency learning.",
  },
  {
    question: "Who is NERP for?",
    answer:
      "NERP is the Nurses Emergency Readiness Program for nurses and nurse leaders who want structured learning, practice, simulations, and evidence of emergency-readiness progression.",
  },
  {
    question: "Who is IERP for?",
    answer:
      "IERP is the Interns Emergency Readiness Program for medical interns. It uses named roles, simulations, and evidence gates to build a practical emergency-readiness pathway.",
  },
  {
    question: "Where does Paeds Resus currently operate?",
    answer:
      "Paeds Resus is currently based in Kenya, with a present focus on Central Kenya. Wider Kenya growth and planned East African Community expansion are future directions, not current service claims.",
  },
];

export const INSTITUTION_FAQ: PublicFaqItem[] = [
  {
    question: "What institutional products does Paeds Resus offer?",
    answer:
      "Paeds Resus offers ILSP for institution-paid life-support cohorts, IERS for hospital-wide emergency readiness, and ICPD for institutional continuous professional development.",
  },
  {
    question: "How do ILSP, IERS, and ICPD fit together?",
    answer:
      "ILSP is the entry point. It gives your providers (nurses, clinical officers and doctors) one shared BLS and ACLS standard, and your institution gets a 6-month free trial of IERS and ICPD from the day the ILSP payment is confirmed. You can keep using IERS and ICPD afterwards by subscribing: IERS is billed per year by facility level and ICPD per year by your total staff count. Each can also be bought on its own.",
  },
  {
    question: "Our staff already hold BLS or ACLS. Is ILSP still useful?",
    answer:
      "Yes. ILSP builds a common life-support language across your whole clinical team, so everyone is trained and assessed to the same standard and the same way of working. Training is competency-based, not time-based: a provider moves to the next phase only after showing competence in the one before. Providers receive a Paeds Resus certificate, not an AHA provider card.",
  },
  {
    question: "Who can use the Institutional CPD Portal?",
    answer:
      "All your staff, clinical and non-clinical. ICPD is priced on your total staff count, and it also shows the licence status of your clinical officers and doctors.",
  },
  {
    question: "What is included within IERS?",
    answer:
      "IERS includes the institutional emergency-readiness layer, including response roles, activation, readiness evidence, drills, corrective actions, ResusGPS bedside guidance, and Care Signal improvement workflows.",
  },
  {
    question: "What does ICPD help an institution manage?",
    answer:
      "ICPD records professional-development activity, verified attendance, targets, certificates, and leadership reporting. It supports learning accountability and does not replace local clinical governance.",
  },
];
