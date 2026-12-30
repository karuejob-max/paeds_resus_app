import type { PublicFaqItem } from "@/const/publicFaq";

export const PREPAREDNESS_TAGLINE = "Prepared people. Prepared teams. Prepared hospitals.";

export type PreparednessLayer = {
  key: "people" | "teams" | "systems" | "habits";
  title: string;
  line: string;
  products: string;
  href: string;
};

/** The Preparedness Chain: the one story every product fits into. */
export const PREPAREDNESS_LAYERS: PreparednessLayer[] = [
  { key: "people", title: "Prepared people", line: "Teams trained together: nurses, interns, clinical officers and doctors.", products: "Code Ready", href: "/code-ready" },
  { key: "teams", title: "Prepared teams", line: "Cohort-based life-support training with practical assessment and evidence you can show.", products: "ILSP", href: "/institutional" },
  { key: "systems", title: "Prepared systems", line: "Clear emergency roles, activation, drills and bedside guidance, plus professional development tracked in one place.", products: "IERS with ResusGPS · ICPD Portal", href: "/for-institutions" },
  { key: "habits", title: "Prepared habits", line: "Safe, non-punitive reporting for every patient, children and adults, so every near miss makes the hospital safer, and free micro-courses to start.", products: "Care Signal · Code Signal · Fellowship", href: "/fellowship" },
];

export const HOSPITAL_PREPAREDNESS_FAQ: PublicFaqItem[] = [
  { question: "What is hospital preparedness?", answer: "Hospital preparedness is how reliably a hospital responds when an emergency happens: whether staff are trained, teams know their roles, systems and equipment are ready, and the hospital learns from every event. Paeds Resus calls these four links the Preparedness Chain: people, teams, systems and habits." },
  { question: "Is Paeds Resus only for paediatrics?", answer: "No. Paeds Resus began in paediatric emergency care and is built for the whole hospital, serving providers and institutions across all patient populations." },
  { question: "Is it only for nurses?", answer: "No. Code Ready is for nurses, interns, clinical officers and doctors working together. Hospitals use ILSP for cohort training, IERS with ResusGPS and Care Signal for readiness, and the ICPD Portal for professional development." },
  { question: "How much does Code Ready cost?", answer: "You start with KES 1,000 and pay as you go, KES 7,000 in total, for Paeds Resus BLS and ACLS, self-paced simulation practice, optional team sessions, a hands-on day and your ResusPass. An AHA eCard is an optional extra, priced in US dollars." },
  { question: "What does a hospital start with?", answer: "Most hospitals begin with a short readiness conversation to find the weakest link in the chain, then choose ILSP for cohort training, IERS for readiness systems, or the ICPD Portal for professional development." },
  { question: "Does ResusGPS replace clinical judgement or local protocols?", answer: "No. ResusGPS supports structured bedside guidance. It does not replace local protocols, senior clinical judgement, supervision or emergency services." },
  { question: "Are Care Signal and Code Signal used to punish staff?", answer: "No. Care Signal (patients under 18) and Code Signal (patients 18 and over) support honest reporting and review of incidents and near-misses so the hospital can learn and improve. Reporting starts with the patient's age so you reach the right form. They are not punitive tools and are not a substitute for the formal clinical record." },
];
