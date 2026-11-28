/**
 * The Paeds Resus Emergency Preparedness Chain. Individual pathways (NERP, IERP,
 * independent self-pay) end at Education/Competence. ILSP continues through the
 * whole chain for the institution, using IERS and ICPD (6-month trial included).
 */
export const EMERGENCY_PREPAREDNESS_CHAIN = [
  { key: "education", label: "Education", detail: "BLS, then ACLS: shared knowledge standard for every provider.", ilspStage: "learning" },
  { key: "competence", label: "Competence", detail: "Hands-on simulations and final assessments; each phase opens only after the previous one is passed.", ilspStage: "learning" },
  { key: "confidence", label: "Confidence", detail: "Drills and simulations in your own facility with your own team.", ilspStage: "iers" },
  { key: "systems", label: "Institutional systems", detail: "Equipment and crash-cart readiness, activation, protocols, response roles (ERT and UTL staffing).", ilspStage: "iers" },
  { key: "response", label: "Response", detail: "Code Signal and Care Signal reporting with ResusGPS at the bedside.", ilspStage: "iers" },
  { key: "debrief", label: "Education (debrief and QI)", detail: "Debriefing, quality improvement, and continuous learning for all staff through ICPD.", ilspStage: "icpd" },
] as const;

export type EmergencyChainStage = (typeof EMERGENCY_PREPAREDNESS_CHAIN)[number]["ilspStage"];

/** The four competency-based phases every provider completes, in order. */
export const ILSP_LEARNING_PHASES = [
  { key: "bls_cognitive", label: "BLS cognitive", detail: "Complete the BLS modules and knowledge checks." },
  { key: "acls_prework", label: "ACLS eLearning prework", detail: "elearning.heart.org video prework and precourse self-assessment." },
  { key: "acls_phase2", label: "ACLS online simulations", detail: "ACLS Phase 2." },
  { key: "phase3", label: "BLS and ACLS together", detail: "Phase 3: hands-on simulations and final assessments." },
] as const;
