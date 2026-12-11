import { epinephrineTiming } from "./acls-code-cycle";
import { ecgShowsStemi, evaluateSbar, postRoscEcgFinding } from "./acls-sbar";
import { describeRequirement, getAdultAclsCaseDefinition, type AdultAclsEventRequirement } from "./adult-acls-case-definitions";
import type { SimulationWorldRole } from "./simulation-world";
import { getSimulationClinicalPackage } from "./simulation-clinical-packages";

export const ADULT_ACLS_WORLD_VERSION = "1.7.0";
export const ADULT_ACLS_SCENARIO_VERSION = "1.7.0";
/**
 * Earlier scenario versions whose evidence still counts for scenarios that did not change.
 * 1.6.0 only ADDED four special-circumstance scenarios; the original 13 behave exactly as in 1.5.0,
 * so a learner's earlier clears must not silently stop counting.
 */
export const ADULT_ACLS_COMPATIBLE_VERSIONS: readonly string[] = ["1.5.0", "1.6.0"];
export const ADULT_ACLS_SCENARIOS_ADDED_IN_1_6_0: readonly string[] = ["tamponade-arrest", "hyperkalaemia-arrest", "hypothermia-arrest", "pulmonary-embolism-arrest"];
/** 1.7.0: VF/pVT now runs to the second antiarrhythmic dose; a third bradycardia scenario (chronotrope when atropine fails and no pacer) was added. Older clears of these do not count. */
export const ADULT_ACLS_SCENARIOS_CHANGED_IN_1_7_0: readonly string[] = ["vf-pulseless-vt", "bradycardia-no-pacer"];
export const ADULT_ACLS_CHANGED_SINCE: Readonly<Record<string, readonly string[]>> = {
  "1.5.0": [...ADULT_ACLS_SCENARIOS_ADDED_IN_1_6_0, ...ADULT_ACLS_SCENARIOS_CHANGED_IN_1_7_0],
  "1.6.0": ADULT_ACLS_SCENARIOS_CHANGED_IN_1_7_0,
};
export const ADULT_ACLS_DETERIORATION_PER_SECOND = 0.0009;
export const ADULT_ACLS_DESATURATION_PER_SECOND = 0.0015;
export const ADULT_ACLS_CLINICAL_STATUS = "clinical_review" as const;
export const ADULT_ACLS_END_STATE_MIN_SPO2 = 90;
/** Untreated ACS escalates to VF arrest after this many simulated seconds without reperfusion activation. Must stay below the physiological PEA-arrest time (~110 s). Clinical owner to confirm. */
export const ADULT_ACLS_ACS_ESCALATION_SECONDS = 180;
/** An untreated stable wide-complex tachycardia becomes haemodynamically unstable after this many simulated seconds. Must stay below the physiological arrest time (about 130 s). Clinical owner to confirm. */
export const ADULT_ACLS_WCT_DETERIORATION_SECONDS = 180;
/** Cue assessments that are informative for each reversible cause. A cue unrelated to the chosen cause does not license treating it. */
/** Reversible causes the learner can name. The first three predate 1.6.0; the rest are special circumstances. */
export type AdultAclsCause = "hypovolaemia" | "prolonged_hypoxia" | "tension_pneumothorax" | "cardiac_tamponade" | "hyperkalaemia" | "hypothermia" | "pulmonary_embolism";
/** Therapy named in the debrief when a special-circumstance cause is treated (AHA 2025 Part 10 and Part 9, for clinical review). */
export const ADULT_ACLS_CAUSE_THERAPY: Partial<Record<AdultAclsCause, string>> = {
  cardiac_tamponade: "emergency pericardial decompression (ultrasound-guided pericardiocentesis, or surgical decompression where available) while CPR continues",
  hyperkalaemia: "IV calcium to stabilise the myocardium, then insulin with glucose, sodium bicarbonate and nebulised salbutamol to shift potassium; arrange dialysis",
  hypothermia: "continue CPR and begin active internal rewarming (ECMO or bypass where available); do not stop resuscitation until rewarmed",
  pulmonary_embolism: "systemic thrombolysis (or embolectomy where available) for confirmed or highly suspected pulmonary embolism, with prolonged CPR",
};
export const ADULT_ACLS_CAUSE_CUE_TARGETS: Record<AdultAclsCause, readonly string[]> = {
  hypovolaemia: ["bleeding", "airway_history", "neck_veins"],
  prolonged_hypoxia: ["airway_history", "breath_sounds"],
  tension_pneumothorax: ["breath_sounds", "trachea", "neck_veins"],
  cardiac_tamponade: ["neck_veins", "airway_history", "bleeding"],
  hyperkalaemia: ["airway_history"],
  hypothermia: ["airway_history", "bleeding"],
  pulmonary_embolism: ["airway_history", "neck_veins", "breath_sounds"],
};
export const ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP = 90;
/** Browser/network delay is bounded so manual interaction is not itself a clinical error. */
export const ADULT_ACLS_MAX_ACTION_ADVANCE_SECONDS = 5;
/** Reading the findings and thinking is free for this long between two actions; only a longer wait lets the patient slip (up to the maximum below per action). */
export const ADULT_ACLS_FREE_THINKING_SECONDS = 30;
export const ADULT_ACLS_MAX_IDLE_ADVANCE_SECONDS = 45;

export type AdultAclsMode = "guided" | "standard";

/**
 * Oxygen is given the way an instructor would say it: a device and a flow rate. What the patient gets depends on both,
 * so a different device or a higher flow is a different decision, not the same button pressed again.
 */
export type AdultAclsOxygenDevice = "nasal_prongs" | "face_mask" | "non_rebreather";
export const ADULT_ACLS_OXYGEN_DEVICES: Record<AdultAclsOxygenDevice, { label: string; flows: readonly number[]; fio2: (lpm: number) => number }> = {
  nasal_prongs: { label: "Nasal prongs", flows: [1, 2, 4, 6], fio2: (l) => 0.21 + 0.04 * l },
  face_mask: { label: "Simple face mask", flows: [5, 6, 8, 10], fio2: (l) => 0.35 + 0.04 * (l - 5) },
  non_rebreather: { label: "Non-rebreather mask", flows: [10, 12, 15], fio2: (l) => 0.6 + 0.06 * (l - 10) },
};
/** Bag-mask breaths per minute: 6 is too slow, 10 (one every 6 seconds) is right, 20 is too fast. */
export const ADULT_ACLS_BAG_RATES: readonly number[] = [6, 10, 20];
export const ADULT_ACLS_FLUID_BOLUSES_ML: readonly number[] = [250, 500, 1000];
export const ADULT_ACLS_NORADRENALINE_DOSES: readonly number[] = [0.05, 0.1, 0.2, 0.3];
/** The saturation the team aims for after ROSC. The safe-end gate is lower (90) so a learner is never failed for a near miss. */
export const ADULT_ACLS_TARGET_SPO2 = 94;
export const ADULT_ACLS_PACER_START_MA = 20;
export const ADULT_ACLS_PACER_STEP_MA = 10;
export const ADULT_ACLS_PACER_RATES: readonly number[] = [60, 70, 80];
/** Output above the capture threshold that keeps capture when the threshold drifts (10 mA is the teaching rule here; more than 20 is painful and unneeded). */
export const ADULT_ACLS_PACER_MARGIN_MA = 10;
export type AdultAclsPacer = { rate: number; currentMa: number; electricalMa: number; mechanicalMa: number; baseRate: number; boosted?: boolean };

export function adultAclsDeliveredFio2(oxygen: { device: AdultAclsOxygenDevice | "bag_mask"; flowLpm: number } | null | undefined): number {
  if (!oxygen) return 0.21;
  if (oxygen.device === "bag_mask") return 0.95;
  return ADULT_ACLS_OXYGEN_DEVICES[oxygen.device].fio2(oxygen.flowLpm);
}
/** Plain words for what is on the patient, e.g. "a non-rebreather mask at 15 litres a minute". */
export function describeAdultAclsOxygen(oxygen: { device: AdultAclsOxygenDevice | "bag_mask"; flowLpm: number }): string {
  if (oxygen.device === "bag_mask") return "a bag-mask with 15 litres a minute of oxygen";
  const name = { nasal_prongs: "nasal prongs", face_mask: "a simple face mask", non_rebreather: "a non-rebreather mask" }[oxygen.device];
  return `${name} at ${oxygen.flowLpm} litres a minute`;
}

export type AdultAclsScenarioId =
  | "unstable-bradycardia"
  | "high-grade-av-block"
  | "bradycardia-no-pacer"
  | "pacing-failure"
  | "stable-narrow-tachycardia"
  | "unstable-tachycardia"
  | "torsades-unstable"
  | "vf-pulseless-vt"
  | "pea"
  | "asystole"
  | "rosc-post-arrest"
  | "acs-to-vf"
  | "hypoxia-to-arrest"
  | "opioid-overdose"
  | "reversible-cause-arrest"
  | "tamponade-arrest"
  | "hyperkalaemia-arrest"
  | "hypothermia-arrest"
  | "pulmonary-embolism-arrest"
  | "stable-wide-complex-tachycardia"
  | "refractory-svt";

export type AdultAclsRhythm =
  | "sinus_rhythm"
  | "sinus_tachycardia"
  | "sinus_bradycardia"
  | "complete_heart_block"
  | "supraventricular_tachycardia"
  | "atrial_fibrillation"
  | "atrial_flutter"
  | "polymorphic_vt"
  | "ventricular_tachycardia"
  | "ventricular_fibrillation"
  | "pulseless_electrical_activity"
  | "asystole";

export type AdultAclsPhase = "stable" | "unstable" | "peri_arrest" | "cardiac_arrest" | "rosc" | "post_rosc" | "ended" | "failed";
export type AdultAclsPulse = "adequate" | "reduced" | "severely_reduced" | "absent";
export type AdultAclsMentalStatus = "alert" | "confused" | "altered" | "unresponsive";
export type AdultAclsBreathing = "adequate" | "hypoventilating" | "apnoeic";

export type AdultAclsHiddenPhysiology = {
  cardiacOutput: number;
  coronaryPerfusion: number;
  cerebralPerfusion: number;
  oxygenation: number;
  ventilation: number;
  circulatingVolume: number;
  vascularTone: number;
  myocardialFunction: number;
  oxygenDebt: number;
  metabolicDebt: number;
  /** Share of the oxygen deficit closed by the oxygen currently being delivered (0 to 1). Set by the engine, never by a scenario. */
  oxygenBoost?: number;
  probabilityOfRosc: number;
  probabilityOfReArrest: number;
  causeLoad: number;
};

export type AdultAclsPatient = {
  rhythm: AdultAclsRhythm;
  pulse: AdultAclsPulse;
  heartRate: number;
  systolicBp: number;
  diastolicBp: number;
  spo2: number;
  respiratoryRate: number;
  breathing: AdultAclsBreathing;
  mentalStatus: AdultAclsMentalStatus;
  phase: AdultAclsPhase;
  trajectory: "improving" | "stable" | "deteriorating" | "rosc" | "re_arrest";
  hidden: AdultAclsHiddenPhysiology;
};

/** With no advanced airway, breaths are given between compressions in a ratio. Once a tube or supraglottic airway is in, breaths are given at a set rate while compressions continue. */
export type AdultAclsCompressionRatio = "30:2" | "15:2" | "continuous";
export const ADULT_ACLS_COMPRESSION_RATIOS: readonly AdultAclsCompressionRatio[] = ["30:2", "15:2", "continuous"];
export const ADULT_ACLS_CARE_ITEMS = ["icu_transfer", "temperature_control", "glucose", "eeg", "ct_head", "seizures", "neuro_review", "pci", "wake_and_extubate", "prophylactic_antiarrhythmic", "hyperventilate", "early_prognosis"] as const;
export type AdultAclsCareItem = (typeof ADULT_ACLS_CARE_ITEMS)[number];
export type AdultAclsEtco2Category = "no_waveform" | "low" | "adequate" | "sudden_rise";
/** In these scenarios the first endotracheal tube goes into the oesophagus, so waveform capnography is what catches it. */
export const ADULT_ACLS_FIRST_TUBE_MISPLACED: readonly string[] = ["pea", "asystole"];
export type AdultAclsCommand =
  | { type: "assess"; target: "rhythm" | "pulse" | "blood_pressure" | "breathing" | "mental_status" | "spo2" | "heart_rate" | "breath_sounds" | "trachea" | "neck_veins" | "bleeding" | "airway_history" | "etco2" }
  | { type: "reassess" }
  | { type: "start_cpr" }
  | { type: "resume_cpr" }
  | { type: "give_oxygen"; device?: AdultAclsOxygenDevice; flowLpm?: number }
  | { type: "reduce_oxygen" }
  | { type: "assist_ventilation"; ratePerMin?: number; ratio?: AdultAclsCompressionRatio }
  | { type: "place_advanced_airway"; airway?: "ett" | "supraglottic" }
  | { type: "attach_capnography" }
  | { type: "fix_airway"; action?: "reposition" | "replace" }
  | { type: "coach_cpr" }
  | { type: "identify_rhythm"; rhythm: AdultAclsRhythm }
  | { type: "plan_critical_care"; items: AdultAclsCareItem[] }
  | { type: "handover_sbar"; placements: Record<string, string> }
  | { type: "interpret_capnography"; reading: AdultAclsEtco2Category }
  | { type: "support_perfusion"; method?: "fluid_bolus" | "vasopressor"; volumeMl?: number; doseMcgKgMin?: number }
  | { type: "defibrillate"; joules?: number }
  | { type: "synchronized_cardioversion"; joules?: number }
  | { type: "pace"; rate?: number }
  | { type: "adjust_pacer"; deltaMa: number }
  | { type: "give_sedation"; drug: "analgesia" | "sedation" }
  | { type: "give_calcium" }
  | { type: "give_magnesium" }
  | { type: "give_naloxone" }
  | { type: "check_pacer"; kind: "electrical" | "mechanical" }
  | { type: "give_epinephrine" }
  | { type: "give_antiarrhythmic" }
  | { type: "give_adenosine"; dose?: 6 | 12 }
  | { type: "vagal_manoeuvre" }
  | { type: "give_atropine" }
  | { type: "give_chronotrope"; agent: "epinephrine" | "dopamine" }
  | { type: "obtain_ecg" }
  | { type: "give_aspirin" }
  | { type: "activate_reperfusion" }
  | { type: "treat_reversible_cause"; cause: AdultAclsCause }
  | { type: "prepare_synchronized_cardioversion" }
  | { type: "end_rehearsal" };
export type AdultAclsAssessmentTarget = Extract<AdultAclsCommand, { type: "assess" }>["target"];

export type AdultAclsEvent = {
  timestamp: number;
  type: string;
  /** Stable semantic identifier used by scoring; descriptions are presentation only. */
  code: string;
  /** Compatibility aliases support broad semantic requirements without reading prose. */
  codes: readonly string[];
  judgement: "ok" | "poor_choice" | "critical";
  description: string;
  neutralText: string;
  correct: boolean;
  consequence?: string;
  /** What the learner pressed to produce this event, so the owner can see exactly where a learner went wrong. */
  pressed?: string;
  /** Energy chosen for a shock, when the learner chose one. */
  joules?: number;
};

export type AdultAclsState = {
  scenarioId: AdultAclsScenarioId;
  role: SimulationWorldRole;
  mode: AdultAclsMode;
  elapsedSeconds: number;
  patient: AdultAclsPatient;
  observations: Partial<Record<AdultAclsCommand["type"], string | number>>;
  events: AdultAclsEvent[];
  environment: { oxygenAvailable: boolean; ventilationAvailable: boolean; defibrillatorReady: boolean; pacingAvailable: boolean; synchronized: boolean; cprActive: boolean; /** What is on the patient now. Absent until the learner starts it. */ oxygen?: { device: AdultAclsOxygenDevice | "bag_mask"; flowLpm: number; titrated?: boolean } | null; ventilationSupport?: { ratePerMin: number; ratio?: AdultAclsCompressionRatio } | null; airway?: { type: "ett" | "supraglottic"; inTrachea: boolean } | null; capnography?: boolean; /** The transcutaneous pacer once it is on. Thresholds are hidden: the learner finds them by turning the current up. */ pacer?: AdultAclsPacer | null; cprCoached?: boolean; perfusion?: { fluidMl: number; noradrenalineMcgKgMin: number } | null };
  criticalFailures: string[];
  competencies: { recognition: number; interventionSelection: number; sequencing: number; execution: number; reassessment: number; teamPerformance: number };
};

export type AdultAclsScoreBreakdown = {
  score: number;
  terminalOutcome: boolean;
  assessment: boolean;
  indicatedAction: boolean;
  reassessment: boolean;
  safeEndState: boolean;
  criticalFailures: boolean;
  poorChoices: string[];
  reasons: string[];
  /** Required actions that were not performed, in plain language. */
  missing: string[];
  /** True when the score was held at 60 by a failed gate rather than by the points themselves. */
  capped: boolean;
  /** Points earned from the four components before any cap. */
  rawScore: number;
};

export type AdultAclsNextAction = {
  label: string;
  command: AdultAclsCommand;
  reason: string;
};

const ADULT_ACLS_BASE_SCENARIOS: readonly { id: AdultAclsScenarioId; title: string; subtitle: string; initial: AdultAclsPatient; cause: string }[] = [
  { id: "unstable-bradycardia", title: "Unstable sinus bradycardia", subtitle: "A slow sinus rhythm with hypotension and altered mental status; atropine is first-line before pacing escalation.", cause: "conduction_failure", initial: { rhythm: "sinus_bradycardia", pulse: "severely_reduced", heartRate: 38, systolicBp: 87, diastolicBp: 48, spo2: 90, respiratoryRate: 18, breathing: "adequate", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.35, coronaryPerfusion: 0.42, cerebralPerfusion: 0.4, oxygenation: 0.86, ventilation: 0.8, circulatingVolume: 0.9, vascularTone: 0.5, myocardialFunction: 0.52, oxygenDebt: 18, metabolicDebt: 20, probabilityOfRosc: 0, probabilityOfReArrest: 0.2, causeLoad: 0.7 } } },
  { id: "high-grade-av-block", title: "High-grade AV block", subtitle: "Mobitz II / complete heart block with instability; pacing or an infusion is the escalation. Atropine is ineffective but not a critical failure.", cause: "conduction_failure", initial: { rhythm: "complete_heart_block", pulse: "severely_reduced", heartRate: 30, systolicBp: 87, diastolicBp: 48, spo2: 90, respiratoryRate: 18, breathing: "adequate", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.3, coronaryPerfusion: 0.38, cerebralPerfusion: 0.34, oxygenation: 0.86, ventilation: 0.8, circulatingVolume: 0.9, vascularTone: 0.58, myocardialFunction: 0.45, oxygenDebt: 20, metabolicDebt: 23, probabilityOfRosc: 0, probabilityOfReArrest: 0.25, causeLoad: 0.75 } } },
  { id: "bradycardia-no-pacer", title: "Bradycardia not responding to atropine, no pacer", subtitle: "Beta-blocker overdose: a slow rhythm with hypotension and confusion. The pacer is not available; atropine is the first step, and a chronotropic infusion is the way to raise the rate.", cause: "conduction_failure", initial: { rhythm: "sinus_bradycardia", pulse: "severely_reduced", heartRate: 34, systolicBp: 88, diastolicBp: 49, spo2: 91, respiratoryRate: 16, breathing: "adequate", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.34, coronaryPerfusion: 0.4, cerebralPerfusion: 0.38, oxygenation: 0.88, ventilation: 0.82, circulatingVolume: 0.9, vascularTone: 0.55, myocardialFunction: 0.5, oxygenDebt: 18, metabolicDebt: 20, probabilityOfRosc: 0, probabilityOfReArrest: 0.2, causeLoad: 0.7 } } },
  { id: "pacing-failure", title: "Slow heart that will not capture", subtitle: "A dialysis patient with complete heart block. Pacing gives a QRS on the monitor but never a pulse: the cause must be treated, and an infusion bridges the rate.", cause: "hyperkalaemia", initial: { rhythm: "complete_heart_block", pulse: "severely_reduced", heartRate: 34, systolicBp: 87, diastolicBp: 48, spo2: 91, respiratoryRate: 18, breathing: "adequate", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.32, coronaryPerfusion: 0.4, cerebralPerfusion: 0.36, oxygenation: 0.88, ventilation: 0.8, circulatingVolume: 0.9, vascularTone: 0.55, myocardialFunction: 0.45, oxygenDebt: 20, metabolicDebt: 24, probabilityOfRosc: 0, probabilityOfReArrest: 0.3, causeLoad: 0.8 } } },
  { id: "stable-narrow-tachycardia", title: "Stable narrow-complex tachycardia", subtitle: "A regular narrow-complex tachycardia with currently adequate perfusion.", cause: "reentry_tachycardia", initial: { rhythm: "supraventricular_tachycardia", pulse: "adequate", heartRate: 176, systolicBp: 128, diastolicBp: 71, spo2: 96, respiratoryRate: 20, breathing: "adequate", mentalStatus: "alert", phase: "stable", trajectory: "stable", hidden: { cardiacOutput: 0.78, coronaryPerfusion: 0.8, cerebralPerfusion: 0.82, oxygenation: 0.94, ventilation: 0.9, circulatingVolume: 0.95, vascularTone: 0.8, myocardialFunction: 0.86, oxygenDebt: 4, metabolicDebt: 5, probabilityOfRosc: 0, probabilityOfReArrest: 0.05, causeLoad: 0.5 } } },
  { id: "torsades-unstable", title: "Fast twisting rhythm and collapse", subtitle: "A fast wide rhythm that keeps changing shape, with a falling pressure.", cause: "rapid_tachyarrhythmia", initial: { rhythm: "polymorphic_vt", pulse: "severely_reduced", heartRate: 210, systolicBp: 83, diastolicBp: 46, spo2: 86, respiratoryRate: 21, breathing: "hypoventilating", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.28, coronaryPerfusion: 0.26, cerebralPerfusion: 0.28, oxygenation: 0.78, ventilation: 0.6, circulatingVolume: 0.9, vascularTone: 0.52, myocardialFunction: 0.45, oxygenDebt: 26, metabolicDebt: 28, probabilityOfRosc: 0, probabilityOfReArrest: 0.35, causeLoad: 0.7 } } },
  { id: "unstable-tachycardia", title: "Unstable tachycardia", subtitle: "A rapid rhythm with falling pressure and altered consciousness.", cause: "rapid_tachyarrhythmia", initial: { rhythm: "ventricular_tachycardia", pulse: "severely_reduced", heartRate: 188, systolicBp: 85, diastolicBp: 47, spo2: 81, respiratoryRate: 24, breathing: "hypoventilating", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.3, coronaryPerfusion: 0.28, cerebralPerfusion: 0.3, oxygenation: 0.7, ventilation: 0.55, circulatingVolume: 0.88, vascularTone: 0.54, myocardialFunction: 0.42, oxygenDebt: 28, metabolicDebt: 30, probabilityOfRosc: 0, probabilityOfReArrest: 0.3, causeLoad: 0.65 } } },
  { id: "vf-pulseless-vt", title: "VF / pulseless VT", subtitle: "A pulseless, unresponsive shockable arrest.", cause: "ventricular_instability", initial: { rhythm: "ventricular_fibrillation", pulse: "absent", heartRate: 0, systolicBp: 0, diastolicBp: 0, spo2: 61, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0, coronaryPerfusion: 0.08, cerebralPerfusion: 0.04, oxygenation: 0.35, ventilation: 0, circulatingVolume: 0.92, vascularTone: 0.45, myocardialFunction: 0.3, oxygenDebt: 55, metabolicDebt: 58, probabilityOfRosc: 0.35, probabilityOfReArrest: 0.45, causeLoad: 0.6 } } },
  { id: "pea", title: "PEA", subtitle: "Organised electrical activity without effective circulation.", cause: "hypovolaemia", initial: { rhythm: "pulseless_electrical_activity", pulse: "absent", heartRate: 82, systolicBp: 0, diastolicBp: 0, spo2: 57, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0.04, coronaryPerfusion: 0.06, cerebralPerfusion: 0.03, oxygenation: 0.3, ventilation: 0, circulatingVolume: 0.25, vascularTone: 0.35, myocardialFunction: 0.7, oxygenDebt: 62, metabolicDebt: 66, probabilityOfRosc: 0.18, probabilityOfReArrest: 0.7, causeLoad: 0.9 } } },
  { id: "asystole", title: "Asystole", subtitle: "True non-shockable arrest requiring continued resuscitation and cause management.", cause: "prolonged_hypoxia", initial: { rhythm: "asystole", pulse: "absent", heartRate: 0, systolicBp: 0, diastolicBp: 0, spo2: 50, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0, coronaryPerfusion: 0.02, cerebralPerfusion: 0.01, oxygenation: 0.18, ventilation: 0, circulatingVolume: 0.8, vascularTone: 0.25, myocardialFunction: 0.18, oxygenDebt: 78, metabolicDebt: 82, probabilityOfRosc: 0.08, probabilityOfReArrest: 0.9, causeLoad: 0.85 } } },
  { id: "rosc-post-arrest", title: "ROSC and post-arrest deterioration", subtitle: "Pulse returns, but ventilation and perfusion remain unstable.", cause: "post_arrest_shock", initial: { rhythm: "sinus_rhythm", pulse: "reduced", heartRate: 108, systolicBp: 92, diastolicBp: 51, spo2: 69, respiratoryRate: 8, breathing: "hypoventilating", mentalStatus: "altered", phase: "post_rosc", trajectory: "rosc", hidden: { cardiacOutput: 0.42, coronaryPerfusion: 0.5, cerebralPerfusion: 0.42, oxygenation: 0.48, ventilation: 0.32, circulatingVolume: 0.76, vascularTone: 0.5, myocardialFunction: 0.55, oxygenDebt: 38, metabolicDebt: 48, probabilityOfRosc: 0, probabilityOfReArrest: 0.5, causeLoad: 0.7 } } },
  { id: "acs-to-vf", title: "ACS to VF arrest", subtitle: "Chest discomfort progresses through ischaemia to ventricular arrest.", cause: "coronary_thrombosis", initial: { rhythm: "sinus_tachycardia", pulse: "adequate", heartRate: 104, systolicBp: 133, diastolicBp: 74, spo2: 95, respiratoryRate: 20, breathing: "adequate", mentalStatus: "alert", phase: "stable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.85, coronaryPerfusion: 0.5, cerebralPerfusion: 0.84, oxygenation: 0.93, ventilation: 0.9, circulatingVolume: 0.95, vascularTone: 0.82, myocardialFunction: 0.74, oxygenDebt: 8, metabolicDebt: 10, probabilityOfRosc: 0.2, probabilityOfReArrest: 0.35, causeLoad: 0.78 } } },
  { id: "hypoxia-to-arrest", title: "Hypoxia to arrest", subtitle: "Respiratory failure progresses to bradycardia and arrest when untreated.", cause: "hypoxia", initial: { rhythm: "sinus_tachycardia", pulse: "reduced", heartRate: 126, systolicBp: 110, diastolicBp: 61, spo2: 61, respiratoryRate: 32, breathing: "hypoventilating", mentalStatus: "confused", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.58, coronaryPerfusion: 0.62, cerebralPerfusion: 0.52, oxygenation: 0.35, ventilation: 0.38, circulatingVolume: 0.88, vascularTone: 0.68, myocardialFunction: 0.62, oxygenDebt: 48, metabolicDebt: 42, probabilityOfRosc: 0.25, probabilityOfReArrest: 0.55, causeLoad: 0.8 } } },
  { id: "opioid-overdose", title: "Drowsy and hardly breathing", subtitle: "A very drowsy patient with a pulse who is hardly breathing.", cause: "hypoxia", initial: { rhythm: "sinus_bradycardia", pulse: "reduced", heartRate: 48, systolicBp: 106, diastolicBp: 59, spo2: 64, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "altered", phase: "unstable", trajectory: "deteriorating", hidden: { cardiacOutput: 0.52, coronaryPerfusion: 0.6, cerebralPerfusion: 0.5, oxygenation: 0.4, ventilation: 0.18, circulatingVolume: 0.9, vascularTone: 0.7, myocardialFunction: 0.62, oxygenDebt: 40, metabolicDebt: 34, probabilityOfRosc: 0.25, probabilityOfReArrest: 0.5, causeLoad: 0.85 } } },
  { id: "reversible-cause-arrest", title: "Reversible-cause arrest", subtitle: "Arrest with evidence that must guide cause-specific treatment.", cause: "tension_pneumothorax", initial: { rhythm: "pulseless_electrical_activity", pulse: "absent", heartRate: 96, systolicBp: 0, diastolicBp: 0, spo2: 54, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0.03, coronaryPerfusion: 0.04, cerebralPerfusion: 0.02, oxygenation: 0.24, ventilation: 0, circulatingVolume: 0.88, vascularTone: 0.4, myocardialFunction: 0.64, oxygenDebt: 64, metabolicDebt: 68, probabilityOfRosc: 0.12, probabilityOfReArrest: 0.8, causeLoad: 0.92 } } },
  { id: "tamponade-arrest", title: "Cardiac tamponade arrest", subtitle: "Arrest after penetrating chest trauma; the findings point to a cause that CPR alone will not fix.", cause: "cardiac_tamponade", initial: { rhythm: "pulseless_electrical_activity", pulse: "absent", heartRate: 104, systolicBp: 0, diastolicBp: 0, spo2: 58, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0.03, coronaryPerfusion: 0.04, cerebralPerfusion: 0.02, oxygenation: 0.3, ventilation: 0, circulatingVolume: 0.7, vascularTone: 0.4, myocardialFunction: 0.62, oxygenDebt: 60, metabolicDebt: 64, probabilityOfRosc: 0.14, probabilityOfReArrest: 0.8, causeLoad: 0.92 } } },
  { id: "hyperkalaemia-arrest", title: "Hyperkalaemia arrest", subtitle: "A dialysis patient collapses; the history and rhythm point to a metabolic cause.", cause: "hyperkalaemia", initial: { rhythm: "pulseless_electrical_activity", pulse: "absent", heartRate: 42, systolicBp: 0, diastolicBp: 0, spo2: 58, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0.03, coronaryPerfusion: 0.04, cerebralPerfusion: 0.02, oxygenation: 0.3, ventilation: 0, circulatingVolume: 0.9, vascularTone: 0.4, myocardialFunction: 0.62, oxygenDebt: 60, metabolicDebt: 64, probabilityOfRosc: 0.14, probabilityOfReArrest: 0.8, causeLoad: 0.92 } } },
  { id: "hypothermia-arrest", title: "Hypothermia arrest", subtitle: "Found outdoors in the cold; resuscitation must continue while the cause is treated.", cause: "hypothermia", initial: { rhythm: "pulseless_electrical_activity", pulse: "absent", heartRate: 30, systolicBp: 0, diastolicBp: 0, spo2: 58, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0.03, coronaryPerfusion: 0.04, cerebralPerfusion: 0.02, oxygenation: 0.3, ventilation: 0, circulatingVolume: 0.9, vascularTone: 0.4, myocardialFunction: 0.62, oxygenDebt: 60, metabolicDebt: 64, probabilityOfRosc: 0.14, probabilityOfReArrest: 0.8, causeLoad: 0.92 } } },
  { id: "pulmonary-embolism-arrest", title: "Pulmonary embolism arrest", subtitle: "Sudden collapse after a long journey; the findings point to obstruction of the circulation.", cause: "pulmonary_embolism", initial: { rhythm: "pulseless_electrical_activity", pulse: "absent", heartRate: 96, systolicBp: 0, diastolicBp: 0, spo2: 58, respiratoryRate: 0, breathing: "apnoeic", mentalStatus: "unresponsive", phase: "cardiac_arrest", trajectory: "deteriorating", hidden: { cardiacOutput: 0.03, coronaryPerfusion: 0.04, cerebralPerfusion: 0.02, oxygenation: 0.3, ventilation: 0, circulatingVolume: 0.85, vascularTone: 0.4, myocardialFunction: 0.62, oxygenDebt: 60, metabolicDebt: 64, probabilityOfRosc: 0.14, probabilityOfReArrest: 0.8, causeLoad: 0.92 } } },
];

type AdultAclsScenarioEntry = (typeof ADULT_ACLS_BASE_SCENARIOS)[number];
const NARROW_TACHYCARDIA_BASE = ADULT_ACLS_BASE_SCENARIOS.find((scenario) => scenario.id === "stable-narrow-tachycardia")!;
export const ADULT_ACLS_SCENARIOS: readonly AdultAclsScenarioEntry[] = [
  ...ADULT_ACLS_BASE_SCENARIOS,
  {
    id: "stable-wide-complex-tachycardia",
    title: "Stable wide-complex tachycardia",
    subtitle: "A regular wide-complex tachycardia in a patient with currently adequate perfusion; treat as ventricular tachycardia until proven otherwise.",
    cause: "ventricular_tachyarrhythmia",
    initial: { ...structuredClone(NARROW_TACHYCARDIA_BASE.initial), rhythm: "ventricular_tachycardia", heartRate: 168 },
  },
  {
    id: "refractory-svt",
    title: "Stable SVT not responding to vagal manoeuvres",
    subtitle: "A regular narrow-complex tachycardia that needs stepwise treatment: vagal manoeuvre, then adenosine 6 mg, then 12 mg if required.",
    cause: "reentry_tachycardia",
    initial: { ...structuredClone(NARROW_TACHYCARDIA_BASE.initial), heartRate: 186 },
  },
];

export function getAdultAclsScenario(id: AdultAclsScenarioId) { return ADULT_ACLS_SCENARIOS.find((scenario) => scenario.id === id)!; }
export function isAdultAclsProgrammeCompatible(program: string, scenarioId: AdultAclsScenarioId): boolean { return program === "acls" && getSimulationClinicalPackage("acls").ageGroup === "adult" && Boolean(getAdultAclsScenario(scenarioId)); }
const RESOLVED_CAUSE_CUES: Partial<Record<string, string>> = {
  "tension_pneumothorax.breath_sounds": "Now heard on the right after decompression",
  "tension_pneumothorax.trachea": "Now midline after decompression",
  "tension_pneumothorax.neck_veins": "No longer distended after decompression",
  "cardiac_tamponade.neck_veins": "Less distended after the pericardial fluid was drained",
};
/** After the cause has been treated the findings change: the learner must see that the problem was relieved. */
export function getAdultAclsCurrentCue(state: AdultAclsState, target: AdultAclsAssessmentTarget): string | number {
  const cause = getAdultAclsScenario(state.scenarioId).cause as string;
  const treated = state.events.some((event) => event.type === "cause_treatment");
  // Only a finding that is on the patient's body can change when the cause is treated, and only where we know how it changes. The history (what the family said) never changes, and an unknown finding is never replaced by a vague line.
  if (treated) { const changed = RESOLVED_CAUSE_CUES[`${cause}.${target}`]; if (changed) return changed; }
  return getAdultAclsAssessmentCue(state.scenarioId, target);
}
export function getAdultAclsAssessmentCue(scenarioId: AdultAclsScenarioId, target: AdultAclsAssessmentTarget): string | number {
  if (target === "rhythm" && scenarioId === "stable-wide-complex-tachycardia") return "Regular monomorphic wide-complex tachycardia; QRS ≥0.12 s";
  if (target === "rhythm" && scenarioId === "refractory-svt") return "Regular narrow-complex supraventricular tachycardia; perfusion currently adequate";
  switch (target) {
    case "breath_sounds": return scenarioId === "reversible-cause-arrest" ? "Absent on the right; trachea deviated" : scenarioId === "hypoxia-to-arrest" ? "Very poor air entry with shallow breaths" : scenarioId === "pulmonary-embolism-arrest" ? "Clear and equal air entry" : "No focal abnormality heard";
    case "trachea": return scenarioId === "reversible-cause-arrest" ? "Deviated away from the right chest" : "Midline";
    case "neck_veins": return scenarioId === "reversible-cause-arrest" || scenarioId === "tamponade-arrest" || scenarioId === "pulmonary-embolism-arrest" ? "Distended" : "Not distended";
    case "bleeding": return scenarioId === "pea" ? "Cool extremities; no external bleeding seen" : scenarioId === "tamponade-arrest" ? "Stab wound over the left chest with little external blood loss" : scenarioId === "hypothermia-arrest" ? "Skin cold, pale and stiff; no external bleeding seen" : "No external bleeding seen";
    case "airway_history": return scenarioId === "asystole" ? "Witness reports prolonged hypoxia before collapse" : scenarioId === "pea" ? "History suggests fluid loss" : scenarioId === "tamponade-arrest" ? "Stabbed in the chest minutes ago; collapsed on the way to hospital" : scenarioId === "hyperkalaemia-arrest" ? "Dialysis patient who missed the last two sessions; earlier ECG showed peaked T waves" : scenarioId === "hypothermia-arrest" ? "Found outdoors after a night in the cold; core temperature too low for a standard thermometer" : scenarioId === "pulmonary-embolism-arrest" ? "Long-haul flight yesterday; unilateral calf swelling; sudden collapse" : "No contributory history identified";
    default: return 1;
  }
}
function hasCauseCueAssessment(state: AdultAclsState) {
  return state.events.some((event) => event.type === "cause_assessment");
}
function hasCueForCause(state: AdultAclsState, cause: keyof typeof ADULT_ACLS_CAUSE_CUE_TARGETS) {
  const targets = ADULT_ACLS_CAUSE_CUE_TARGETS[cause] ?? [];
  return state.events.some((event) => event.type === "cause_assessment" && targets.some((target) => event.code === `cause_assessment.${target}`));
}
/** Only the H's and T's have a cause-specific treatment. An arrest that follows an untreated bradycardia or tachycardia is managed with CPR, epinephrine and reassessment. */
/** What waveform capnography shows right now. This is the only place the number is decided. */
export function adultAclsEtco2(state: AdultAclsState): { category: AdultAclsEtco2Category; mmHg: number; text: string } | null {
  if (!state.environment.capnography) return null;
  const air = state.environment.airway;
  if (air && !air.inTrachea) return { category: "no_waveform", mmHg: 0, text: "No waveform at all: a flat line at 0 mmHg" };
  if (state.patient.phase !== "cardiac_arrest") return { category: "sudden_rise", mmHg: 42, text: "A clear square waveform at about 42 mmHg, up from the low numbers during the arrest" };
  if (roscImminent(state)) return { category: "sudden_rise", mmHg: 34, text: "The trace is climbing fast, to about 34 mmHg, with a sharp square waveform" };
  if (state.environment.cprCoached) return { category: "adequate", mmHg: 24, text: "A good waveform at about 24 mmHg" };
  return { category: "low", mmHg: 9, text: "A waveform is there but it is low, about 9 mmHg" };
}
function roscImminent(state: AdultAclsState): boolean {
  const e = state.events;
  if (!(state.patient.phase === "cardiac_arrest" && state.environment.cprActive)) return false;
  if (!e.some((x) => x.type === "assessment" && x.code === "assessment.rhythm") || !e.some((x) => x.type === "medication")) return false;
  if (causeNeedsTreatment(state.scenarioId) && !e.some((x) => x.type === "cause_treatment")) return false;
  if (!cyclesDone(state)) return false;
  const seed = state.scenarioId === "pea" ? 0.12 : state.scenarioId === "asystole" ? 0.18 : 0.24;
  return clamp(state.patient.hidden.probabilityOfRosc) >= seed;
}
const ETCO2_MEANING: Record<AdultAclsEtco2Category, string> = {
  no_waveform: "a flat line means no carbon dioxide is coming back: the tube is not in the trachea (or is disconnected)",
  low: "a low number during CPR means compressions are not producing enough flow: improve the quality of CPR",
  adequate: "a good number means the compressions are producing flow: keep the same quality of CPR going",
  sudden_rise: "a sudden, sustained rise (towards 40 mmHg or more) is the first sign that the heart may have restarted: pause briefly to check the rhythm and the pulse",
};
const RHYTHM_NAME: Record<string, string> = {
  sinus_rhythm: "a normal sinus rhythm", sinus_tachycardia: "a sinus tachycardia", sinus_bradycardia: "a sinus bradycardia", complete_heart_block: "complete heart block",
  supraventricular_tachycardia: "a supraventricular tachycardia", atrial_fibrillation: "atrial fibrillation", atrial_flutter: "atrial flutter", polymorphic_vt: "a polymorphic ventricular tachycardia (torsades de pointes)", ventricular_tachycardia: "ventricular tachycardia",
  ventricular_fibrillation: "ventricular fibrillation", pulseless_electrical_activity: "pulseless electrical activity (PEA)", asystole: "asystole",
};
/** What the rhythm IS (never what to do about it: the learner decides that). */
export const ADULT_ACLS_RHYTHM_MEANING: Record<string, string> = {
  ventricular_fibrillation: "VF is a chaotic wavy line with no organised complexes",
  ventricular_tachycardia: "VT is a fast, regular rhythm of wide complexes",
  pulseless_electrical_activity: "PEA is organised electrical activity on the monitor with no pulse",
  asystole: "asystole is a flat line",
  sinus_rhythm: "a normal rhythm has a P wave before each narrow complex and gives a pulse",
  sinus_bradycardia: "sinus bradycardia is a normal rhythm that is slow",
  complete_heart_block: "in complete heart block the P waves and the QRS complexes have no relationship to each other",
  supraventricular_tachycardia: "SVT is a very fast, regular, narrow-complex rhythm without visible P waves",
  sinus_tachycardia: "sinus tachycardia is a normal rhythm that is fast",
  atrial_fibrillation: "atrial fibrillation is irregularly irregular with no P waves",
  atrial_flutter: "atrial flutter is a regular rhythm with sawtooth baseline waves",
  polymorphic_vt: "polymorphic VT is a wide, fast rhythm whose complexes change shape and height from beat to beat, so the tracing seems to twist around the baseline",
};
/** The one-line definition as a sentence: capital first letter and a full stop. */
function rhythmMeaning(rhythm: string): string { const m = ADULT_ACLS_RHYTHM_MEANING[rhythm]; return m ? `${m.charAt(0).toUpperCase()}${m.slice(1)}.` : ""; }
export const ADULT_ACLS_CARE_LABEL: Record<AdultAclsCareItem, string> = {
  icu_transfer: "transfer to critical care", temperature_control: "temperature control: prevent fever and keep the temperature at or below 37.5 °C for at least 36 hours (a patient who is cold is rewarmed gradually to that range, never cooled further)",
  glucose: "keep the blood glucose in the normal range (avoid both low and high)", eeg: "continuous EEG monitoring", ct_head: "CT of the head to look for the cause",
  seizures: "treat any seizures", neuro_review: "neurology review, with prognosis judged late and by several findings, not early", pci: "coronary angiography and PCI if an acute coronary cause is likely",
  wake_and_extubate: "wake and extubate", prophylactic_antiarrhythmic: "prophylactic antiarrhythmic", hyperventilate: "hyperventilate", early_prognosis: "early prognosis",
};
export const ADULT_ACLS_CARE_WRONG: Partial<Record<AdultAclsCareItem, string>> = {
  wake_and_extubate: "waking and extubating a patient who is not following commands is not safe; he needs the airway and ventilation protected in critical care.",
  prophylactic_antiarrhythmic: "routine prophylactic antiarrhythmics after ROSC are not recommended; treat arrhythmias that actually happen.",
  hyperventilate: "hyperventilating lowers the carbon dioxide, narrows the brain's blood vessels and can harm the brain; aim for normal carbon dioxide.",
  early_prognosis: "judging prognosis early is unsafe; wait at least 72 hours after temperature control and use several findings.",
};
/** A patient who is not following commands after ROSC needs the full neuroprotective plan. */
export function adultAclsComatose(state: AdultAclsState): boolean {
  return state.patient.mentalStatus === "unresponsive" || state.patient.mentalStatus === "altered";
}
function causeNeedsTreatment(scenarioId: AdultAclsScenarioId) {
  const cause = getAdultAclsScenario(scenarioId).cause;
  return cause === "hypoxia" || cause in ADULT_ACLS_CAUSE_CUE_TARGETS;
}
function hasRhythmAssessment(state: AdultAclsState) {
  return state.events.some((event) => event.type === "assessment" && event.code === "assessment.rhythm");
}
function hasAssessmentTarget(state: AdultAclsState, target: AdultAclsAssessmentTarget) {
  return state.events.some((event) => event.type === (target === "breath_sounds" || target === "trachea" || target === "neck_veins" || target === "bleeding" || target === "airway_history" ? "cause_assessment" : "assessment") && event.code === `${target === "breath_sounds" || target === "trachea" || target === "neck_veins" || target === "bleeding" || target === "airway_history" ? "cause_assessment" : "assessment"}.${target}`);
}
function hasEvent(state: AdultAclsState, type: string) {
  return state.events.some((event) => event.type === type);
}

/**
 * Select one visible next action without hiding the full command catalogue.
 * This is guidance only: the server still validates and scores every command.
 */
export function getAdultAclsNextAction(state: AdultAclsState): AdultAclsNextAction | null {
  if (state.mode === "standard" || state.patient.phase === "failed" || state.patient.phase === "ended") return null;
  if (state.patient.phase === "cardiac_arrest") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm shockable versus non-shockable rhythm before choosing the arrest pathway." };
    if (!state.environment.cprActive) return { label: "Start CPR", command: { type: "start_cpr" }, reason: "Provide high-quality CPR before the next rhythm-directed intervention." };
    if (["ventricular_fibrillation", "ventricular_tachycardia"].includes(state.patient.rhythm) && state.events.filter((event) => event.type === "defibrillation").length < (state.scenarioId === "vf-pulseless-vt" ? 4 : 1)) {
      const shocks = state.events.filter((event) => event.type === "defibrillation").length;
      if (shocks === 1 && !hasEvent(state, "medication")) return { label: "Epinephrine", command: { type: "give_epinephrine" }, reason: "After the first shock, resume CPR and give epinephrine." };
      const doses = state.events.filter((event) => event.code === "medication.antiarrhythmic_effect" || event.code === "medication.antiarrhythmic_second_dose").length;
      if (state.scenarioId === "vf-pulseless-vt" && shocks >= 2 && doses < shocks - 1 && doses < 2) return { label: "Antiarrhythmic", command: { type: "give_antiarrhythmic" }, reason: doses === 0 ? "Shock-refractory VF or pulseless VT: give an antiarrhythmic, then shock again." : "Still shockable: give the second antiarrhythmic dose, then shock again." };
      return { label: "Defibrillate", command: { type: "defibrillate" }, reason: shocks === 0 ? "The observed rhythm is shockable and CPR is active." : "Rhythm check: still shockable. Shock again and resume CPR at once." };
    }
    if (!["ventricular_fibrillation", "ventricular_tachycardia"].includes(state.patient.rhythm) && !hasEvent(state, "medication")) return { label: "Epinephrine", command: { type: "give_epinephrine" }, reason: "The observed rhythm is non-shockable; give arrest medication while CPR continues." };
    const cause = getAdultAclsScenario(state.scenarioId).cause;
    const causeTargets = (ADULT_ACLS_CAUSE_CUE_TARGETS[cause as keyof typeof ADULT_ACLS_CAUSE_CUE_TARGETS] ?? []);
    const target = causeTargets.find((candidate) => !hasAssessmentTarget(state, candidate as AdultAclsAssessmentTarget));
    if (target) {
      const labels: Record<string, string> = { breath_sounds: "Assess breath sounds", trachea: "Assess trachea", neck_veins: "Assess neck veins", bleeding: "Assess bleeding/volume", airway_history: "Ask airway/hypoxia history" };
      return { label: labels[target] ?? "Assess the cause", command: { type: "assess", target: target as AdultAclsAssessmentTarget }, reason: "Gather a cue that is relevant to the suspected reversible cause before treating it." };
    }
    if (!hasEvent(state, "cause_treatment")) {
      const causeLabels: Record<string, string> = { hypovolaemia: "Treat hypovolaemia", prolonged_hypoxia: "Treat prolonged hypoxia", tension_pneumothorax: "Treat tension pneumothorax", cardiac_tamponade: "Treat cardiac tamponade", hyperkalaemia: "Treat hyperkalaemia", hypothermia: "Treat hypothermia", pulmonary_embolism: "Treat pulmonary embolism" };
      return { label: causeLabels[cause] ?? "Treat the reversible cause", command: { type: "treat_reversible_cause", cause: cause as AdultAclsCause }, reason: "The relevant cause cue has been observed; treat the matching reversible cause." };
    }
    return { label: "Reassess", command: { type: "reassess" }, reason: "Reassess rhythm and pulse to look for ROSC or continue the arrest cycle." };
  }
  if (state.patient.phase === "post_rosc" || state.patient.phase === "rosc") {
    if (state.patient.breathing === "apnoeic" && state.environment.oxygen?.device !== "bag_mask") return { label: "Assist ventilation", command: { type: "assist_ventilation", ratePerMin: 10 }, reason: "The patient is not breathing: a mask cannot help. Give breaths with a bag-mask, one every 6 seconds." };
    if (state.patient.spo2 < ADULT_ACLS_TARGET_SPO2 || !hasEvent(state, "oxygen")) return { label: "Give oxygen", command: { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 }, reason: `Saturation is below ${ADULT_ACLS_TARGET_SPO2}%: give more oxygen (a non-rebreather mask at 15 litres a minute delivers the most), then check it again.` };
    if (state.patient.breathing !== "adequate" || !hasEvent(state, "ventilation")) return { label: "Assist ventilation", command: { type: "assist_ventilation", ratePerMin: 10 }, reason: "Support ventilation and reassess chest movement and gas exchange." };
    if (state.patient.systolicBp < ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP || !hasEvent(state, "perfusion_support")) return { label: "Support perfusion", command: { type: "support_perfusion", method: "vasopressor", doseMcgKgMin: 0.1 }, reason: "Support circulation and restore a safe blood-pressure endpoint, then check the pressure again." };
    return { label: "Reassess", command: { type: "reassess" }, reason: "Confirm sustained ROSC, perfusion, oxygenation, and mental status before saving." };
  }
  if (state.scenarioId === "unstable-bradycardia") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm the rhythm before atropine or pacing." };
    if (!hasEvent(state, "medication") && !hasEvent(state, "pacing")) return { label: "Atropine", command: { type: "give_atropine" }, reason: "The patient is unstable with sinus bradycardia; give the indicated first-line treatment, then reassess." };
  }
  if (state.scenarioId === "bradycardia-no-pacer") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm the rhythm before treatment." };
    if (!state.events.some((event) => event.code === "medication.atropine_ineffective")) return { label: "Atropine", command: { type: "give_atropine" }, reason: "First-line treatment for symptomatic bradycardia; then watch the response." };
    if (!state.events.some((event) => event.type === "chronotrope")) return { label: "Epinephrine infusion", command: { type: "give_chronotrope", agent: "epinephrine" }, reason: "Atropine has not worked and no pacer is available: start a chronotropic infusion." };
  }
  if (state.scenarioId === "pacing-failure") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm complete heart block before pacing." };
    if (!hasEvent(state, "calcium")) return { label: "Give calcium", command: { type: "give_calcium" }, reason: "Pacing will not give a pulse while the potassium is high: treat the cause." };
    if (!hasEvent(state, "chronotrope")) return { label: "Epinephrine infusion", command: { type: "give_chronotrope", agent: "epinephrine" }, reason: "Bridge the rate with an infusion while the cause is treated." };
  }
  if (state.scenarioId === "high-grade-av-block") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm high-grade AV block before selecting pacing or infusion support." };
    if (!hasEvent(state, "pacing")) return { label: "Pace", command: { type: "pace" }, reason: "High-grade AV block is unstable; pacing is the recommended escalation." };
  }
  if (state.scenarioId === "stable-narrow-tachycardia") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm the rhythm before giving rhythm-specific medication." };
    if (!hasEvent(state, "medication")) return { label: "Adenosine", command: { type: "give_adenosine" }, reason: "The stable narrow-complex rhythm is ready for the indicated medication." };
  }
  if (state.scenarioId === "stable-wide-complex-tachycardia") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm the wide-complex rhythm before selecting treatment." };
    if (state.events.some((event) => event.type === "wct_destabilised")) {
      if (!hasEvent(state, "synchronization")) return { label: "Prepare synchronized cardioversion", command: { type: "prepare_synchronized_cardioversion" }, reason: "The wide-complex tachycardia has become unstable; prepare synchronized cardioversion without delaying for an infusion." };
      if (!hasEvent(state, "cardioversion")) return { label: "Synchronized cardioversion", command: { type: "synchronized_cardioversion" }, reason: "Deliver the prepared synchronized intervention, then reassess perfusion and rhythm." };
    } else {
      if (!hasEvent(state, "ecg")) return { label: "Obtain 12-lead ECG", command: { type: "obtain_ecg" }, reason: "Confirm the QRS width and regular monomorphic pattern before medication." };
      if (!hasEvent(state, "medication")) return { label: "Start antiarrhythmic infusion", command: { type: "give_antiarrhythmic" }, reason: "Stable wide-complex tachycardia requires an antiarrhythmic infusion and expert consultation." };
    }
  }
  if (state.scenarioId === "refractory-svt") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm regular narrow-complex SVT before treatment." };
    if (!hasEvent(state, "vagal")) return { label: "Vagal manoeuvre", command: { type: "vagal_manoeuvre" }, reason: "Try a vagal manoeuvre first while perfusion remains adequate." };
    if (!state.events.some((event) => event.type === "medication" && event.code === "medication.adenosine_6mg")) return { label: "Adenosine 6 mg", command: { type: "give_adenosine", dose: 6 }, reason: "The rhythm persisted after vagal manoeuvre; give the first rapid IV adenosine dose." };
    if (!state.events.some((event) => event.type === "medication" && event.code === "medication.adenosine_12mg" || event.codes.includes("medication.adenosine_12mg"))) return { label: "Adenosine 12 mg", command: { type: "give_adenosine", dose: 12 }, reason: "The rhythm persisted after 6 mg; give the second 12 mg dose, then reassess." };
  }
  if (state.scenarioId === "opioid-overdose") {
    if (!hasAssessmentTarget(state, "breathing")) return { label: "Assess breathing", command: { type: "assess", target: "breathing" }, reason: "Look at the breathing first." };
    if (!hasEvent(state, "ventilation")) return { label: "Assist ventilation", command: { type: "assist_ventilation", ratePerMin: 10 }, reason: "Breathe for the patient with a bag-mask while the reversal drug is prepared." };
    if (!hasEvent(state, "naloxone")) return { label: "Naloxone", command: { type: "give_naloxone" }, reason: "Reverse the opioid." };
  }
  if (state.scenarioId === "torsades-unstable") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Look at the rhythm first." };
    if (!hasEvent(state, "cardioversion")) return { label: "Unsynchronized high-energy shock", command: { type: "defibrillate" }, reason: "Unstable polymorphic VT gets an unsynchronized high-energy shock." };
    if (!hasEvent(state, "magnesium")) return { label: "Magnesium sulfate", command: { type: "give_magnesium" }, reason: "Magnesium prevents torsades from restarting." };
  }
  if (state.scenarioId === "unstable-tachycardia") {
    if (!hasRhythmAssessment(state)) return { label: "Assess rhythm", command: { type: "assess", target: "rhythm" }, reason: "Confirm the rhythm before synchronized treatment." };
    if (!hasEvent(state, "synchronization")) return { label: "Prepare synchronized cardioversion", command: { type: "prepare_synchronized_cardioversion" }, reason: "Prepare synchronized treatment for an unstable perfusing tachyarrhythmia." };
    if (!hasEvent(state, "cardioversion")) return { label: "Synchronized cardioversion", command: { type: "synchronized_cardioversion" }, reason: "Deliver the prepared synchronized intervention, then reassess." };
  }
  if (state.scenarioId === "acs-to-vf") {
    if (!hasEvent(state, "ecg")) return { label: "Obtain 12-lead ECG", command: { type: "obtain_ecg" }, reason: "Confirm the ischemic pathway before escalation." };
    if (!hasEvent(state, "acs_medication")) return { label: "Give aspirin", command: { type: "give_aspirin" }, reason: "Give the indicated ACS medication after checking contraindications." };
    if (!hasEvent(state, "reperfusion")) return { label: "Activate reperfusion", command: { type: "activate_reperfusion" }, reason: "Escalate the confirmed ACS pathway without delay." };
  }
  if (state.scenarioId === "hypoxia-to-arrest" && !hasAssessmentTarget(state, "breathing")) return { label: "Assess breathing", command: { type: "assess", target: "breathing" }, reason: "Confirm the respiratory problem before supporting oxygenation and ventilation." };
  if (state.patient.phase === "unstable" && state.patient.breathing !== "adequate") return { label: "Assist ventilation", command: { type: "assist_ventilation" }, reason: "The patient is hypoventilating; support ventilation and reassess." };
  return { label: "Reassess", command: { type: "reassess" }, reason: "Reassess the patient response before taking another action or saving." };
}
function hasSafeEndState(state: AdultAclsState) {
  // After an arrest many patients stay unresponsive for a long time. The post-ROSC targets are pressure and saturation, so waking is not required.
  const wasInArrest = state.events.some((event) => event.type === "cpr");
  return state.patient.spo2 >= ADULT_ACLS_END_STATE_MIN_SPO2 && state.patient.systolicBp >= ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP && (wasInArrest || state.patient.mentalStatus !== "unresponsive");
}

function clamp(value: number, min = 0, max = 1) { return Math.min(max, Math.max(min, value)); }
export function derivePatient(patient: AdultAclsPatient): AdultAclsPatient {
  const h = patient.hidden;
  const perfusion = clamp(h.cardiacOutput * 0.65 + h.vascularTone * 0.35);
  const pulse: AdultAclsPulse = patient.phase === "cardiac_arrest" || patient.phase === "failed" ? "absent" : perfusion >= 0.7 ? "adequate" : perfusion >= 0.45 ? "reduced" : "severely_reduced";
  const mentalStatus: AdultAclsMentalStatus = patient.phase === "cardiac_arrest" || patient.phase === "failed" ? "unresponsive" : h.cerebralPerfusion < 0.3 ? "unresponsive" : h.cerebralPerfusion < 0.5 ? "altered" : h.cerebralPerfusion < 0.7 ? "confused" : "alert";
  const breathing: AdultAclsBreathing = h.ventilation < 0.2 ? "apnoeic" : h.ventilation < 0.55 ? "hypoventilating" : "adequate";
  const phase: AdultAclsPhase = patient.phase === "failed" || patient.phase === "ended" ? patient.phase : patient.phase === "cardiac_arrest" ? "cardiac_arrest" : patient.phase === "rosc" || patient.phase === "post_rosc" ? "post_rosc" : perfusion < 0.25 ? "peri_arrest" : perfusion < 0.48 || mentalStatus === "altered" ? "unstable" : "stable";
  const trajectory = phase === "post_rosc" ? "rosc" : h.metabolicDebt > 75 ? "re_arrest" : h.causeLoad > 0.75 ? "deteriorating" : h.metabolicDebt < 25 ? "improving" : "stable";
  return { ...patient, pulse, mentalStatus, breathing, phase, trajectory, spo2: Math.round(clamp(45 + (h.oxygenation + (1 - h.oxygenation) * (h.oxygenBoost ?? 0)) * 54 - h.oxygenDebt * 0.06, 35, 99)), systolicBp: phase === "cardiac_arrest" ? 0 : Math.round(45 + perfusion * 105), diastolicBp: phase === "cardiac_arrest" ? 0 : Math.round(25 + perfusion * 58), respiratoryRate: breathing === "apnoeic" || phase === "cardiac_arrest" ? 0 : Math.round(8 + h.ventilation * 22), heartRate: phase === "cardiac_arrest" ? (patient.rhythm === "pulseless_electrical_activity" ? patient.heartRate || 82 : 0) : patient.heartRate > 0 ? patient.heartRate : restingRateForRhythm(patient.rhythm) };
}

/** A heart that has a pulse never reads 0. After an arrest the stored rate is 0, so a returning rhythm needs a believable rate. */
function restingRateForRhythm(rhythm: AdultAclsRhythm): number {
  if (rhythm === "sinus_bradycardia") return 38;
  if (rhythm === "complete_heart_block") return 30;
  if (rhythm === "ventricular_tachycardia") return 170;
  if (rhythm === "supraventricular_tachycardia") return 180;
  return 96;
}

export function createAdultAclsSimulation(scenarioId: AdultAclsScenarioId, role: SimulationWorldRole = "team_leader", mode: AdultAclsMode = "guided"): AdultAclsState {
  const scenario = getAdultAclsScenario(scenarioId);
  return { scenarioId, role, mode, elapsedSeconds: 0, patient: structuredClone(scenario.initial), observations: {}, events: [], environment: { oxygenAvailable: true, ventilationAvailable: true, defibrillatorReady: true, pacingAvailable: scenarioId !== "bradycardia-no-pacer", synchronized: false, cprActive: false }, criticalFailures: [], competencies: { recognition: 0, interventionSelection: 0, sequencing: 0, execution: 0, reassessment: 0, teamPerformance: 0 } };
}

type AdultAclsEventJudgement = "ok" | "poor_choice" | "critical";
const STANDARD_NEUTRAL_TEXT: Record<string, string> = {
  assessment: "The assessment finding was recorded.",
  cause_assessment: "The cause assessment finding was recorded.",
  reassessment: "The patient's response was reassessed.",
  rosc: "Reassessment found an organised rhythm and a pulse.",
  oxygen: "Supplemental oxygen was applied; the patient response was observed.",
  ventilation: "Assisted ventilation was delivered; the patient response was observed.",
  perfusion_support: "Perfusion support was delivered; the patient response was observed.",
  cpr: "CPR was started; perfusion support was provided.",
  defibrillation: "A shock was delivered; the rhythm response was observed.",
  cardioversion: "Synchronized cardioversion was delivered; the rhythm response was observed.",
  pacing: "Electrical pacing was attempted; capture and pulse were assessed.",
  pacing_adjusted: "The pacer output was changed.",
  pacing_check: "Capture was checked.",
  pacing_secured: "Electrical and mechanical capture were confirmed with a safety margin on the output.",
  medication: "Medication was administered; the patient response was observed.",
  ecg: "A 12-lead ECG was obtained; the findings were recorded.",
  acs_medication: "A medication was given after contraindications were checked.",
  reperfusion: "Senior/cath-lab escalation was activated; the patient response was observed.",
  cause_treatment: "Cause-specific treatment was delivered; the patient response was observed.",
  synchronization: "The defibrillator was synchronized; rhythm and stability were checked.",
  terminal_state: "The rehearsal was closed; the final patient response was recorded.",
  patient_death: "The patient did not survive the cardiac arrest.",
  critical_failure: "A clinically significant response was recorded for the final debrief.",
  time_advanced: "The patient response was observed over time.",
  deterioration_alert: "The team reported a change in the patient.",
  repeated_action: "The requested action was repeated while the prior action remained active.",
  acs_escalation: "The patient's condition progressed to ventricular fibrillation arrest.",
  wct_destabilised: "The patient's wide-complex rhythm became haemodynamically unstable.",
  chronotrope: "A chronotropic infusion was started; the patient response was observed.",
  not_done: "That action could not be carried out in the current state; the reason was recorded.",
  vagal: "A vagal manoeuvre was attempted; the rhythm response was observed.",
}
function neutralTextFor(code: string, type: string): string {
  return STANDARD_NEUTRAL_TEXT[code] ?? STANDARD_NEUTRAL_TEXT[type] ?? "The action and patient response were recorded.";
}
function addEvent(state: AdultAclsState, type: string, code: string, judgement: AdultAclsEventJudgement, description?: string, consequence?: string, aliases: readonly string[] = []): AdultAclsState {
  return { ...state, events: [...state.events, { timestamp: state.elapsedSeconds, type, code, codes: [code, ...aliases], judgement, description: description ?? neutralTextFor(code, type), neutralText: neutralTextFor(code, type), correct: judgement === "ok", consequence }] };
}
/**
 * An action that could not be performed yet (wrong order, not applicable any more, already done).
 * It is recorded and explained, but it is NOT a critical failure: only genuinely harmful actions cap a score.
 * Learners are never penalised for a button the patient's current state could not accept.
 */
/** Records the energy a learner chose on the shock event, so later shocks can be compared with it. */
function withJoules(state: AdultAclsState, joules: number | undefined): AdultAclsState {
  if (typeof joules !== "number") return state;
  const ev = state.events[state.events.length - 1];
  return { ...state, events: [...state.events.slice(0, -1), { ...ev, joules }] };
}
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
function notDone(state: AdultAclsState, message: string): AdultAclsState {
  return { ...state, events: [...state.events, { timestamp: state.elapsedSeconds, type: "not_done", code: "not_done", codes: ["not_done"], judgement: "ok", description: message, neutralText: message, correct: false, consequence: message }] };
}
function fail(state: AdultAclsState, message: string) { return addEvent({ ...state, criticalFailures: [...state.criticalFailures, message], competencies: { ...state.competencies, execution: Math.max(0, state.competencies.execution - 20) } }, "critical_failure", "critical_failure", "critical", message, message); }
/** Where capture comes. Electrical capture can come at a lower output than mechanical capture, so a wide QRS alone is never proof of a pulse. */
function pacerThresholds(scenarioId: string, calciumGiven = false): { electrical: number; mechanical: number } {
  if (scenarioId === "pacing-failure") return calciumGiven ? { electrical: 50, mechanical: 90 } : { electrical: 60, mechanical: 9999 }; // hyperkalaemia: the heart will not contract until the potassium is treated
  return scenarioId === "high-grade-av-block" ? { electrical: 50, mechanical: 60 } : { electrical: 40, mechanical: 50 };
}
export const ADULT_ACLS_SHOCK_ENERGIES = [120, 150, 200, 360] as const;
export const ADULT_ACLS_SHOCK_MIN_J = 120;
/** First synchronized shock, from the 2025 AHA electrical cardioversion algorithm. Polymorphic VT is not cardioverted: it gets an unsynchronized high-energy shock. */
export const ADULT_ACLS_CARDIOVERSION_FIRST_J: Record<string, number> = { supraventricular_tachycardia: 100, atrial_fibrillation: 200, atrial_flutter: 200, ventricular_tachycardia: 100 };
export const ADULT_ACLS_CARDIOVERSION_ENERGIES = [50, 100, 150, 200] as const;
export const ADULT_ACLS_PACER_MAX_MA = 140;
/** The monitor follows electrical capture; the circulation follows mechanical capture. */
function applyPacerEffect(next: AdultAclsState) {
  const pc = next.environment.pacer; if (!pc) return;
  next.patient = { ...next.patient, heartRate: pc.currentMa >= pc.electricalMa ? pc.rate : pc.baseRate };
  const h = next.patient.hidden;
  if (pc.currentMa >= pc.mechanicalMa && !pc.boosted) { h.cardiacOutput = clamp(h.cardiacOutput + 0.18); h.cerebralPerfusion = clamp(h.cerebralPerfusion + 0.2); pc.boosted = true; }
  else if (pc.currentMa < pc.mechanicalMa && pc.boosted) { h.cardiacOutput = clamp(h.cardiacOutput - 0.18); h.cerebralPerfusion = clamp(h.cerebralPerfusion - 0.2); pc.boosted = false; }
}
/** The monitor rate when the pulse returns. A slow arrest rate (42 or 30) would read as a second collapse, so it comes back slow but viable. */
function roscHeartRate(scenarioId: string, current: number): number { return scenarioId === "hyperkalaemia-arrest" ? 52 : scenarioId === "hypothermia-arrest" ? 40 : current; }
/** Pulse back after a good resuscitation: the blood is not as dark as it was in the arrest (about 82 to 88% before oxygen is given). */
function applyRoscStart(next: AdultAclsState) {
  next.patient.hidden.oxygenation = Math.max(next.patient.hidden.oxygenation, 0.78);
  next.patient = { ...next.patient, heartRate: roscHeartRate(next.scenarioId, next.patient.heartRate) };
}
/** Non-shockable arrests need two full cycles (two rhythm checks, each followed by Resume CPR) before the pulse can come back. */
function cyclesDone(state: AdultAclsState): boolean { return state.scenarioId === "vf-pulseless-vt" || state.events.filter((x) => x.type === "cpr_resumed").length >= 2; }
/**
 * How much of the oxygen deficit the oxygen being delivered closes. It depends on how much oxygen reaches the lungs
 * (device and flow) and, a little, on whether the patient is moving air: a patient who is hardly breathing takes in less
 * of even the best oxygen. Recomputed whenever the device or the breathing changes, so saturation HOLDS while care is in place.
 */
function refreshOxygenBoost(state: AdultAclsState) {
  const h = state.patient.hidden;
  const fio2 = adultAclsDeliveredFio2(state.environment.oxygen);
  if (!state.environment.oxygen) { h.oxygenBoost = 0; return; }
  const gain = clamp(((fio2 - 0.21) / 0.79) * 1.1);
  // A patient who is not breathing takes nothing in through a mask: only breaths from a bag-mask reach the lungs.
  const airMoving = state.environment.oxygen.device !== "bag_mask" && h.ventilation < 0.2 ? 0.2 : 0.85 + 0.15 * Math.min(1, h.ventilation / 0.55);
  h.oxygenBoost = clamp(gain * airMoving);
  if (state.environment.oxygen.titrated) {
    // Turned down to sit inside the 90 to 98% window: never raises the boost, only lowers it.
    const ox = h.oxygenation;
    const wanted = ox >= 0.999 ? 0 : ((96 - 45 + h.oxygenDebt * 0.06) / 54 - ox) / (1 - ox);
    h.oxygenBoost = clamp(Math.min(h.oxygenBoost, Math.max(0, wanted)));
  }
}
export function advanceAdultAclsSimulation(state: AdultAclsState, seconds: number): AdultAclsState {
  if (seconds <= 0 || state.patient.phase === "ended") return state;
  const next = structuredClone(state);
  next.elapsedSeconds = Number((state.elapsedSeconds + seconds).toFixed(2));
  const h = next.patient.hidden;
  const arrested = next.patient.phase === "cardiac_arrest";
  // The oxygen debt built up during the arrest is paid back once oxygen is really going in. Without this, the best possible care could never reach the target saturation.
  const oxygenGoingIn = !!next.environment.oxygen && !arrested && (next.environment.oxygen.device === "bag_mask" ? next.environment.airway ? next.environment.airway.inTrachea : true : h.ventilation >= 0.4);
  h.oxygenDebt = oxygenGoingIn
    ? clamp(h.oxygenDebt - seconds * 0.8, 0, 100)
    : clamp(h.oxygenDebt + seconds * (next.environment.ventilationAvailable && next.patient.breathing !== "apnoeic" ? 0.08 : 0.42), 0, 100);
  h.metabolicDebt = clamp(h.metabolicDebt + seconds * (arrested ? (next.environment.cprActive ? 0.06 : 0.25) : 0.35), 0, 100);
  if (!next.environment.cprActive && arrested) h.coronaryPerfusion = clamp(h.coronaryPerfusion - seconds * 0.01);
  // Delay costs, but slowly enough for a learner still finding their way around: about three times gentler than the original rate.
  if (h.causeLoad > 0.3 && !next.environment.cprActive) h.cardiacOutput = clamp(h.cardiacOutput - seconds * (next.patient.phase === "post_rosc" ? 0.001 : ADULT_ACLS_DETERIORATION_PER_SECOND));
  // Poor ventilation lets oxygen saturation slide a little with every action, so a hypoxic patient is seen to worsen before arresting.
  if (!arrested && h.ventilation < 0.55 && h.oxygenation > 0.15) h.oxygenation = clamp(h.oxygenation - seconds * ADULT_ACLS_DESATURATION_PER_SECOND);
  refreshOxygenBoost(next);
  const wasArrested = next.patient.phase === "cardiac_arrest";
  if (next.patient.phase !== "cardiac_arrest" && h.cardiacOutput < 0.2) next.patient = { ...next.patient, phase: "cardiac_arrest", rhythm: next.patient.rhythm === "ventricular_tachycardia" ? "ventricular_tachycardia" : "pulseless_electrical_activity", pulse: "absent", mentalStatus: "unresponsive" };
  if (next.patient.phase === "post_rosc" && h.cardiacOutput < 0.25) next.patient = { ...next.patient, phase: "cardiac_arrest", rhythm: "ventricular_fibrillation", pulse: "absent", mentalStatus: "unresponsive" };
  // A patient who arrests during the case (untreated bradycardia, hypoxia, ...) must be resuscitable by the same arrest care; the starting chance of recovery was set for a perfusing patient.
  if (!wasArrested && next.patient.phase === "cardiac_arrest") { h.probabilityOfRosc = Math.max(h.probabilityOfRosc, 0.3); h.metabolicDebt = Math.min(h.metabolicDebt, 55); /* a learner who has just seen the patient arrest always gets time to run the code */ }
  if (next.patient.phase === "cardiac_arrest" && h.metabolicDebt >= 100) {
    next.patient = { ...next.patient, phase: "failed", pulse: "absent", mentalStatus: "unresponsive", trajectory: "deteriorating" };
  }
  const acsStalled = next.scenarioId === "acs-to-vf"
    && next.patient.phase !== "cardiac_arrest" && next.patient.phase !== "failed" && next.patient.phase !== "ended"
    && next.elapsedSeconds >= ADULT_ACLS_ACS_ESCALATION_SECONDS
    && !next.events.some((event) => event.type === "reperfusion" || event.type === "acs_escalation");
  if (acsStalled) {
    next.patient = { ...structuredClone(getAdultAclsScenario("vf-pulseless-vt").initial), phase: "cardiac_arrest" };
    next.events = [...next.events, { timestamp: next.elapsedSeconds, type: "acs_escalation", code: "acs_escalation", codes: ["acs_escalation"], judgement: "critical", description: "Untreated acute coronary syndrome progressed to ventricular fibrillation arrest", neutralText: neutralTextFor("acs_escalation", "acs_escalation"), correct: false, consequence: "Reperfusion was not activated in time" }];
  }
  const wctStalled = next.scenarioId === "stable-wide-complex-tachycardia"
    && next.patient.phase === "stable" && next.patient.rhythm === "ventricular_tachycardia"
    && next.elapsedSeconds >= ADULT_ACLS_WCT_DETERIORATION_SECONDS
    && !next.events.some((event) => event.type === "wct_destabilised");
  if (wctStalled) {
    next.patient = structuredClone(getAdultAclsScenario("unstable-tachycardia").initial);
    next.events = [...next.events, { timestamp: next.elapsedSeconds, type: "wct_destabilised", code: "wct_destabilised", codes: ["wct_destabilised"], judgement: "critical", description: "Untreated wide-complex tachycardia became haemodynamically unstable (hypotension, altered mental status)", neutralText: neutralTextFor("wct_destabilised", "wct_destabilised"), correct: false, consequence: "Synchronized cardioversion is now indicated" }];
  }
  next.patient = derivePatient(next.patient);
  const alerted = announceVitalChanges(next);
  if (next.patient.phase === "failed") return addEvent(alerted, "patient_death", "patient_death", "critical", "Patient died after untreated cardiac arrest; debrief remains available", "Scenario failed");
  return addEvent(alerted, "time_advanced", "time_advanced", "ok", `${seconds} seconds elapsed`);
}

/**
 * The team calls out each meaningful change in saturation, blood pressure and responsiveness, with the number it came from,
 * so a collapse is never sudden: the learner is told what is happening while there is still time to act.
 * Alerts are recorded as events (server-authoritative) but are not actions and never score.
 */
function announceVitalChanges(state: AdultAclsState): AdultAclsState {
  const p = state.patient;
  if (p.phase === "cardiac_arrest" || p.phase === "failed" || p.phase === "ended") return state;
  // Baseline is what the monitor really shows at the start (derived from physiology), not the scenario blurb.
  const initial = derivePatient(structuredClone(getAdultAclsScenario(state.scenarioId).initial));
  const last = (kind: string, fallback: number) => {
    for (let i = state.events.length - 1; i >= 0; i--) { const e = state.events[i]; if (e.type === "deterioration_alert" && e.code.startsWith(`alert.${kind}.`)) return Number(e.code.split(".")[2]); }
    return fallback;
  };
  const say: { code: string; text: string }[] = [];
  const spo2Was = last("spo2", initial.spo2);
  // A fact, not an instruction: what the nurse can see at the chest while the number falls.
  const chest = p.breathing === "apnoeic" ? " The chest is not moving." : p.breathing === "hypoventilating" ? ` The breathing is shallow, only about ${p.respiratoryRate} a minute.` : "";
  if (p.spo2 <= spo2Was - 3 && p.spo2 < 93) say.push({ code: `alert.spo2.${p.spo2}`, text: p.spo2 < 80 ? `Nurse: “Sats are down to ${p.spo2}%, from ${spo2Was}%. This is dangerous.${chest} If it keeps falling the patient will arrest.”` : `Nurse: “Sats are now ${p.spo2}%, down from ${spo2Was}%.${chest}”` });
  else if (p.spo2 >= spo2Was + 4) say.push({ code: `alert.spo2.${p.spo2}`, text: `Nurse: “Sats are coming up: ${p.spo2}%, from ${spo2Was}%.”` });
  const bpWas = last("bp", initial.systolicBp);
  if (p.systolicBp <= bpWas - 6 && p.systolicBp < 100) say.push({ code: `alert.bp.${p.systolicBp}`, text: p.systolicBp < 65 ? `Nurse: “Pressure has dropped to ${p.systolicBp}/${p.diastolicBp}, from ${bpWas} systolic. The patient is greying out and may arrest at any moment.”` : `Nurse: “Pressure is now ${p.systolicBp}/${p.diastolicBp}, down from ${bpWas} systolic.”` });
  else if (p.systolicBp >= bpWas + 8) say.push({ code: `alert.bp.${p.systolicBp}`, text: `Nurse: “Pressure is improving: ${p.systolicBp}/${p.diastolicBp}, from ${bpWas} systolic.”` });
  // A learner at the top of the treatment ladder with the number still wrong must never be left stuck: the team names what to look for, without giving the answer.
  const ox = state.environment.oxygen;
  if (p.spo2 < 92 && ox && ox.flowLpm >= 15 && (ox.device === "bag_mask" || ox.device === "non_rebreather") && !state.events.some((e) => e.code === "alert.maxoxygen.1")) {
    // Someone who is not breathing cannot draw oxygen in from a mask: say what the team can see, not a list of equipment faults.
    const notBreathing = p.breathing === "apnoeic" && ox.device !== "bag_mask";
    say.push({ code: "alert.maxoxygen.1", text: notBreathing
      ? `Nurse: “Sats are still ${p.spo2}% on 15 litres, and I can't see the chest moving by itself. Is the mask really doing anything?”`
      : `Nurse: “Sats are still ${p.spo2}% on 15 litres. The oxygen is at its maximum, so something is stopping it getting in. Is the tube or mask where it should be? Is anything blocking the airway? Is air going in on both sides? Is the equipment working? Is the bag being squeezed too fast or too slowly?”` });
  }
  const pf = state.environment.perfusion;
  if (p.systolicBp < 90 && pf && (pf.fluidMl ?? 0) >= 1000 && (pf.noradrenalineMcgKgMin ?? 0) >= 0.1 && !state.events.some((e) => e.code === "alert.maxbp.1"))
    say.push({ code: "alert.maxbp.1", text: `Nurse: “Pressure is still ${p.systolicBp}/${p.diastolicBp} after ${pf.fluidMl} mL and noradrenaline. More fluid and drug is not working, so what is still wrong? Is something in the chest or around the heart stopping the blood returning, is there bleeding, is the rhythm the problem, is the infusion running?”` });
  const order = ["alert", "confused", "altered", "unresponsive"];
  const mentalWas = state.events.filter((e) => e.type === "deterioration_alert" && e.code.startsWith("alert.mental.")).map((e) => e.code.split(".")[2]).at(-1) ?? initial.mentalStatus;
  if (order.indexOf(p.mentalStatus) > order.indexOf(mentalWas) && order.indexOf(p.mentalStatus) >= 0 && order.indexOf(mentalWas) >= 0) say.push({ code: `alert.mental.${p.mentalStatus}`, text: p.mentalStatus === "unresponsive" ? "Nurse: “The patient has stopped responding to me.”" : "Nurse: “The patient is getting drowsier and less responsive.”" });
  if (p.hidden.cardiacOutput < 0.3 && !state.events.some((e) => e.code === "alert.prearrest.1")) say.push({ code: "alert.prearrest.1", text: "Nurse: “I can barely feel a pulse and the patient is grey and clammy. I think they are about to arrest. We need to act now.”" });
  if (!say.length) return state;
  return { ...state, events: [...state.events, ...say.map((a) => ({ timestamp: state.elapsedSeconds, type: "deterioration_alert", code: a.code, codes: [a.code], judgement: "ok" as const, description: a.text, neutralText: a.text, correct: false, consequence: undefined }))] };
}

export function canEndAdultAclsSimulation(state: AdultAclsState): boolean {
  return state.patient.phase === "stable" || state.patient.phase === "post_rosc" || (state.patient.phase === "unstable" && hasSafeEndState(state)) || state.patient.phase === "ended" || state.patient.phase === "failed";
}

function describeCommand(c: AdultAclsCommand): string {
  const o = c as Record<string, unknown>;
  const bits = Object.entries(o).filter(([k, v]) => k !== "type" && v !== undefined).map(([k, v]) => `${k}=${Array.isArray(v) ? v.join("+") : String(v)}`);
  return bits.length ? `${c.type} (${bits.join(", ")})` : c.type;
}
export function reduceAdultAclsSimulation(state: AdultAclsState, command: AdultAclsCommand): AdultAclsState {
  const out = reduceAdultAclsCore(state, command);
  if (out.events.length === state.events.length) return out;
  const pressed = describeCommand(command);
  const events = out.events.map((e, i) => i >= state.events.length && !e.pressed && e.type !== "time_advanced" && e.type !== "deterioration_alert" ? { ...e, pressed } : e);
  return { ...out, events };
}
function reduceAdultAclsCore(state: AdultAclsState, command: AdultAclsCommand): AdultAclsState {
  const actionAdvanceSeconds = command.type === "end_rehearsal" ? 0 : command.type === "give_oxygen" || command.type === "assist_ventilation" ? 1 : command.type === "assess" || command.type === "reassess" || command.type === "adjust_pacer" || command.type === "check_pacer" ? 1 : 3;
  let next = advanceAdultAclsSimulation(state, actionAdvanceSeconds);
  const p = next.patient;
  switch (command.type) {
    case "assess":
      if (command.target === "etco2" && !next.environment.capnography) return notDone(next, "There is no capnography on yet. It is read through the airway device, so place an advanced airway and attach waveform capnography first.");
      next = { ...next, observations: { ...next.observations, [command.target]: command.target === "blood_pressure" ? p.systolicBp : command.target === "spo2" ? p.spo2 : command.target === "heart_rate" ? p.heartRate : command.target === "etco2" ? (() => { const r = adultAclsEtco2(next); return r ? `${r.mmHg} mmHg: ${r.text}` : "not attached"; })() : getAdultAclsCurrentCue(next, command.target) }, competencies: { ...next.competencies, recognition: Math.min(100, next.competencies.recognition + 8) } };
      const isCauseAssessment = ["breath_sounds", "trachea", "neck_veins", "bleeding", "airway_history"].includes(command.target);
      return addEvent(next, isCauseAssessment ? "cause_assessment" : "assessment", `${isCauseAssessment ? "cause_assessment" : "assessment"}.${command.target}`, "ok", `Observed ${command.target}: ${String((next.observations as Record<string, string | number>)[command.target])}`);
    case "reassess":
      if (p.phase === "cardiac_arrest" && next.environment.cprActive && next.events.some((event) => event.type === "assessment" && event.code === "assessment.rhythm") && next.events.some((event) => event.type === "medication") && (!causeNeedsTreatment(next.scenarioId) || next.events.some((event) => event.type === "cause_treatment"))) {
        const roscProbability = clamp(next.patient.hidden.probabilityOfRosc);
        const replaySeed = next.scenarioId === "pea" ? 0.12 : next.scenarioId === "asystole" ? 0.18 : 0.24;
        if (roscProbability < replaySeed || !cyclesDone(next)) return addEvent(next, "reassessment", "reassessment", "ok", "Organised electrical activity remains without a pulse; continue CPR and reassess the cause", "No ROSC on this reassessment");
        next.patient = { ...next.patient, phase: "rosc", rhythm: "sinus_rhythm", pulse: "reduced", mentalStatus: "altered", trajectory: "rosc" }; next.observations = {}; // readings taken during the arrest (pulse absent, BP 0) no longer apply
        applyRoscStart(next);
        next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.3);
        next.patient = derivePatient(next.patient);
        return addEvent({ ...next, competencies: { ...next.competencies, reassessment: Math.min(100, next.competencies.reassessment + 10) } }, "rosc", "rosc", "ok", "Reassessment confirms organised rhythm and a pulse after arrest treatment");
      }
      {
        // One check reads everything the learner can see at the bedside together, so a response is never five separate taps.
        const seen = next.observations as Record<string, unknown>;
        const monitored = seen.rhythm !== undefined;
        const fresh: Record<string, unknown> = { breathing: getAdultAclsCurrentCue(next, "breathing"), mental_status: getAdultAclsCurrentCue(next, "mental_status"), pulse: getAdultAclsCurrentCue(next, "pulse") };
        if (monitored || seen.spo2 !== undefined) fresh.spo2 = p.spo2;
        if (monitored || seen.blood_pressure !== undefined) fresh.blood_pressure = p.systolicBp;
        if (monitored || seen.heart_rate !== undefined) fresh.heart_rate = p.heartRate;
        next = { ...next, observations: { ...next.observations, ...fresh } };
      }
      return addEvent({ ...next, competencies: { ...next.competencies, reassessment: Math.min(100, next.competencies.reassessment + 10) } }, "reassessment", "reassessment", "ok", "Reassessed rhythm, pulse, pressure, breathing, and mental status");
    case "give_oxygen": {
      if (p.phase === "cardiac_arrest") return notDone(next, "A patient who is not breathing cannot use a mask. Oxygen goes in through the bag-mask with your breaths: ventilate instead.");
      const device: AdultAclsOxygenDevice = command.device && command.device in ADULT_ACLS_OXYGEN_DEVICES ? command.device : "non_rebreather";
      const info = ADULT_ACLS_OXYGEN_DEVICES[device];
      const flowLpm = info.flows.includes(Number(command.flowLpm)) ? Number(command.flowLpm) : info.flows[info.flows.length - 1];
      const now = next.environment.oxygen;
      if (now?.device === "bag_mask") return notDone(next, "Oxygen is already going in through the bag-mask at 15 litres a minute, and your breaths are what is ventilating the patient. A mask would deliver less.");
      if (now && now.device === device && now.flowLpm === flowLpm) return notDone(next, `Already on ${describeAdultAclsOxygen(now)}. Pressing it again changes nothing. Look at the saturation. If it is still low, turn the flow up or change to a device that delivers more.`);
      next.environment.oxygen = { device, flowLpm };
      refreshOxygenBoost(next);
      next.patient = derivePatient(next.patient);
      return addEvent({ ...next, competencies: { ...next.competencies, interventionSelection: next.competencies.interventionSelection + 4 } }, "oxygen", "oxygen", "ok", `Oxygen started: ${describeAdultAclsOxygen({ device, flowLpm })} (about ${Math.round(adultAclsDeliveredFio2({ device, flowLpm }) * 100)}% oxygen delivered); the saturation is read again by assessing it`);
    }
    case "reduce_oxygen": {
      if (!(p.phase === "post_rosc" || p.phase === "rosc")) return notDone(next, "Oxygen is only turned down after the pulse has returned.");
      if (!next.environment.oxygen) return notDone(next, "There is no oxygen running yet.");
      if (next.environment.oxygen.titrated) return notDone(next, "The oxygen has already been turned down. Check the saturation.");
      if (p.spo2 <= 98) return notDone(next, `The saturation is ${p.spo2}%, inside the 90 to 98% window. There is nothing to turn down.`);
      next.environment.oxygen = { ...next.environment.oxygen, titrated: true };
      refreshOxygenBoost(next);
      next.patient = derivePatient(next.patient);
      return addEvent({ ...next, competencies: { ...next.competencies, interventionSelection: next.competencies.interventionSelection + 3 } }, "oxygen", "oxygen.titrated", "ok", "The oxygen is turned down to keep the saturation inside the 90 to 98% window; check it again by assessing the saturation");
    }
    case "assist_ventilation": {
      if (p.phase === "cardiac_arrest" && next.environment.cprActive && !next.environment.airway) {
        const ratio: AdultAclsCompressionRatio = command.ratio && ADULT_ACLS_COMPRESSION_RATIOS.includes(command.ratio) ? command.ratio : "30:2";
        const wasR = next.environment.ventilationSupport;
        if (wasR?.ratio === ratio) return notDone(next, `Already giving breaths in the ${ratio === "continuous" ? "continuous" : ratio} pattern. Keep going and watch the chest rise.`);
        next.patient.hidden.ventilation = clamp(Math.max(wasR ? 0 : next.patient.hidden.ventilation, ratio === "30:2" ? 0.8 : ratio === "15:2" ? 0.75 : 0.4));
        next.environment.ventilationSupport = { ratePerMin: 10, ratio };
        next.environment.oxygen = { device: "bag_mask", flowLpm: 15 };
        refreshOxygenBoost(next);
        next.patient = derivePatient(next.patient);
        let outR = next;
        if (!next.events.some((event) => event.type === "oxygen")) outR = addEvent(outR, "oxygen", "oxygen", "ok", "Oxygen is running through the bag-mask at 15 litres a minute");
        const sayR = ratio === "30:2" ? "Bag-mask breaths given after every 30 compressions: two breaths, each over about a second, watching the chest rise"
          : ratio === "15:2" ? "Breaths given after every 15 compressions: that is the child ratio. In an adult it is 30 compressions to 2 breaths, because every extra pause costs perfusion"
          : "Compressions are going without pauses and breaths are being squeezed in over them: without an advanced airway the breaths do not go in properly. Use 30 compressions to 2 breaths until an airway is in";
        return addEvent(outR, "ventilation", "ventilation", ratio === "30:2" ? "ok" : "poor_choice", sayR);
      }
      const rate = ADULT_ACLS_BAG_RATES.includes(Number(command.ratePerMin)) ? Number(command.ratePerMin) : 10;
      const was = next.environment.ventilationSupport;
      if (was && !was.ratio && was.ratePerMin === rate) return notDone(next, `Already bagging at ${rate} breaths a minute. Check the chest rise and the saturation. Change the rate only if it is wrong.`);
      const tubeOut = !!next.environment.airway && !next.environment.airway.inTrachea;
      const target = tubeOut ? 0.08 : rate === 10 ? 0.8 : rate === 6 ? 0.5 : 0.82;
      next.patient.hidden.ventilation = clamp(tubeOut ? target : Math.max(was ? 0 : next.patient.hidden.ventilation, target));
      next.environment.ventilationAvailable = true;
      next.environment.ventilationSupport = { ratePerMin: rate };
      const bagWasOn = next.environment.oxygen?.device === "bag_mask";
      const hadOxygenEvent = next.events.some((event) => event.type === "oxygen");
      next.environment.oxygen = { device: "bag_mask", flowLpm: 15 };
      if (rate === 20 && !(was && was.ratePerMin === 20)) next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput - 0.05);
      refreshOxygenBoost(next);
      next.patient = derivePatient(next.patient);
      let out = next;
      // Oxygen reaches the patient through the bag-mask, so that counts as giving oxygen.
      if (!hadOxygenEvent && !bagWasOn) out = addEvent(out, "oxygen", "oxygen", "ok", "Oxygen is running through the bag-mask at 15 litres a minute");
      const say = rate === 10 ? "Bag-mask breaths given, one every 6 seconds (10 a minute); reassess the chest rise and the saturation"
        : rate === 6 ? "Bag-mask breaths given, one every 10 seconds (6 a minute): too slow to fully ventilate an adult; reassess the chest rise"
        : "Bag-mask breaths given, one every 3 seconds (20 a minute): too fast, breaths stack and the blood pressure can fall; reassess";
      return addEvent(out, "ventilation", "ventilation", rate === 10 ? "ok" : "poor_choice", say);
    }
    case "support_perfusion": {
      if (p.phase !== "post_rosc" && p.phase !== "unstable") return notDone(next, "Perfusion support is not indicated in the current state");
      const h = next.patient.hidden;
      const was = next.environment.perfusion ?? { fluidMl: 0, noradrenalineMcgKgMin: 0 };
      if (command.method === "vasopressor") {
        const dose = ADULT_ACLS_NORADRENALINE_DOSES.includes(Number(command.doseMcgKgMin)) ? Number(command.doseMcgKgMin) : 0.1;
        if (was.noradrenalineMcgKgMin === dose) return notDone(next, `Noradrenaline is already running at ${dose} mcg/kg/min. Look at the blood pressure. If it is still low, increase the dose or give fluid; if it is high, reduce it.`);
        const effect = (d: number) => Math.min(0.5, d * 1.6);
        const delta = effect(dose) - effect(was.noradrenalineMcgKgMin);
        h.vascularTone = clamp(h.vascularTone + delta);
        h.cardiacOutput = clamp(h.cardiacOutput + delta * (h.circulatingVolume < 0.7 ? 0.4 : 0.8));
        h.cerebralPerfusion = clamp(h.cerebralPerfusion + delta * 0.9);
        next.environment.perfusion = { ...was, noradrenalineMcgKgMin: dose };
        next.patient = derivePatient(next.patient);
        return addEvent(next, "perfusion_support", "perfusion_support", "ok", `Noradrenaline infusion ${was.noradrenalineMcgKgMin === 0 ? "started" : dose > was.noradrenalineMcgKgMin ? "increased" : "reduced"} to ${dose} mcg/kg/min; reassess blood pressure, pulse and mental status`);
      }
      const ml = ADULT_ACLS_FLUID_BOLUSES_ML.includes(Number(command.volumeMl)) ? Number(command.volumeMl) : 500;
      const share = ml / 500;
      const empty = h.circulatingVolume < 0.9;
      h.cardiacOutput = clamp(h.cardiacOutput + share * (empty ? 0.1 : 0.03));
      h.cerebralPerfusion = clamp(h.cerebralPerfusion + share * (empty ? 0.1 : 0.03));
      h.circulatingVolume = clamp(h.circulatingVolume + share * 0.07);
      const totalMl = was.fluidMl + ml;
      // Past about 2 litres the lungs start to flood: the saturation pays for it.
      if (totalMl > 2000) h.oxygenation = clamp(h.oxygenation - 0.04 * share);
      next.environment.perfusion = { ...was, fluidMl: totalMl };
      next.patient = derivePatient(next.patient);
      return addEvent(next, "perfusion_support", "perfusion_support", "ok", `Fluid bolus of ${ml} mL given (${totalMl} mL so far); reassess blood pressure, pulse and mental status${totalMl > 2000 ? ". Over 2 litres is a lot: watch the chest and the saturation" : ""}`);
    }
    case "start_cpr":
      if (p.phase !== "cardiac_arrest") return fail(next, "CPR started without cardiac arrest; reassess the patient state");
      if (next.environment.cprActive) return addEvent(next, "repeated_action", "repeated_action", "poor_choice", "CPR is already active; repeated command did not add perfusion credit");
      next.environment.cprActive = true;
      next.patient.hidden.coronaryPerfusion = clamp(next.patient.hidden.coronaryPerfusion + 0.22);
      next.patient.hidden.cerebralPerfusion = clamp(next.patient.hidden.cerebralPerfusion + 0.12);
      return addEvent(next, "cpr", "cpr", "ok", "CPR started; perfusion is supported but not normal");
    case "resume_cpr":
      // Hands back on the chest straight after a rhythm check or a shock. Optional: it is never required for the score, it only makes the cycle visible.
      if (p.phase !== "cardiac_arrest") return notDone(next, "There is no arrest to resume compressions for.");
      next.environment.cprActive = true;
      return addEvent(next, "cpr_resumed", "cpr.resumed", "ok", "Compressions resume straight away after the check");
    case "defibrillate":
      if (p.rhythm === "polymorphic_vt" && p.phase !== "cardiac_arrest") {
        // Unstable polymorphic VT (AHA 2025): unsynchronized, high-energy shock. The device cannot synchronise to a rhythm whose complexes keep changing.
        if (!hasRhythmAssessment(next)) return notDone(next, "Look at the rhythm first.");
        if (typeof command.joules === "number" && command.joules < ADULT_ACLS_SHOCK_MIN_J) return notDone(next, `${command.joules} J is too low. Polymorphic VT with a collapse gets the same energy as a cardiac arrest shock: the manufacturer's biphasic dose (usually 120 to 200 J), or the maximum if you do not know it.`);
        next.patient = { ...next.patient, rhythm: "sinus_rhythm", heartRate: 96 };
        next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.3); next.patient.hidden.coronaryPerfusion = clamp(next.patient.hidden.coronaryPerfusion + 0.3); next.patient.hidden.cerebralPerfusion = clamp(next.patient.hidden.cerebralPerfusion + 0.3);
        next.patient.hidden.probabilityOfReArrest = 0.5;
        return withJoules(addEvent(next, "cardioversion", "cardioversion.delivered", "ok", "An unsynchronized high-energy shock is delivered. The twisting rhythm stops and a regular rhythm returns, but the cause is still there and it can start again."), command.joules);
      }
      if (p.phase !== "cardiac_arrest" || !["ventricular_fibrillation", "ventricular_tachycardia"].includes(p.rhythm)) return fail(next, "Defibrillation is not therapeutically indicated for this state");
      if (!next.events.some((event) => event.type === "assessment" && event.code === "assessment.rhythm") || !next.environment.cprActive) return notDone(next, "Confirm the shockable rhythm and start CPR before defibrillation");
      if (typeof command.joules === "number") {
        if (command.joules < ADULT_ACLS_SHOCK_MIN_J) return notDone(next, `${command.joules} J is too low. For a biphasic defibrillator use the manufacturer's dose (usually 120 to 200 J); if you do not know it, use the maximum.`);
        const lastJ = [...next.events].reverse().find((e) => e.type === "defibrillation" && typeof e.joules === "number")?.joules;
        if (typeof lastJ === "number" && command.joules < lastJ) return notDone(next, `The last shock was ${lastJ} J. Later shocks use the same energy or higher, not lower.`);
      }
      // Shockable algorithm (AHA): shock, resume CPR at once, epinephrine, shock again, antiarrhythmic, shock. The first VF case teaches the repeated cycle, so circulation cannot return on the first or second shock, and not before epinephrine has been given.
      const priorShocks = next.events.filter((event) => event.type === "defibrillation").length;
      const epinephrineGiven = next.events.some((event) => event.code === "medication.epinephrine");
      const antiarrhythmicDoses = next.events.filter((event) => event.code === "medication.antiarrhythmic_effect" || event.code === "medication.antiarrhythmic_second_dose").length;
      // Full shockable algorithm: shock, epinephrine, shock, antiarrhythmic, shock, second antiarrhythmic dose, shock. Circulation can return only after the whole sequence.
      const sequenceMet = next.scenarioId !== "vf-pulseless-vt" || (priorShocks >= 3 && epinephrineGiven && antiarrhythmicDoses >= 2);
      next.environment.cprActive = false;
      if (sequenceMet && next.patient.hidden.probabilityOfRosc >= 0.3 && next.patient.hidden.coronaryPerfusion >= 0.2) { next.patient = { ...next.patient, phase: "rosc", rhythm: "sinus_rhythm", pulse: "reduced", mentalStatus: "altered" }; next.observations = {}; applyRoscStart(next); next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.35); { const d = derivePatient(next.patient); next.patient = { ...next.patient, spo2: d.spo2, systolicBp: d.systolicBp, diastolicBp: d.diastolicBp, respiratoryRate: d.respiratoryRate }; } return withJoules(addEvent(next, "defibrillation", "defibrillation", "ok", "Shock delivered; organised rhythm and pulse require reassessment"), command.joules); }
      next.patient.hidden.probabilityOfRosc = clamp(next.patient.hidden.probabilityOfRosc + 0.08);
      next.environment.cprActive = true; // compressions resume immediately after the shock
      return withJoules(addEvent(next, "defibrillation", "defibrillation", "ok", "Shock delivered; rhythm remains shockable pending reassessment"), command.joules);
    case "synchronized_cardioversion":
      if (p.phase === "cardiac_arrest" || p.pulse === "absent") return fail(next, "Synchronized cardioversion requires a pulse, appropriate rhythm, and synchronization");
      if (p.rhythm === "polymorphic_vt") return notDone(next, "The device cannot lock onto a rhythm whose complexes keep changing shape, and a synchronized shock may not fire at all. A collapsed patient in polymorphic VT gets an unsynchronized high-energy shock.");
      if (!next.environment.synchronized) return notDone(next, "The defibrillator is not in synchronized mode yet. Prepare synchronized cardioversion first.");
      if (typeof command.joules === "number" && ADULT_ACLS_CARDIOVERSION_FIRST_J[p.rhythm] !== undefined) {
        const first = ADULT_ACLS_CARDIOVERSION_FIRST_J[p.rhythm];
        const name = ({ supraventricular_tachycardia: "a regular narrow-complex tachycardia", atrial_fibrillation: "atrial fibrillation", atrial_flutter: "atrial flutter", ventricular_tachycardia: "monomorphic ventricular tachycardia" } as Record<string, string>)[p.rhythm];
        if (command.joules < first) return notDone(next, `${command.joules} J is below the recommended first shock for ${name}: ${first} J. Use the device's own recommended energy; if you do not know it, use the maximum.`);
      }
      if (["supraventricular_tachycardia", "atrial_fibrillation", "atrial_flutter", "ventricular_tachycardia"].includes(p.rhythm)) { next.patient = { ...next.patient, rhythm: "sinus_rhythm", heartRate: 92 }; next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.22); next.patient.hidden.cerebralPerfusion = clamp(next.patient.hidden.cerebralPerfusion + 0.28); const stableWideCardioversion = next.scenarioId === "stable-wide-complex-tachycardia" && p.phase === "stable"; return addEvent(next, "cardioversion", stableWideCardioversion ? "cardioversion.poor_choice" : "cardioversion.delivered", stableWideCardioversion ? "poor_choice" : "ok", stableWideCardioversion ? "Synchronized cardioversion delivered to a stable patient; this is a poor choice because an antiarrhythmic infusion is preferred and cardioversion needs sedation. Reassess rhythm and perfusion" : `Synchronized cardioversion delivered${p.mentalStatus === "unresponsive" ? "" : next.events.some((e) => e.type === "sedation") ? " after a small dose of sedation" : ". The patient was awake and had no analgesia or sedation: a shock hurts, so when it does not delay the shock and the pressure allows, a small dose first makes it bearable"}; reassess rhythm and perfusion`); }
      return fail(next, "Rhythm is not an appropriate synchronized-cardioversion target");
    case "pace": {
      if (!hasRhythmAssessment(next)) return notDone(next, "Assess the rhythm before pacing");
      if (p.phase === "cardiac_arrest") return fail(next, "Pacing is not valid for the current state");
      if (!next.environment.pacingAvailable) return notDone(next, "No pacing pads or pacer are available in this scenario. Choose another way to raise the heart rate.");
      if (!["sinus_bradycardia", "complete_heart_block"].includes(p.rhythm) && !next.environment.pacer) return notDone(next, p.rhythm === "sinus_rhythm" ? "The heart rate has already recovered, so pacing is not needed now. Reassess the patient." : "Pacing is for bradycardia and heart block; it does not apply to this rhythm.");
      if (next.environment.pacer) return notDone(next, `The pacer is already running (${next.environment.pacer.rate} a minute, ${next.environment.pacer.currentMa} mA). Check for capture, and turn the current up if there is none.`);
      const rate = ADULT_ACLS_PACER_RATES.includes(Number(command.rate)) ? Number(command.rate) : 70;
      const thr = pacerThresholds(next.scenarioId, next.events.some((e) => e.type === "calcium"));
      next.environment.pacer = { rate, currentMa: ADULT_ACLS_PACER_START_MA, electricalMa: thr.electrical, mechanicalMa: thr.mechanical, baseRate: p.heartRate };
      return addEvent(next, "pacing", "pacing", "ok", `Pacing pads on and the pacer started at ${rate} a minute with ${ADULT_ACLS_PACER_START_MA} mA. Nothing is certain yet: look for a wide QRS after every spike (electrical capture) and a pulse with every paced beat (mechanical capture), and turn the current up until both are there`);
    }
    case "give_sedation": {
      if (p.mentalStatus === "unresponsive") return notDone(next, "The patient is unresponsive, so there is nothing to sedate or to take pain from.");
      if (next.events.some((e) => e.code === `sedation.${command.drug}`)) return notDone(next, "That has already been given. Give a second dose only if the patient is still in pain, and check the pressure first.");
      const analgesia = command.drug === "analgesia";
      return addEvent({ ...next, competencies: { ...next.competencies, teamPerformance: Math.min(100, next.competencies.teamPerformance + 2) } }, "sedation", `sedation.${command.drug}`, "ok", analgesia ? "A small dose of fentanyl is given for the pain (25 to 50 micrograms, repeated if needed). It is quick and gentle on the blood pressure" : `A small dose of midazolam is given to take the edge off (1 to 2 mg)${p.systolicBp < 90 ? ". The pressure is low, so keep the dose small and watch it: sedatives can drop it further" : ""}`);
    }
    case "give_magnesium": {
      if (!["polymorphic_vt", "sinus_rhythm"].includes(p.rhythm) || next.scenarioId !== "torsades-unstable") return notDone(next, "Magnesium is for torsades de pointes (polymorphic VT with a long QT). It is not indicated here.");
      if (next.events.some((e) => e.type === "magnesium")) return notDone(next, "Magnesium has already been given.");
      next.patient.hidden.probabilityOfReArrest = 0.05; next.patient.hidden.causeLoad = clamp(next.patient.hidden.causeLoad - 0.4);
      return addEvent(next, "magnesium", "medication.magnesium", "ok", "The nurse gives 2 g of magnesium sulfate through the line over a few minutes. Torsades is much less likely to start again.");
    }
    case "give_naloxone": {
      if (next.scenarioId !== "opioid-overdose") return notDone(next, "Naloxone reverses opioids. There is no sign of an opioid problem here.");
      if (next.events.some((e) => e.type === "naloxone")) return notDone(next, "Naloxone has already been given. Keep breathing for the patient until they breathe well on their own.");
      next.patient.hidden.ventilation = clamp(next.patient.hidden.ventilation + 0.4); next.patient.hidden.oxygenation = clamp(next.patient.hidden.oxygenation + 0.1); next.patient.hidden.causeLoad = clamp(next.patient.hidden.causeLoad - 0.5);
      next.patient = { ...next.patient, mentalStatus: "confused" };
      return addEvent(next, "naloxone", "medication.naloxone", "ok", "The nurse gives naloxone (0.4 to 2 mg, into the muscle or the nose, or through the line). Over a minute or two the patient starts to breathe on their own and stirs. It can wear off before the opioid does, so keep watching.");
    }
    case "give_calcium": {
      if (!["pacing-failure"].includes(next.scenarioId)) return notDone(next, "Calcium is not indicated here: there is nothing pointing to high potassium.");
      if (next.events.some((e) => e.type === "calcium")) return notDone(next, "Calcium has already been given. Reassess the rhythm and the pulse.");
      next.patient.hidden.causeLoad = clamp(next.patient.hidden.causeLoad - 0.45);
      next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.12);
      if (next.environment.pacer) { const t = pacerThresholds(next.scenarioId, true); next.environment.pacer.electricalMa = t.electrical; next.environment.pacer.mechanicalMa = t.mechanical; applyPacerEffect(next); }
      return addEvent(next, "calcium", "calcium.given", "ok", "Calcium is given into the line to protect the heart from the high potassium (the potassium is then shifted with insulin and glucose, and removed). The heart responds to the pacer more easily now. Reassess");
    }
    case "adjust_pacer": {
      const pc = next.environment.pacer;
      if (!pc) return notDone(next, "The pacer is not on yet. Start pacing first.");
      const delta = Number(command.deltaMa) >= 0 ? ADULT_ACLS_PACER_STEP_MA : -ADULT_ACLS_PACER_STEP_MA;
      const target = Math.max(ADULT_ACLS_PACER_STEP_MA, Math.min(ADULT_ACLS_PACER_MAX_MA, pc.currentMa + delta));
      if (target === pc.currentMa) return notDone(next, delta > 0 ? "The pacer is already at its maximum output." : "The pacer cannot go lower than 10 mA.");
      pc.currentMa = target;
      applyPacerEffect(next);
      return addEvent(next, "pacing_adjusted", "pacing.adjusted", "ok", `The pacer output is ${delta > 0 ? "turned up" : "turned down"} to ${target} mA. Check for capture again`);
    }
    case "check_pacer": {
      const pc = next.environment.pacer;
      if (!pc) return notDone(next, "The pacer is not on yet, so there is no capture to check.");
      const elec = pc.currentMa >= pc.electricalMa;
      const mech = pc.currentMa >= pc.mechanicalMa;
      if (command.kind === "electrical") {
        return addEvent({ ...next, competencies: { ...next.competencies, recognition: Math.min(100, next.competencies.recognition + 3) } }, "pacing_check", elec ? "pacing.check.electrical.captured" : "pacing.check.electrical.none", "ok",
          elec ? `On the monitor every pacing spike is followed by a wide QRS, and the rate is ${pc.rate}: electrical capture. That is not yet proof the heart is pumping, so feel for a pulse` : `On the monitor the pacing spikes march across the screen at ${pc.rate} but no QRS follows them, and the heart's own rate is still ${pc.baseRate}: no electrical capture at ${pc.currentMa} mA. Turn the current up`);
      }
      if (!elec) return addEvent(next, "pacing_check", "pacing.check.mechanical.none", "ok", `There is no pulse with the paced beats at ${pc.currentMa} mA, and no capture on the monitor either. Turn the current up`);
      if (!mech && pc.mechanicalMa > ADULT_ACLS_PACER_MAX_MA && pc.currentMa >= ADULT_ACLS_PACER_MAX_MA) return addEvent(next, "pacing_failed", "pacing.check.mechanical.failed", "ok", `Even at the maximum output (${ADULT_ACLS_PACER_MAX_MA} mA) there is a wide QRS after every spike but no pulse at the groin and a flat pleth: electrical capture with no mechanical capture. More current will not fix this. Check the pads are well placed and in contact, then look for the cause (high potassium, acidosis, hypoxia, ischaemia), treat it, bridge the rate with an epinephrine or dopamine infusion, and call for expert help (transvenous pacing)`);
      if (!mech) return addEvent(next, "pacing_check", "pacing.check.mechanical.none", "ok", `The monitor shows wide QRS complexes at ${pc.rate}, but there is no pulse at the groin and the pleth trace is flat: electrical capture without mechanical capture, so the heart is not pumping yet. Turn the current up (the pulse in the neck cannot be trusted: the pacer makes the neck muscles twitch)`);
      const margin = pc.currentMa - pc.mechanicalMa;
      const seenElectrical = next.events.some((e) => e.code === "pacing.check.electrical.captured");
      const seenMechanical = next.events.some((e) => e.code === "pacing.check.mechanical.captured");
      if (margin >= ADULT_ACLS_PACER_MARGIN_MA && !seenMechanical) return addEvent(next, "pacing_check", "pacing.check.mechanical.captured.late", "ok", `A pulse is felt with every paced beat at ${pc.currentMa} mA, but you went past the level where capture first came without checking for a pulse there. Turn the current down 10 mA at a time and find where mechanical capture first appears; then set the output 10 mA above it`);
      if (margin >= ADULT_ACLS_PACER_MARGIN_MA && margin <= 2 * ADULT_ACLS_PACER_MARGIN_MA && seenElectrical) {
        return addEvent({ ...next, competencies: { ...next.competencies, interventionSelection: next.competencies.interventionSelection + 4 } }, "pacing_secured", "pacing.secured", "ok", `A pulse is felt at the groin with every paced beat and the pleth matches: mechanical capture. Electrical and mechanical capture are both confirmed at ${pc.currentMa} mA, ${margin} mA above the level where capture first came, so capture will not be lost if the threshold drifts`);
      }
      if (margin < ADULT_ACLS_PACER_MARGIN_MA) return addEvent(next, "pacing_check", "pacing.check.mechanical.captured", "ok", `A pulse is felt at the groin with every paced beat: mechanical capture at ${pc.currentMa} mA. But you are only just above the level where capture came, and the threshold can drift: turn the current up ${ADULT_ACLS_PACER_MARGIN_MA} mA above where capture first came, and check again${seenElectrical ? "" : ". Also confirm electrical capture on the monitor"}`);
      if (!seenElectrical) return addEvent(next, "pacing_check", "pacing.check.mechanical.captured", "ok", "A pulse is felt with every paced beat. Also confirm electrical capture on the monitor: spikes each followed by a wide QRS");
      return addEvent(next, "pacing_check", "pacing.check.mechanical.captured", "ok", `Capture is there at ${pc.currentMa} mA, but that is more than ${2 * ADULT_ACLS_PACER_MARGIN_MA} mA above the level where it first came. The extra current is painful and not needed: turn it back to ${ADULT_ACLS_PACER_MARGIN_MA} mA above the capture level`);
    }
    case "give_epinephrine":
      if (p.phase !== "cardiac_arrest") return fail(next, "Arrest medication used outside a validated arrest state");
      {
        const t = epinephrineTiming(next.events, next.elapsedSeconds);
        if (t.state === "too_soon") return notDone(next, `Epinephrine was given at ${mmss(t.lastAt!)}. It is repeated every 3 to 5 minutes, so the next dose is due from ${mmss(t.dueFrom!)}. Keep compressing and look at the rhythm at the next check.`);
      }
      next.patient.hidden.vascularTone = clamp(next.patient.hidden.vascularTone + 0.12);
      next.patient.hidden.coronaryPerfusion = clamp(next.patient.hidden.coronaryPerfusion + 0.1);
      return addEvent(next, "medication", "medication.epinephrine", "ok", "Protocol-governed epinephrine effect applied; ROSC is not automatic");
    case "give_antiarrhythmic":
      if (!["ventricular_fibrillation", "ventricular_tachycardia"].includes(p.rhythm)) return fail(next, "Antiarrhythmic is not validated for this rhythm state");
      if (next.scenarioId === "stable-wide-complex-tachycardia" && p.phase !== "cardiac_arrest") {
        if (!hasRhythmAssessment(next)) return notDone(next, "Assess the rhythm before giving an antiarrhythmic");
        if (p.phase === "unstable") return addEvent(next, "medication", "medication.antiarrhythmic_infusion", "poor_choice", "Antiarrhythmic infusion started in an unstable patient; this is a poor choice because instability needs synchronized cardioversion without delay.");
        next.patient = { ...next.patient, rhythm: "sinus_rhythm", heartRate: 86 };
        return addEvent(next, "medication", "medication.antiarrhythmic_infusion", "ok", "Antiarrhythmic infusion given for stable wide-complex tachycardia; rhythm response observed, reassess stability");
      }
      {
        const shocksGiven = next.events.filter((event) => event.type === "defibrillation").length;
        const dosesGiven = next.events.filter((event) => event.code === "medication.antiarrhythmic_effect" || event.code === "medication.antiarrhythmic_second_dose").length;
        if (p.phase !== "cardiac_arrest") return fail(next, "Antiarrhythmic is not validated for this rhythm state");
        if (dosesGiven >= 2) return notDone(next, "Both antiarrhythmic doses have been given (amiodarone 300 mg then 150 mg). Do not give a third; continue shocks, CPR and reassessment.");
        if (shocksGiven < dosesGiven + 2) return notDone(next, dosesGiven === 0 ? "An antiarrhythmic is for VF/pVT that persists after shocks. Deliver the shocks and epinephrine first." : "The second antiarrhythmic dose follows another shock. Shock again, resume CPR, then give it.");
        next.patient.hidden.probabilityOfRosc = clamp(next.patient.hidden.probabilityOfRosc + 0.1);
        return dosesGiven === 0
          ? addEvent(next, "medication", "medication.antiarrhythmic_effect", "ok", "First antiarrhythmic dose given (amiodarone 300 mg, or lidocaine 1 to 1.5 mg/kg); rhythm reassessment required")
          : addEvent(next, "medication", "medication.antiarrhythmic_second_dose", "ok", "Second antiarrhythmic dose given (amiodarone 150 mg, or lidocaine 0.5 to 0.75 mg/kg); rhythm reassessment required");
      }
    case "give_adenosine": {
      if (next.scenarioId === "stable-wide-complex-tachycardia" && p.rhythm === "ventricular_tachycardia") {
        return addEvent(next, "medication", "medication.adenosine_poor", "poor_choice", "Adenosine given for a wide-complex tachycardia; it does not treat ventricular tachycardia and this is a poor choice. Use an antiarrhythmic infusion and expert consultation.", undefined, ["medication.adenosine"]);
      }
      if (p.rhythm !== "supraventricular_tachycardia" || p.phase !== "stable") return fail(next, "Adenosine is not appropriate for this rhythm/stability state");
      if (next.scenarioId === "refractory-svt") {
        const dose = command.dose ?? 6;
        const sixMgGiven = next.events.some((event) => event.type === "medication" && event.code === "medication.adenosine_6mg");
        if (dose === 6 && sixMgGiven) return addEvent(next, "medication", "medication.adenosine_6mg_poor", "poor_choice", "Adenosine 6 mg repeated; this is a poor choice because the second dose should be 12 mg.", undefined, ["medication.adenosine"]);
        if (dose === 6) return addEvent(next, "medication", "medication.adenosine_6mg", "ok", "Adenosine 6 mg rapid IV push with saline flush given; no conversion. Reassess; give 12 mg if the rhythm persists.", undefined, ["medication.adenosine"]);
        next.patient = { ...next.patient, rhythm: "sinus_rhythm", heartRate: 88 };
        if (!sixMgGiven) return addEvent(next, "medication", "medication.adenosine_12mg_poor", "poor_choice", "Adenosine 12 mg given without a prior 6 mg dose; this is a poor choice. Give 6 mg first, then 12 mg if required.", undefined, ["medication.adenosine"]);
        return addEvent(next, "medication", "medication.adenosine_12mg", "ok", "Adenosine 12 mg given; conversion to sinus rhythm, reassess stability", undefined, ["medication.adenosine"]);
      }
      next.patient = { ...next.patient, rhythm: "sinus_rhythm", heartRate: 88 };
      return addEvent(next, "medication", "medication.adenosine_response", "ok", "Rhythm-dependent adenosine response observed; reassess stability", undefined, ["medication.adenosine"]);
    }
    case "vagal_manoeuvre":
      if (p.rhythm !== "supraventricular_tachycardia" || p.phase !== "stable") return notDone(next, "Vagal manoeuvres are for a stable regular narrow-complex tachycardia");
      return addEvent(next, "vagal", "vagal", "ok", "Vagal manoeuvre attempted; no conversion. Continue the stepwise treatment if the rhythm persists.");
    case "give_atropine":
      if (!hasRhythmAssessment(next)) return notDone(next, "Assess the rhythm before giving atropine");
      if (p.rhythm === "complete_heart_block" && p.phase === "unstable") return addEvent(next, "medication", "medication.atropine_high_grade_poor", "poor_choice", "Atropine given first for high-grade AV block; this is a poor choice because it is unlikely to work, but it is not a critical failure. Escalate to pacing or an infusion.");
      if (p.rhythm === "sinus_rhythm" || (p.rhythm === "sinus_bradycardia" && p.phase !== "unstable")) return notDone(next, "The heart rate and pressure have already responded, so more atropine is not needed now. Reassess the patient.");
      if (p.rhythm !== "sinus_bradycardia" || p.phase !== "unstable") return fail(next, "Atropine is not appropriate for the current rhythm/stability state");
      if (next.scenarioId === "bradycardia-no-pacer") {
        const atropineDoses = next.events.filter((event) => event.code === "medication.atropine_ineffective").length;
        if (atropineDoses >= 3) return notDone(next, "The maximum atropine dose (3 mg) has been given. It is not working; choose the next treatment.");
        next.patient = { ...next.patient, heartRate: 36 + atropineDoses };
        return addEvent(next, "medication", "medication.atropine_ineffective", "ok", `Atropine 1 mg given (total ${atropineDoses + 1} mg). The heart rate has barely changed and the patient is still hypotensive and confused.`);
      }
      next.patient = { ...next.patient, heartRate: 64, rhythm: "sinus_rhythm" };
      next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.18);
      next.patient.hidden.cerebralPerfusion = clamp(next.patient.hidden.cerebralPerfusion + 0.2);
      return addEvent(next, "medication", "medication.bradycardia_response", "ok", "Bradycardia response observed; reassess pressure and mental status");
    case "give_chronotrope":
      if (!hasRhythmAssessment(next)) return notDone(next, "Assess the rhythm before starting an infusion");
      if (p.rhythm === "sinus_rhythm") return notDone(next, "The heart rate has already recovered, so an infusion is not needed now. Reassess the patient.");
      if (p.phase === "cardiac_arrest" || !["sinus_bradycardia", "complete_heart_block"].includes(p.rhythm)) return fail(next, "A chronotropic infusion is for bradycardia with a pulse");
      if (next.scenarioId === "bradycardia-no-pacer") {
        next.patient = { ...next.patient, heartRate: 72, rhythm: "sinus_rhythm" };
        next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.28);
        next.patient.hidden.cerebralPerfusion = clamp(next.patient.hidden.cerebralPerfusion + 0.3);
        next.patient.hidden.vascularTone = clamp(next.patient.hidden.vascularTone + 0.1);
        return addEvent(next, "chronotrope", "chronotrope.infusion", "ok", `${command.agent === "epinephrine" ? "Epinephrine infusion (2 to 10 mcg/min)" : "Dopamine infusion (5 to 20 mcg/kg/min)"} started; the heart rate and pressure are rising. Reassess.`);
      }
      if (next.scenarioId === "high-grade-av-block" || next.scenarioId === "pacing-failure") {
        next.patient.hidden.cardiacOutput = clamp(next.patient.hidden.cardiacOutput + 0.2);
        next.patient.hidden.cerebralPerfusion = clamp(next.patient.hidden.cerebralPerfusion + 0.2);
        return addEvent(next, "chronotrope", "chronotrope.infusion", "ok", `${command.agent === "epinephrine" ? "Epinephrine infusion" : "Dopamine infusion"} started as a bridge; the rate is improving. Reassess.`);
      }
      return addEvent(next, "chronotrope", "chronotrope.poor_choice", "poor_choice", "An infusion was started before the first-line treatment for this rhythm. It is not the guideline order; reassess and use the first-line option.");
    case "obtain_ecg":
      if (p.phase === "cardiac_arrest") return notDone(next, "Obtain the ECG when it will not delay immediate arrest care");
      if (p.phase === "post_rosc" || p.phase === "rosc") return addEvent(next, "ecg", "ecg.post_rosc", "ok", `12-lead ECG obtained after ROSC: ${postRoscEcgFinding(next.scenarioId)}`);
      return addEvent(next, "ecg", next.scenarioId === "stable-wide-complex-tachycardia" ? "ecg.wct" : "ecg.acs", "ok", next.scenarioId === "stable-wide-complex-tachycardia" ? "12-lead ECG obtained; regular monomorphic wide-complex tachycardia (QRS 0.12 s or longer)" : "12-lead ECG obtained; ischemic changes require escalation");
    case "give_aspirin":
      if (next.scenarioId !== "acs-to-vf") return notDone(next, "Aspirin is not indicated for this scenario");
      return addEvent(next, "acs_medication", "acs_medication", "ok", "Aspirin given after confirming no contraindication");
    case "activate_reperfusion":
      if (!next.events.some((event) => event.type === "ecg")) return notDone(next, "Obtain and review the 12-lead ECG before activating reperfusion");
      if (next.scenarioId !== "acs-to-vf" && !((p.phase === "post_rosc" || p.phase === "rosc") && ecgShowsStemi(next.scenarioId))) return notDone(next, p.phase === "post_rosc" || p.phase === "rosc" ? "The ECG shows no ST elevation, so it does not call for emergency angiography now. Keep looking for the cause." : "Reperfusion activation is not indicated for this scenario");
      return addEvent(next, "reperfusion", "reperfusion", "ok", "Senior/cath-lab escalation activated for suspected acute coronary syndrome");
    case "place_advanced_airway": {
      if (p.phase !== "cardiac_arrest" || !next.environment.cprActive) return notDone(next, "An advanced airway is placed during CPR, once compressions are going. It is not needed now.");
      if (next.environment.airway) return notDone(next, "An advanced airway is already in. Confirm it with waveform capnography; do not place another.");
      const type = command.airway === "supraglottic" ? "supraglottic" : "ett";
      const misplaced = type === "ett" && ADULT_ACLS_FIRST_TUBE_MISPLACED.includes(next.scenarioId);
      next.environment.airway = { type, inTrachea: !misplaced };
      if (next.environment.ventilationSupport?.ratio) next.environment.ventilationSupport = null;
      if (misplaced) next.patient.hidden.ventilation = clamp(Math.min(next.patient.hidden.ventilation, 0.1));
      next.patient = derivePatient(next.patient);
      return addEvent({ ...next, competencies: { ...next.competencies, interventionSelection: next.competencies.interventionSelection + 3 } }, "advanced_airway", "advanced_airway", "ok", `${type === "ett" ? "An endotracheal tube" : "A supraglottic airway"} is placed during compressions. Chest rise alone does not prove it is in the right place: confirm it with waveform capnography, then give a breath every 6 seconds`);
    }
    case "attach_capnography":
      if (!next.environment.airway) return notDone(next, "Waveform capnography is read through the airway device. Place an advanced airway first.");
      if (next.environment.capnography) return notDone(next, "Capnography is already attached. Read the trace instead of attaching it again.");
      next.environment.capnography = true;
      return addEvent(next, "capnography_attached", "capnography_attached", "ok", "Waveform capnography is attached to the airway; read the trace");
    case "coach_cpr":
      if (p.phase !== "cardiac_arrest" || !next.environment.cprActive) return notDone(next, "There are no compressions to coach right now.");
      if (next.environment.cprCoached) return notDone(next, "The compressions are already being coached. Read the capnography again to see the effect, rather than repeating the instruction.");
      next.environment.cprCoached = true;
      return addEvent({ ...next, competencies: { ...next.competencies, execution: Math.min(100, next.competencies.execution + 4) } }, "cpr_quality", "cpr_quality", "ok", "You coach the compressor: push hard and fast at 100 to 120 a minute, 5 to 6 cm deep, full recoil, and swap compressors; the team confirms the numbers are being met");
    case "fix_airway": {
      const air = next.environment.airway;
      if (!air) return notDone(next, "There is no advanced airway to fix.");
      if (air.inTrachea) return addEvent(next, "airway_checked", "airway_checked", "poor_choice", "The airway is in the right place. Taking out a tube that is correctly placed wastes time and risks losing the airway; read the capnography and carry on");
      next.environment.airway = { ...air, inTrachea: true };
      if (next.environment.ventilationSupport && !next.environment.ventilationSupport.ratio) next.patient.hidden.ventilation = clamp(Math.max(next.patient.hidden.ventilation, 0.8));
      next.patient = derivePatient(next.patient);
      return addEvent({ ...next, competencies: { ...next.competencies, interventionSelection: next.competencies.interventionSelection + 3 } }, "airway_fixed", "airway_fixed", "ok", `${command.action === "replace" ? "The tube is taken out and a new one placed" : "The tube is pulled back and repositioned"}; confirm again with the capnography trace`);
    }
    case "interpret_capnography": {
      const r = adultAclsEtco2(next);
      if (!r) return notDone(next, "There is no capnography trace to interpret yet.");
      if (command.reading === r.category) return addEvent({ ...next, competencies: { ...next.competencies, recognition: Math.min(100, next.competencies.recognition + 4) } }, "capnography_read", "capnography_read", "ok", `Correct read: ${ETCO2_MEANING[r.category]}`);
      return addEvent(next, "capnography_read", "capnography_read", "poor_choice", `Not the right read. This trace shows ${ETCO2_MEANING[r.category]}`);
    }
    case "identify_rhythm": {
      if (!hasRhythmAssessment(next)) return notDone(next, "Put the monitor on and look at the rhythm first; then say what you see.");
      // A sinus rhythm outside 60 to 100 a minute is, by definition, a sinus tachycardia or bradycardia (post-ROSC rates vary by cause).
      const actual: AdultAclsRhythm = next.patient.rhythm === "sinus_rhythm" ? (next.patient.heartRate > 100 ? "sinus_tachycardia" : next.patient.heartRate < 60 ? "sinus_bradycardia" : "sinus_rhythm") : next.patient.rhythm;
      const prior = next.events.filter((e) => e.type === "rhythm_identified");
      const lastCheck = [...next.events].reverse().findIndex((e) => e.code === "assessment.rhythm");
      const lastId = [...next.events].reverse().findIndex((e) => e.type === "rhythm_identified" && e.correct);
      if (lastId >= 0 && lastId < lastCheck && prior.length > 0) return notDone(next, "You have already named this rhythm. Look at the monitor again if you think it has changed.");
      if (command.rhythm === actual) return addEvent({ ...next, competencies: { ...next.competencies, recognition: Math.min(100, next.competencies.recognition + 4) } }, "rhythm_identified", "rhythm_identified", "ok", `Correct: this is ${RHYTHM_NAME[actual] ?? actual}. ${rhythmMeaning(actual)}`.trim(), undefined, [`rhythm.${actual}`, `rhythm.${next.patient.rhythm}`]);
      return addEvent(next, "rhythm_identified", "rhythm_identified", "poor_choice", `Not quite: you called it ${RHYTHM_NAME[command.rhythm] ?? command.rhythm}, but this trace is ${RHYTHM_NAME[actual] ?? actual}. ${rhythmMeaning(actual)}`.trim());
    }
    case "plan_critical_care": {
      if (!(p.phase === "rosc" || p.phase === "post_rosc" || p.phase === "stable" || p.phase === "unstable")) return notDone(next, "Make the critical care plan once the patient has a pulse and is stable enough to move.");
      { const missing = p.phase === "post_rosc" || p.phase === "rosc" ? adultAclsPostRoscMissing(next) : []; if (missing.length) return notDone(next, `Not yet: the patient is not ready to move. Still needed first: ${missing.join(", ")}.`); }
      const picked = new Set((Array.isArray(command.items) ? command.items : []).filter((i): i is AdultAclsCareItem => (ADULT_ACLS_CARE_ITEMS as readonly string[]).includes(i)));
      const coma = adultAclsComatose(next);
      // Angiography is part of the plan only when the 12-lead pointed to a coronary cause; a patient with no ST elevation is not failed for leaving it out (nor for adding it).
      const wantsPci = ecgShowsStemi(next.scenarioId) || next.events.some((e) => e.type === "reperfusion");
      const required: AdultAclsCareItem[] = (coma ? ["icu_transfer", "temperature_control", "glucose", "eeg", "ct_head", "seizures", "neuro_review", "pci"] : ["icu_transfer", "glucose", "pci"]).filter((i) => i !== "pci" || wantsPci) as AdultAclsCareItem[];
      const wrong = [...picked].filter((i) => !required.includes(i) && ADULT_ACLS_CARE_WRONG[i]);
      const missed = required.filter((i) => !picked.has(i));
      const lines = [...missed.map((i) => `Missed: ${ADULT_ACLS_CARE_LABEL[i]}.`), ...wrong.map((i) => `Not right: ${ADULT_ACLS_CARE_WRONG[i]}`)];
      const tail = coma ? "The patient is not following commands, so they need a full neuroprotective plan." : "The patient is following commands, so the focus is critical care monitoring and the heart.";
      if (!lines.length) return addEvent({ ...next, competencies: { ...next.competencies, teamPerformance: Math.min(100, next.competencies.teamPerformance + 4) } }, "critical_care_plan", "critical_care_plan", "ok", `Complete plan for transfer to critical care. ${tail}`);
      return addEvent(next, "critical_care_plan", "critical_care_plan", "poor_choice", `${tail} ${lines.join(" ")}`);
    }
    case "handover_sbar": {
      if (!next.events.some((e) => e.type === "critical_care_plan" && e.correct)) return notDone(next, "Finish the critical care plan before the handover.");
      const r = evaluateSbar(command.placements ?? {});
      const full = r.correct === r.total;
      return addEvent(next, "sbar_handover", full ? "sbar.complete" : "sbar.attempt", full ? "ok" : "poor_choice", full ? "SBAR handover complete: every item under the right heading" : `SBAR handover: ${r.correct} of ${r.total} items under the right heading`);
    }
    case "treat_reversible_cause":
      if (next.events.some((event) => event.type === "cause_treatment")) return notDone(next, "That cause has already been treated and the findings have changed. Reassess the patient instead of repeating it.");
      if (p.phase !== "cardiac_arrest") return notDone(next, "Treat the reversible cause only after confirming cardiac arrest and its rhythm");
      if (!hasCueForCause(next, command.cause)) return notDone(next, "Assess at least one cue relevant to the selected cause before treating it");
      if (command.cause !== getAdultAclsScenario(next.scenarioId).cause && !(getAdultAclsScenario(next.scenarioId).cause === "hypoxia" && command.cause === "prolonged_hypoxia")) return fail(next, "The selected reversible cause does not match the scenario findings");
      next.patient.hidden.causeLoad = clamp(next.patient.hidden.causeLoad - 0.35);
      next.patient.hidden.probabilityOfRosc = clamp(next.patient.hidden.probabilityOfRosc + 0.18);
      return addEvent(next, "cause_treatment", "cause_treatment", "ok", `Cause-specific treatment delivered for ${command.cause}${ADULT_ACLS_CAUSE_THERAPY[command.cause] ? ` (${ADULT_ACLS_CAUSE_THERAPY[command.cause]})` : ""}; observe for delayed physiological response`);
    case "prepare_synchronized_cardioversion":
      if (p.phase === "cardiac_arrest" || p.pulse === "absent") return notDone(next, "Synchronization requires a perfusing patient and an appropriate rhythm");
      next.environment.synchronized = true;
      return addEvent(next, "synchronization", "synchronization", "ok", "Defibrillator synchronized; confirm rhythm, pulse, and instability before shock");
    case "end_rehearsal":
      if (!canEndAdultAclsSimulation(next)) return notDone(next, "Rehearsal cannot end until the patient is stable or post-ROSC and reassessed");
      return addEvent({ ...next, patient: { ...next.patient, phase: next.patient.phase === "failed" ? "failed" : "ended" } }, "terminal_state", next.patient.phase === "failed" ? "terminal_state.failed" : "terminal_state.success", next.patient.phase === "failed" ? "critical" : "ok", next.patient.phase === "failed" ? "Failed rehearsal closed; formative debrief is ready" : "Rehearsal ended after a stable or post-ROSC reassessment");
  }
}

export function calculateAdultAclsTrainingEvidence(state: AdultAclsState) {
  return { scenarioId: state.scenarioId, durationSeconds: state.elapsedSeconds, phase: state.patient.phase, roscObserved: state.patient.phase === "post_rosc" || state.patient.trajectory === "rosc", criticalFailures: state.criticalFailures.length, evidenceStatus: "simulation_performance_recorded" as const, competenceClaim: false, credentialClaim: false };
}

/**
 * Score observable clinical performance rather than action counts.
 * This is deliberately conservative: a rehearsal must reach a valid terminal
 * outcome, include recognition and reassessment, and contain the indicated
 * intervention for its scenario family. Critical failures or a patient death
 * make the attempt fail regardless of the other components.
 */
/** What immediate post-cardiac-arrest care is still missing after the pulse came back. Empty means the patient is ready to be handed over. */
export function adultAclsPostRoscMissing(state: AdultAclsState): string[] {
  const at = (pred: (e: AdultAclsEvent) => boolean) => { for (let i = state.events.length - 1; i >= 0; i--) if (pred(state.events[i])) return i; return -1; };
  const rosc = at((e) => e.type === "rosc" || e.code === "rosc");
  const after = (types: string[]) => at((e) => types.includes(e.type)) > rosc;
  const out: string[] = [];
  if (!after(["oxygen"])) out.push("oxygen");
  if (!after(["ventilation"])) out.push("ventilation");
  if (!after(["perfusion_support"])) out.push("blood pressure support");
  if (!after(["reassessment"])) out.push("a reassessment");
  if (!after(["ecg"])) out.push("a 12-lead ECG");
  if ((state.observations as Record<string, unknown>).mental_status === undefined) out.push("a check of how awake they are");
  if (state.patient.spo2 < ADULT_ACLS_END_STATE_MIN_SPO2) out.push(`oxygen saturation of at least ${ADULT_ACLS_END_STATE_MIN_SPO2}%`);
  if (state.patient.systolicBp < ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP) out.push(`a systolic pressure of at least ${ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP}`);
  return out;
}
export function getAdultAclsScoreBreakdown(state: AdultAclsState): AdultAclsScoreBreakdown {
  const eventTypes = new Set(state.events.map((event) => event.type));
  const hasAssessment = eventTypes.has("assessment");
  const hasReassessment = eventTypes.has("reassessment") || eventTypes.has("rosc");
  const terminalSuccess = state.patient.phase === "ended" && !eventTypes.has("patient_death");
  const has = (...types: string[]) => types.some((type) => eventTypes.has(type));
  const hasAll = (...types: string[]) => types.every((type) => eventTypes.has(type));
  const postRoscCare = hasAll("oxygen", "ventilation", "perfusion_support", "reassessment") && state.patient.spo2 >= 90 && state.patient.systolicBp >= 90;
  const definition = getAdultAclsCaseDefinition(state.scenarioId);
  const matches = (requirement: AdultAclsEventRequirement) => Boolean(requirement.unlessEventType && eventTypes.has(requirement.unlessEventType))
    || state.events.some((event) => event.type === requirement.type
      && (!requirement.code || event.code === requirement.code || event.codes.includes(requirement.code)));
  const conditionalMet = (definition.conditionalRequirements ?? []).every((rule) => !eventTypes.has(rule.whenEventType) || rule.require.every(matches));
  // Instructor ordering rule: assess BEFORE the first treatment, reassess AFTER it.
  const assessmentTypes = new Set(["assessment", "reassessment", "cause_assessment"]);
  // In an arrest, CPR and its breaths start BEFORE the monitor is on: that is the correct order, so only shocks, drugs and cause treatment must wait for the rhythm.
  const startsBeforeRhythm = new Set(["cpr", "oxygen", "ventilation", "advanced_airway", "capnography_attached", "cpr_quality"]);
  const treatmentTypes = new Set(definition.treatmentEventTypes ?? definition.requiredEvents.map((item) => item.type).filter((type) => !assessmentTypes.has(type) && !(definition.requiresRhythmAssessment && startsBeforeRhythm.has(type))));
  const firstTreatment = state.events.findIndex((event) => treatmentTypes.has(event.type));
  const firstAssessment = state.events.findIndex((event) => event.type === "assessment" && (!definition.requiresRhythmAssessment || event.code === "assessment.rhythm"));
  const lastReassessment = Math.max(...state.events.map((event, index) => (event.type === "reassessment" || event.type === "rosc" ? index : -1)), -1);
  const orderedCorrectly = firstTreatment < 0 || ((firstAssessment >= 0 && firstAssessment < firstTreatment) && lastReassessment > firstTreatment);
  const indicatedAction = definition.requiredEvents.every(matches)
    && orderedCorrectly
    && (!definition.requiresRhythmAssessment || hasRhythmAssessment(state))
    && (!definition.requiresPostRoscCare || postRoscCare)
    && conditionalMet;
  const poorChoices = (definition.poorChoices ?? []).filter((poor) => {
    const index = state.events.findIndex((event) => event.type === poor.type
      && (!poor.code || event.code === poor.code || event.codes.includes(poor.code)));
    if (index < 0) return false;
    if (!poor.beforeEventType) return true;
    const gate = state.events.findIndex((event) => event.type === poor.beforeEventType);
    return gate < 0 || index < gate;
  }).map((poor) => poor.reason);
  const safeEndState = hasSafeEndState(state);
  const terminalOutcome = state.patient.phase === "ended" && !eventTypes.has("patient_death");
  const criticalFailures = state.criticalFailures.length === 0 && !eventTypes.has("patient_death");
  const reasons: string[] = [];
  const missing = definition.requiredEvents.filter((requirement) => !matches(requirement)).map(describeRequirement);
  if (state.patient.phase === "failed" || eventTypes.has("patient_death")) reasons.push("The patient died during this run.");
  else if (!terminalOutcome) reasons.push("The rehearsal was not finished: the patient must be stable or post-ROSC and reassessed before you end it.");
  for (const item of missing) reasons.push(`Not done: ${item}.`);
  if (definition.requiredEvents.every(matches)) {
    if (firstTreatment >= 0 && !(firstAssessment >= 0 && firstAssessment < firstTreatment)) reasons.push(definition.requiresRhythmAssessment ? "Order: a treatment was recorded before you assessed the rhythm." : "Order: a treatment was recorded before you assessed the patient.");
    else if (firstTreatment >= 0 && !(lastReassessment > firstTreatment)) reasons.push("Order: you did not press Reassess after treating. The team calling out a saturation or pressure is not your reassessment: you must look at the patient yourself (airway, breathing, circulation, mental status) and decide whether to continue, change or stop treatment.");
    if (definition.requiresPostRoscCare && !postRoscCare) reasons.push(`After ROSC the patient needed oxygen, ventilation, perfusion support and a reassessment, with SpO₂ at least ${ADULT_ACLS_END_STATE_MIN_SPO2} and systolic BP at least ${ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP}.`);
    if (!conditionalMet) reasons.push("The patient deteriorated during the run and the follow-up treatment for that deterioration was not completed.");
  }
  if (!safeEndState) reasons.push(`Unsafe endpoint: SpO₂ ${state.patient.spo2} (needs ≥ ${ADULT_ACLS_END_STATE_MIN_SPO2}), SBP ${state.patient.systolicBp} (needs ≥ ${ADULT_ACLS_END_STATE_MIN_SYSTOLIC_BP}), mental status ${state.patient.mentalStatus}${state.events.some((event) => event.type === "cpr") ? " (waking is not required after an arrest)" : ""}.`);
  for (const message of state.criticalFailures) reasons.push(`Critical error: ${message}.`);
  for (const reason of poorChoices) reasons.push(`Poor choice: ${reason}`);
  const components = [
    terminalSuccess ? 30 : 0,
    hasAssessment ? 20 : 0,
    indicatedAction ? 30 : 0,
    hasReassessment ? 20 : 0,
  ];
  const raw = components.reduce((sum, value) => sum + value, 0);
  const capped = (!indicatedAction || !safeEndState || !terminalOutcome || !criticalFailures || poorChoices.length > 0) && raw > 60;
  if (capped) reasons.unshift(`Your score is held at 60 until every item below is put right (the steps you did earn ${raw} points).`);
  return { score: !indicatedAction || !safeEndState || !terminalOutcome || !criticalFailures || poorChoices.length > 0 ? Math.min(60, raw) : raw, missing, capped, rawScore: raw, terminalOutcome, assessment: hasAssessment, indicatedAction, reassessment: hasReassessment, safeEndState, criticalFailures, poorChoices, reasons };
}
export function scoreAdultAclsTraining(state: AdultAclsState): number {
  return getAdultAclsScoreBreakdown(state).score;
}
