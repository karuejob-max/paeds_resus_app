/**
 * Data-driven ACLS case definitions.
 *
 * Every case declares, as DATA, what an instructor would look for: required
 * actions, poor choices (cap the score, never a critical failure), the 2025 AHA
 * guideline basis, and at least one reference "honest path". A test harness
 * generated from these definitions proves each case can be won honestly and
 * cannot be passed by doing nothing, spamming one button, reversing the order,
 * or dropping any required step. Adding a case = adding a definition here.
 *
 * Type-only imports from the engine keep this file free of runtime cycles.
 */
import type { AdultAclsCause, AdultAclsCommand, AdultAclsScenarioId } from "./adult-acls-simulation-world";

export type AdultAclsCaseFamily =
  | "shockable_arrest"
  | "non_shockable_arrest"
  | "bradycardia"
  | "tachycardia"
  | "acs"
  | "post_arrest"
  | "respiratory";

/** An event the learner's session must contain. Requirements match authoritative event codes and types. */
export type AdultAclsEventRequirement = {
  type: string;
  /** Stable event code; preferred over learner-facing description matching. */
  code?: string;
  /** Requirement is waived if this event type occurred (e.g. instability replaces an ECG and infusion with immediate cardioversion). */
  unlessEventType?: string;
};

/** An action that is not dangerous but is not the guideline-preferred choice: caps the score below pass. */
export type AdultAclsPoorChoice = {
  type: string;
  /** Stable event code; preferred over learner-facing description matching. */
  code?: string;
  /** Poor only if it happens before the first event of this type (or if that event never happens). */
  beforeEventType?: string;
  reason: string;
};

export type AdultAclsCaseDefinition = {
  id: AdultAclsScenarioId;
  family: AdultAclsCaseFamily;
  /** 2025 AHA Guidelines for CPR and ECC basis for the required/poor actions (for clinical review). */
  guidelines: readonly string[];
  requiredEvents: readonly AdultAclsEventRequirement[];
  /** The learner must assess the rhythm (not just any parameter) BEFORE the first treatment. */
  requiresRhythmAssessment?: boolean;
  requiresPostRoscCare?: boolean;
  /** Event types that count as treatment for the assess-before / reassess-after ordering rule. Defaults to requiredEvents minus assessment types. */
  treatmentEventTypes?: readonly string[];
  /** Extra requirements that apply only if a given engine event occurred (e.g. an escalation). */
  conditionalRequirements?: readonly { whenEventType: string; require: readonly AdultAclsEventRequirement[] }[];
  poorChoices?: readonly AdultAclsPoorChoice[];
  /** Minimal command sequence that must pass. Consecutive identical commands are one "run" in drop-one tests. */
  honestPath: readonly AdultAclsCommand[];
  /** Sequences that must NOT pass (poor choices, wrong drugs). */
  mustNotPassPaths?: readonly { label: string; path: readonly AdultAclsCommand[] }[];
};

const assess = (target: Extract<AdultAclsCommand, { type: "assess" }>["target"]): AdultAclsCommand => ({ type: "assess", target });
const repeat = (command: AdultAclsCommand, times: number): AdultAclsCommand[] => Array.from({ length: times }, () => command);
/** Pace at 20 mA, turn up in 10 mA steps to 60 mA, confirm both captures, add 10 mA, confirm again. */
const PACE_TO_CAPTURE: AdultAclsCommand[] = [...Array(4).fill({ type: "adjust_pacer", deltaMa: 10 }), { type: "check_pacer", kind: "electrical" }, { type: "check_pacer", kind: "mechanical" }, { type: "adjust_pacer", deltaMa: 10 }, { type: "check_pacer", kind: "mechanical" }];
const SEDATE: AdultAclsCommand = { type: "give_sedation", drug: "analgesia" };
const REASSESS: AdultAclsCommand = { type: "reassess" };
const END: AdultAclsCommand = { type: "end_rehearsal" };
/** Post-ROSC care as an instructor would say it: name the device and the dose, once each. */
const BAG_10: AdultAclsCommand = { type: "assist_ventilation", ratePerMin: 10 };
const NRB_15: AdultAclsCommand = { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 };
const FLUID_500: AdultAclsCommand = { type: "support_perfusion", method: "fluid_bolus", volumeMl: 500 };
const NORAD_01: AdultAclsCommand = { type: "support_perfusion", method: "vasopressor", doseMcgKgMin: 0.1 };
const POST_ROSC_CARE: AdultAclsCommand[] = [NORAD_01, BAG_10, REASSESS];
const nonShockableArrest = (cueTarget: Extract<AdultAclsCommand, { type: "assess" }>["target"], cause: AdultAclsCause): AdultAclsCommand[] => [
  assess("rhythm"),
  { type: "start_cpr" },
  assess(cueTarget),
  { type: "give_epinephrine" },
  { type: "treat_reversible_cause", cause },
  { type: "resume_cpr" },
  { type: "resume_cpr" },
  REASSESS,
  ...POST_ROSC_CARE,
  END,
];

export const ADULT_ACLS_CASE_DEFINITIONS: readonly AdultAclsCaseDefinition[] = [
  {
    id: "vf-pulseless-vt",
    family: "shockable_arrest",
    guidelines: [
      "Part 9 Adult ALS 2025: defibrillation and high-quality CPR are the highest-value actions in VF/pVT.",
      "2025: in shockable rhythms, epinephrine 1 mg is reasonable after initial defibrillation attempts fail (COR 2a).",
      "2025: amiodarone or lidocaine may be considered for refractory VF/pVT (COR 2b).",
      "Shockable algorithm: shock, resume CPR at once, epinephrine, shock, first antiarrhythmic dose, shock, second antiarrhythmic dose, shock; the simulation returns circulation only after this whole sequence.",
    ],
    requiredEvents: [{ type: "cpr" }, { type: "defibrillation" }, { type: "medication", code: "medication.epinephrine" }, { type: "medication", code: "medication.antiarrhythmic_effect", unlessEventType: "rosc" }, { type: "medication", code: "medication.antiarrhythmic_second_dose", unlessEventType: "rosc" }],
    requiresPostRoscCare: true,
    requiresRhythmAssessment: true,
    poorChoices: [{ type: "medication", code: "medication.epinephrine", beforeEventType: "defibrillation", reason: "In a shockable rhythm, 2025 AHA guidance is to defibrillate first and give epinephrine after initial shocks fail." }],
    honestPath: [assess("rhythm"), { type: "start_cpr" }, { type: "defibrillate" }, { type: "give_epinephrine" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" }, ...POST_ROSC_CARE, END],
    mustNotPassPaths: [{ label: "epinephrine before any shock", path: [assess("rhythm"), { type: "start_cpr" }, { type: "give_epinephrine" }, { type: "defibrillate" }, ...POST_ROSC_CARE, END] }],
  },
  {
    id: "pea",
    family: "non_shockable_arrest",
    guidelines: [
      "2025: in non-shockable rhythms, give epinephrine as soon as feasible (COR 2a); 1 mg every 3 to 5 min.",
      "Identify and treat reversible causes; routine calcium is not recommended (2025).",
    ],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("airway_history", "hypovolaemia"),
  },
  {
    id: "asystole",
    family: "non_shockable_arrest",
    guidelines: ["2025: epinephrine as soon as feasible in non-shockable rhythms; treat reversible causes; defibrillation is not indicated."],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("airway_history", "prolonged_hypoxia"),
  },
  {
    id: "reversible-cause-arrest",
    family: "non_shockable_arrest",
    guidelines: ["2025: identify and treat reversible causes during arrest; epinephrine as soon as feasible in non-shockable rhythms."],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("breath_sounds", "tension_pneumothorax"),
  },
  {
    id: "tamponade-arrest",
    family: "non_shockable_arrest",
    guidelines: ["2025 Part 10 special circumstances: in cardiac arrest from tamponade (for example after penetrating chest trauma), CPR alone is unlikely to succeed; emergency decompression is the definitive treatment.", "2025: epinephrine as soon as feasible in non-shockable rhythms; defibrillation is not indicated."],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("neck_veins", "cardiac_tamponade"),
  },
  {
    id: "hyperkalaemia-arrest",
    family: "non_shockable_arrest",
    guidelines: ["2025 Part 10 / Part 9: for suspected hyperkalaemia in cardiac arrest, IV calcium is reasonable, with insulin-glucose, bicarbonate and nebulised salbutamol to lower potassium; consider dialysis.", "2025: epinephrine as soon as feasible in non-shockable rhythms; defibrillation is not indicated."],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("airway_history", "hyperkalaemia"),
  },
  {
    id: "hypothermia-arrest",
    family: "non_shockable_arrest",
    guidelines: ["2025 Part 10: in severe accidental hypothermia, continue CPR and rewarm (extracorporeal rewarming where available); a patient is not declared dead until rewarmed.", "2025: epinephrine as soon as feasible in non-shockable rhythms; defibrillation is not indicated."],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("airway_history", "hypothermia"),
  },
  {
    id: "pulmonary-embolism-arrest",
    family: "non_shockable_arrest",
    guidelines: ["2025 Part 10: for confirmed or highly suspected pulmonary embolism as the cause of arrest, thrombolysis or embolectomy is reasonable.", "2025: epinephrine as soon as feasible in non-shockable rhythms; defibrillation is not indicated."],
    requiredEvents: [{ type: "cpr" }, { type: "medication" }, { type: "cause_assessment" }, { type: "cause_treatment" }],
    requiresRhythmAssessment: true,
    requiresPostRoscCare: true,
    honestPath: nonShockableArrest("neck_veins", "pulmonary_embolism"),
  },
  {
    id: "unstable-bradycardia",
    family: "bradycardia",
    guidelines: [
      "2025 Adult Bradycardia With a Pulse: atropine is first-line, 1 mg IV bolus, repeat every 3 to 5 min, maximum 3 mg.",
      "If atropine is ineffective: transcutaneous pacing and/or dopamine (5-20 mcg/kg/min) or epinephrine (2-10 mcg/min) infusion.",
    ],
    requiredEvents: [{ type: "medication", code: "medication.bradycardia_response" }],
    requiresRhythmAssessment: true,
    poorChoices: [
      { type: "chronotrope", code: "chronotrope.poor_choice", reason: "Atropine is first-line for symptomatic bradycardia; an infusion is the escalation if atropine fails." },
      { type: "pacing", beforeEventType: "medication", reason: "Pacing came before atropine. In sinus bradycardia atropine is first-line; pacing is the escalation when atropine fails, or the first step in high-grade AV block." },
    ],
    honestPath: [assess("rhythm"), { type: "give_atropine" }, REASSESS, END],
    mustNotPassPaths: [{ label: "pacing first, skipping atropine", path: [assess("rhythm"), { type: "pace" }, REASSESS, END] }],
  },
  {
    id: "pacing-failure",
    family: "bradycardia",
    guidelines: [
      "2025: for symptomatic bradycardia, pacing is the escalation, and capture is confirmed both electrically (a QRS after each spike) and mechanically (a pulse with each paced beat). Electrical capture without a pulse is not capture.",
      "When pacing fails to give a pulse: check pad position and contact, raise the output, then treat the cause (hyperkalaemia: calcium, insulin with glucose, remove potassium), bridge with epinephrine or dopamine, and call for expert help (transvenous pacing).",
    ],
    requiredEvents: [{ type: "calcium" }, { type: "pacing_secured", unlessEventType: "chronotrope" }],
    requiresRhythmAssessment: true,
    poorChoices: [{ type: "medication", code: "medication.atropine_high_grade_poor", reason: "Atropine is unlikely to work in complete heart block." }, { type: "pacing", beforeEventType: "sedation", reason: "Pacing is painful. An awake patient needs a small dose of analgesia or sedation before the pacer is started." }],
    honestPath: [assess("rhythm"), { type: "give_calcium" }, { type: "give_chronotrope", agent: "epinephrine" }, REASSESS, END],
    mustNotPassPaths: [
      { label: "pacing at full output, never treating the cause", path: [assess("rhythm"), SEDATE, { type: "pace" }, ...Array(12).fill({ type: "adjust_pacer", deltaMa: 10 }), { type: "check_pacer", kind: "electrical" }, { type: "check_pacer", kind: "mechanical" }, REASSESS, END] },
      { label: "treating the cause but never bridging or securing the rate", path: [assess("rhythm"), { type: "give_calcium" }, REASSESS, END] },
    ],
  },
  {
    id: "bradycardia-no-pacer",
    family: "bradycardia",
    guidelines: [
      "2025 Adult Bradycardia With a Pulse: atropine 1 mg IV first, repeat every 3 to 5 min to a maximum of 3 mg.",
      "If atropine is ineffective: transcutaneous pacing and/or a dopamine (5-20 mcg/kg/min) or epinephrine (2-10 mcg/min) infusion; use the infusion when pacing is not available.",
    ],
    requiredEvents: [{ type: "medication", code: "medication.atropine_ineffective" }, { type: "chronotrope", code: "chronotrope.infusion" }],
    requiresRhythmAssessment: true,
    honestPath: [assess("rhythm"), { type: "give_atropine" }, { type: "give_chronotrope", agent: "epinephrine" }, REASSESS, END],
    mustNotPassPaths: [
      { label: "reassessing and ending after atropine alone", path: [assess("rhythm"), { type: "give_atropine" }, REASSESS, END] },
      { label: "trying to pace with no pacer, then ending", path: [assess("rhythm"), { type: "give_atropine" }, { type: "pace" }, REASSESS, END] },
    ],
  },
  {
    id: "high-grade-av-block",
    family: "bradycardia",
    guidelines: [
      "2025: atropine is first-line for symptomatic bradycardia, but it is unlikely to work in Mobitz II / third-degree (infranodal) block.",
      "Transcutaneous pacing, or dopamine/epinephrine infusion, is the escalation; do not delay pacing to give atropine.",
    ],
    requiredEvents: [{ type: "pacing_secured", unlessEventType: "chronotrope" }],
    requiresRhythmAssessment: true,
    poorChoices: [{ type: "medication", code: "medication.atropine_high_grade_poor", reason: "Atropine is unlikely to work in high-grade AV block and risks delaying pacing." }, { type: "pacing", beforeEventType: "sedation", reason: "Pacing is painful. An awake patient needs a small dose of analgesia or sedation before the pacer is started." }],
    honestPath: [assess("rhythm"), SEDATE, { type: "pace" }, ...PACE_TO_CAPTURE, REASSESS, END],
    mustNotPassPaths: [{ label: "pacing with no capture check or margin", path: [assess("rhythm"), SEDATE, { type: "pace" }, REASSESS, END] }, { label: "pacing with no analgesia or sedation", path: [assess("rhythm"), { type: "pace" }, ...PACE_TO_CAPTURE, REASSESS, END] }, { label: "atropine first, then pacing", path: [assess("rhythm"), { type: "give_atropine" }, { type: "pace" }, REASSESS, END] }],
  },
  {
    id: "stable-narrow-tachycardia",
    family: "tachycardia",
    guidelines: ["2025 Adult Tachyarrhythmia With a Pulse: stable regular narrow-complex tachycardia: vagal maneuvers, then adenosine 6 mg rapid IV push (12 mg if required)."],
    requiredEvents: [{ type: "medication", code: "medication.adenosine" }],
    requiresRhythmAssessment: true,
    honestPath: [assess("rhythm"), { type: "give_adenosine" }, REASSESS, END],
  },
  {
    id: "unstable-tachycardia",
    family: "tachycardia",
    guidelines: ["2025: tachyarrhythmia causing hypotension, altered mental status, shock or ischaemic chest discomfort: synchronized cardioversion (device-specific energy; maximum if unknown)."],
    requiredEvents: [{ type: "synchronization" }, { type: "cardioversion" }],
    requiresRhythmAssessment: true,
    honestPath: [assess("rhythm"), { type: "prepare_synchronized_cardioversion" }, { type: "synchronized_cardioversion" }, NRB_15, REASSESS, END],
  },
  {
    id: "torsades-unstable",
    family: "tachycardia",
    guidelines: [
      "2025 Adult Tachyarrhythmia With a Pulse: polymorphic VT with instability gets an unsynchronized, high-energy shock (defibrillation dose); the device cannot synchronise to a rhythm whose complexes keep changing.",
      "Torsades de pointes (polymorphic VT with a long QT): magnesium sulfate 1 to 2 g IV, and remove the cause (QT-prolonging drugs, low potassium or magnesium).",
    ],
    requiredEvents: [{ type: "cardioversion" }, { type: "magnesium" }],
    requiresRhythmAssessment: true,
    honestPath: [assess("rhythm"), { type: "defibrillate" }, { type: "give_magnesium" }, NRB_15, REASSESS, END],
    mustNotPassPaths: [
      { label: "shock only, never treating the cause", path: [assess("rhythm"), { type: "defibrillate" }, NRB_15, REASSESS, END] },
      { label: "magnesium only, never shocking a collapsed patient", path: [assess("rhythm"), { type: "give_magnesium" }, NRB_15, REASSESS, END] },
    ],
  },
  {
    id: "stable-wide-complex-tachycardia",
    family: "tachycardia",
    guidelines: [
      "2025 Adult Tachyarrhythmia With a Pulse: wide QRS (0.12 s or longer) without instability: 12-lead ECG, antiarrhythmic infusion, consider expert consultation.",
      "Antiarrhythmic infusions for stable wide-QRS tachycardia: procainamide (20-50 mg/min to a maximum 17 mg/kg), amiodarone (150 mg over 10 min), or sotalol (2025, COR 2b).",
      "Adenosine only if regular and monomorphic; it does not treat VT. Hypotension, altered mental status, shock, ischaemic chest discomfort or acute heart failure: synchronized cardioversion.",
    ],
    requiredEvents: [{ type: "ecg", unlessEventType: "wct_destabilised" }, { type: "medication", code: "medication.antiarrhythmic_infusion", unlessEventType: "wct_destabilised" }],
    requiresRhythmAssessment: true,
    conditionalRequirements: [{ whenEventType: "wct_destabilised", require: [{ type: "synchronization" }, { type: "cardioversion" }] }],
    poorChoices: [
      { type: "medication", code: "medication.adenosine_poor", reason: "Adenosine does not treat VT, and an antiarrhythmic infusion in an unstable patient delays cardioversion." },
      { type: "cardioversion", code: "cardioversion.poor_choice", reason: "In a stable wide-complex tachycardia an antiarrhythmic infusion is preferred; cardioversion needs sedation." },
    ],
    honestPath: [assess("rhythm"), { type: "obtain_ecg" }, { type: "give_antiarrhythmic" }, REASSESS, END],
    mustNotPassPaths: [
      { label: "adenosine for a wide-complex tachycardia, then antiarrhythmic", path: [assess("rhythm"), { type: "obtain_ecg" }, { type: "give_adenosine" }, { type: "give_antiarrhythmic" }, REASSESS, END] },
      { label: "cardioversion of a stable patient instead of the infusion", path: [assess("rhythm"), { type: "obtain_ecg" }, { type: "prepare_synchronized_cardioversion" }, { type: "synchronized_cardioversion" }, REASSESS, END] },
    ],
  },
  {
    id: "refractory-svt",
    family: "tachycardia",
    guidelines: [
      "2025 Adult Tachyarrhythmia With a Pulse: stable regular narrow-complex tachycardia: vagal maneuvers, then adenosine.",
      "Adenosine IV dose: first dose 6 mg rapid IV push followed by saline flush; second dose 12 mg if required.",
    ],
    requiredEvents: [{ type: "vagal" }, { type: "medication", code: "medication.adenosine_6mg" }, { type: "medication", code: "medication.adenosine_12mg" }],
    requiresRhythmAssessment: true,
    poorChoices: [
      { type: "medication", code: "medication.adenosine_6mg_poor", reason: "Adenosine dosing is 6 mg first, then 12 mg if required; do not repeat 6 mg or skip to 12 mg." },
      { type: "medication", code: "medication.adenosine", beforeEventType: "vagal", reason: "Try vagal manoeuvres first in a stable regular narrow-complex tachycardia." },
    ],
    honestPath: [assess("rhythm"), { type: "vagal_manoeuvre" }, { type: "give_adenosine", dose: 6 }, { type: "give_adenosine", dose: 12 }, REASSESS, END],
    mustNotPassPaths: [
      { label: "adenosine before any vagal manoeuvre", path: [assess("rhythm"), { type: "give_adenosine", dose: 6 }, { type: "give_adenosine", dose: 12 }, { type: "vagal_manoeuvre" }, REASSESS, END] },
      { label: "12 mg without a prior 6 mg dose", path: [assess("rhythm"), { type: "vagal_manoeuvre" }, { type: "give_adenosine", dose: 12 }, REASSESS, END] },
      { label: "6 mg repeated instead of 12 mg", path: [assess("rhythm"), { type: "vagal_manoeuvre" }, { type: "give_adenosine", dose: 6 }, { type: "give_adenosine", dose: 6 }, REASSESS, END] },
    ],
  },
  {
    id: "acs-to-vf",
    family: "acs",
    guidelines: ["ACS pathway: 12-lead ECG, aspirin, and early reperfusion activation; untreated ischaemia can progress to VF arrest."],
    requiredEvents: [{ type: "assessment" }, { type: "ecg" }, { type: "acs_medication" }, { type: "reperfusion" }, { type: "reassessment" }],
    conditionalRequirements: [{ whenEventType: "acs_escalation", require: [{ type: "cpr" }, { type: "defibrillation" }] }],
    honestPath: [assess("pulse"), { type: "obtain_ecg" }, { type: "give_aspirin" }, { type: "activate_reperfusion" }, REASSESS, END],
  },
  {
    id: "hypoxia-to-arrest",
    family: "respiratory",
    guidelines: ["Respiratory failure: oxygenate and ventilate early; untreated hypoxia progresses to bradycardia and arrest."],
    requiredEvents: [{ type: "oxygen" }, { type: "ventilation" }, { type: "assessment" }, { type: "reassessment" }],
    honestPath: [assess("breathing"), BAG_10, REASSESS, END],
  },
  {
    id: "opioid-overdose",
    family: "respiratory",
    guidelines: ["2025 Opioid-Associated Emergencies: for a patient with a pulse who is not breathing normally, open the airway and give rescue breaths (one every 6 seconds) while naloxone is prepared; give naloxone, then keep watching because it can wear off before the opioid. If there is no pulse, start CPR: naloxone is secondary."],
    requiredEvents: [{ type: "oxygen" }, { type: "ventilation" }, { type: "naloxone" }, { type: "assessment" }, { type: "reassessment" }],
    honestPath: [assess("breathing"), BAG_10, { type: "give_naloxone" }, REASSESS, END],
    mustNotPassPaths: [{ label: "naloxone alone, never supporting the breathing", path: [assess("breathing"), { type: "give_naloxone" }, REASSESS, END] }],
  },
  {
    id: "rosc-post-arrest",
    family: "post_arrest",
    guidelines: ["2025 Post-Cardiac Arrest Care: support oxygenation, ventilation and perfusion; reassess; avoid hypotension and hypoxaemia."],
    requiredEvents: [{ type: "assessment" }],
    requiresPostRoscCare: true,
    treatmentEventTypes: ["oxygen", "ventilation", "perfusion_support"],
    honestPath: [assess("blood_pressure"), NORAD_01, BAG_10, REASSESS, END],
  },
];

/** Plain-language names for required events, used to tell a learner exactly what was missing after the run. */
const REQUIREMENT_LABELS: Readonly<Record<string, string>> = {
  cpr: "Start CPR",
  defibrillation: "Deliver a shock",
  "medication.epinephrine": "Give epinephrine",
  "medication.antiarrhythmic_effect": "Give the first antiarrhythmic dose (amiodarone 300 mg)",
  "medication.antiarrhythmic_second_dose": "Give the second antiarrhythmic dose (amiodarone 150 mg)",
  "medication.bradycardia_response": "Give atropine for the slow, unstable rhythm",
  "medication.atropine_ineffective": "Try atropine 1 mg first",
  "chronotrope.infusion": "Start an epinephrine or dopamine infusion to raise the rate",
  pacing: "Start transcutaneous pacing",
  calcium: "Give calcium for the high potassium",
  naloxone: "Give naloxone to reverse the opioid",
  magnesium: "Give magnesium sulfate for torsades de pointes",
  pacing_secured: "Pace until there is both electrical and mechanical capture, then set the output 10 mA above the capture level",
  "medication.adenosine": "Give adenosine",
  "medication.adenosine_6mg": "Give adenosine 6 mg first",
  "medication.adenosine_12mg": "Give adenosine 12 mg if the rhythm persists",
  "medication.antiarrhythmic_infusion": "Start an antiarrhythmic infusion",
  vagal: "Try a vagal manoeuvre first",
  ecg: "Obtain the 12-lead ECG",
  synchronization: "Synchronise the defibrillator",
  cardioversion: "Deliver synchronized cardioversion",
  acs_medication: "Give aspirin",
  reperfusion: "Activate reperfusion (cath lab / senior escalation)",
  cause_assessment: "Look for the cause (examine or ask) before treating it",
  cause_treatment: "Treat the reversible cause",
  oxygen: "Give oxygen",
  ventilation: "Support ventilation",
  assessment: "Assess the patient",
  reassessment: "Reassess after treating",
  perfusion_support: "Support perfusion",
  medication: "Give the indicated medication",
};
export function describeRequirement(requirement: AdultAclsEventRequirement): string {
  return (requirement.code && REQUIREMENT_LABELS[requirement.code]) || REQUIREMENT_LABELS[requirement.type] || requirement.type.replaceAll("_", " ");
}

export function getAdultAclsCaseDefinition(id: AdultAclsScenarioId): AdultAclsCaseDefinition {
  const definition = ADULT_ACLS_CASE_DEFINITIONS.find((item) => item.id === id);
  if (!definition) throw new Error(`No ACLS case definition for ${id}`);
  return definition;
}
