export type ProductGlossaryEntry = {
  acronym: string;
  name: string;
  forWhom: string;
  job: string;
};

export const PRODUCT_GLOSSARY: ProductGlossaryEntry[] = [
  {
    acronym: "Code Ready",
    name: "Code Ready",
    forWhom: "Nurses, interns, clinical officers and doctors in ward teams",
    job: "Takes learners and their teams through BLS and ACLS, self-paced simulation practice, optional team sessions, a hands-on day and the ResusPass.",
  },
  {
    acronym: "ILSP",
    name: "Institutional Life Support Program",
    forWhom: "Hospitals and health facilities",
    job: "The entry point: a shared BLS and ACLS standard for your providers, competency-based and certified by Paeds Resus, with a 6-month IERS and ICPD trial included.",
  },
  {
    acronym: "IERS",
    name: "Institutional Emergency Readiness System",
    forWhom: "CEOs, medical directors, and nursing leadership",
    job: "Makes emergency-response roles, readiness evidence, drills, gaps, and corrective actions visible.",
  },
  {
    acronym: "ICPD",
    name: "Institutional Continuous Professional Development",
    forWhom: "HR, nursing/medical education, and quality teams",
    job: "Records professional-development activity, attendance, targets, certificates, and leadership reports.",
  },
];
