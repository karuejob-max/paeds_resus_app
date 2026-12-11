/**
 * The systematic approach a team leader follows, taught one step at a time.
 * Pure logic only (no React) so the sequencing and the teaching feedback are unit-tested.
 *
 * Order: scene safety -> stimulate -> call for help -> breathing + pulse (BLS check)
 *   no pulse  -> cardiac arrest algorithm
 *   pulse     -> pre-arrest ABCDE: Airway, Breathing, Circulation, Disability, then Cause (H's and T's)
 *
 * Findings are revealed only when the learner asks for them; the rhythm is never shown up front,
 * because we manage the patient, not the rhythm.
 */
import type { AdultAclsMentalStatus } from "./adult-acls-simulation-world";

export const APPROACH_STEPS = ["scene", "responsive", "help", "bls", "airway", "breathing", "circulation", "disability", "cause"] as const;
export type ApproachStep = (typeof APPROACH_STEPS)[number];

export const APPROACH_LABEL: Record<ApproachStep, string> = {
  scene: "Scene", responsive: "Stimulate", help: "Call help", bls: "Breathing + pulse",
  airway: "A · Airway", breathing: "B · Breathing", circulation: "C · Circulation", disability: "D · Disability", cause: "Cause",
};

export function nextStep(step: ApproachStep): ApproachStep | null {
  const i = APPROACH_STEPS.indexOf(step);
  return i >= 0 && i < APPROACH_STEPS.length - 1 ? APPROACH_STEPS[i + 1] : null;
}

export const SCENE_OPTIONS = [
  { id: "check", label: "Check the scene is safe (hazards, gloves/PPE) before touching the patient", ok: true },
  { id: "rush", label: "Go straight to the patient and start treating", ok: false },
] as const;
export const SCENE_FEEDBACK_WRONG = "Your safety comes first. A second casualty helps nobody. Check hazards and put on PPE, then approach.";
export const SCENE_FEEDBACK_OK = "Scene safe. Now approach and stimulate.";

/** What the learner finds when they tap the shoulders and shout "Are you OK?". */
export function stimulateFinding(mental: AdultAclsMentalStatus): string {
  switch (mental) {
    case "alert": return "Opens eyes and answers you. Looks unwell but is talking.";
    case "confused": return "Responds to your voice but is confused and slow to answer.";
    case "altered": return "Drowsy. Only groans or moves when you shout or press on the shoulder.";
    default: return "No response to voice or touch.";
  }
}

export function needsHelpNow(mental: AdultAclsMentalStatus): boolean {
  return mental !== "alert";
}

export function helpFeedback(mental: AdultAclsMentalStatus, calledHelp: boolean): { ok: boolean; text: string } {
  if (calledHelp) return { ok: true, text: "Help is coming: team, defibrillator/monitor and emergency trolley requested. Continue." };
  if (needsHelpNow(mental)) return { ok: false, text: "This patient has a reduced level of consciousness. Do not work alone: call for help now." };
  return { ok: true, text: "Patient is alert and talking, so you can keep assessing. Call for help the moment they deteriorate." };
}

export type AirwayAction = "suction" | "position" | "jaw" | "opa" | "npa" | "none";
export const AIRWAY_ACTIONS: readonly { id: AirwayAction; label: string }[] = [
  { id: "suction", label: "Suction" },
  { id: "position", label: "Head-tilt chin-lift" },
  { id: "jaw", label: "Jaw thrust (if a neck injury is possible)" },
  { id: "opa", label: "Oropharyngeal airway (OPA)" },
  { id: "npa", label: "Nasopharyngeal airway (NPA)" },
  { id: "none", label: "No airway intervention needed" },
];

/** Airway status derived from level of consciousness. This scenario world does not model secretions or foreign bodies. */
export function airwayFinding(mental: AdultAclsMentalStatus): string {
  const base = "No secretions, vomit or foreign body to clear in this scenario.";
  switch (mental) {
    case "alert": return `Patient is talking: airway is open and protected. ${base}`;
    case "confused": return `Talking but confused: airway open for now, but watch it. ${base}`;
    case "altered": return `Drowsy and snoring: the airway is at risk. ${base}`;
    default: return `Unresponsive with no protective reflexes: the airway is not safe. ${base}`;
  }
}

export function airwayFeedback(mental: AdultAclsMentalStatus, rawAction: AirwayAction): { ok: boolean; text: string } {
  // A jaw thrust opens the airway just as a head-tilt does; it is the choice when the neck may be injured, which this scenario does not model.
  const action: AirwayAction = rawAction === "jaw" ? "position" : rawAction;
  if (action === "suction") return { ok: false, text: "Not indicated: there is nothing to suction here. Suction only when you see or hear secretions or vomit." };
  if (mental === "alert") return action === "none" ? { ok: true, text: "Correct: the patient is protecting their own airway." } : { ok: false, text: "Not needed: an alert patient who is talking keeps their own airway. Move to breathing." };
  if (mental === "confused") {
    if (action === "none" || action === "position") return { ok: true, text: "Reasonable: open airway for now. Position them and keep watching; adjuncts are not needed yet." };
    return { ok: false, text: "Too much for now: a confused patient has a gag reflex, so an OPA is poorly tolerated. Position and reassess." };
  }
  if (mental === "altered") {
    if (action === "position" || action === "npa") return { ok: true, text: "Good: open the airway and consider an NPA, which is tolerated better than an OPA when some reflexes remain." };
    if (action === "opa") return { ok: false, text: "Risky: a drowsy patient may still gag or vomit with an OPA. Position first; an NPA is better tolerated." };
    return { ok: false, text: "Unsafe: this airway is at risk and needs opening." };
  }
  if (action === "position" || action === "opa" || action === "npa") return { ok: true, text: "Good: open the airway first, then an OPA (or NPA) holds it open in an unresponsive patient. An advanced airway can come later if they arrest." };
  return { ok: false, text: "Unsafe: an unresponsive patient cannot protect the airway. Open it now." };
}

/** Perfusion signs derived from the modelled pulse category. */
export function perfusionFinding(pulse: "adequate" | "reduced" | "severely_reduced" | "absent"): string {
  switch (pulse) {
    case "adequate": return "Capillary refill under 2 s. Skin warm. Peripheral and central pulses both strong.";
    case "reduced": return "Capillary refill about 3 s. Hands and feet cool. Peripheral pulses weak, central pulses present.";
    case "severely_reduced": return "Capillary refill over 4 s. Cold, clammy, mottled. Peripheral pulses absent, central pulse barely felt.";
    default: return "No pulse. No perfusion.";
  }
}

export type ApproachAssess = { label: string; target: "pulse" | "breathing" | "spo2" | "breath_sounds" | "trachea" | "blood_pressure" | "heart_rate" | "rhythm" | "neck_veins" | "bleeding" | "mental_status" | "airway_history" | "etco2" };

/** Only the assessments that belong to each step are offered. */
export const STEP_ASSESSMENTS: Partial<Record<ApproachStep, readonly ApproachAssess[]>> = {
  bls: [{ label: "Check breathing", target: "breathing" }, { label: "Check pulse (central, up to 10 s)", target: "pulse" }],
  airway: [{ label: "Ask: airway or hypoxia history", target: "airway_history" }],
  breathing: [{ label: "Oxygen saturation (SpO₂)", target: "spo2" }, { label: "Breathing rate and effort", target: "breathing" }, { label: "Breath sounds", target: "breath_sounds" }, { label: "Trachea position", target: "trachea" }],
  circulation: [{ label: "Heart rate", target: "heart_rate" }, { label: "Blood pressure", target: "blood_pressure" }, { label: "Attach monitor: rhythm", target: "rhythm" }],
  disability: [{ label: "Level of consciousness", target: "mental_status" }],
  cause: [{ label: "Neck veins", target: "neck_veins" }, { label: "Bleeding / volume status", target: "bleeding" }, { label: "Trachea position", target: "trachea" }, { label: "Airway / hypoxia history", target: "airway_history" }],
};

/** Treatment buttons per step, by the existing command label. */
export const STEP_ACTIONS: Partial<Record<ApproachStep, readonly string[]>> = {
  breathing: ["Give oxygen", "Assist ventilation", "Naloxone", "Treat tension pneumothorax"],
  circulation: ["Support perfusion", "Vagal manoeuvre", "Adenosine 6 mg", "Adenosine 12 mg", "Atropine", "Pace", "Analgesia (fentanyl)", "Sedation (midazolam)", "Calcium", "Unsynchronized high-energy shock", "Magnesium sulfate", "Epinephrine infusion", "Dopamine infusion", "Prepare synchronized cardioversion", "Synchronized cardioversion", "Antiarrhythmic", "Obtain 12-lead ECG", "Give aspirin", "Activate reperfusion"],
  cause: ["Treat hypovolaemia", "Treat prolonged hypoxia", "Treat cardiac tamponade", "Treat hyperkalaemia", "Treat hypothermia", "Treat pulmonary embolism"],
};

/** Rhythm-specific treatments stay hidden until the rhythm has been assessed. */
export const RHYTHM_GATED_ACTIONS: ReadonlySet<string> = new Set(["Unsynchronized high-energy shock", "Magnesium sulfate", "Vagal manoeuvre", "Adenosine 6 mg", "Adenosine 12 mg", "Atropine", "Pace", "Epinephrine infusion", "Dopamine infusion", "Prepare synchronized cardioversion", "Synchronized cardioversion", "Antiarrhythmic", "Obtain 12-lead ECG", "Give aspirin", "Activate reperfusion"]);

/** Treating a named cause waits until the learner has examined the chest or neck. */
export const FINDING_GATED_ACTIONS: ReadonlySet<string> = new Set(["Treat tension pneumothorax"]);

export function visibleActions(step: ApproachStep, rhythmAssessed: boolean, chestExamined = false): readonly string[] {
  return (STEP_ACTIONS[step] ?? []).filter((label) => (rhythmAssessed || !RHYTHM_GATED_ACTIONS.has(label)) && (chestExamined || !FINDING_GATED_ACTIONS.has(label)));
}

export function blsDecision(pulse: string | number | undefined, breathingChecked: boolean, pulseChecked: boolean): "wait" | "arrest" | "pulse_present" {
  if (!breathingChecked || !pulseChecked) return "wait";
  const text = String(pulse ?? "").toLowerCase();
  return /\b(absent|no pulse|pulseless)\b/.test(text) ? "arrest" : "pulse_present";
}

/** Cardiac arrest: the same rule, one thing at a time. */
export const ARREST_STEPS = ["cpr", "rhythm", "treat", "capno", "causes"] as const;
export type ArrestStep = (typeof ARREST_STEPS)[number];
export const ARREST_LABEL: Record<ArrestStep, string> = { cpr: "CPR + oxygen", rhythm: "Rhythm", treat: "Shock / drugs", capno: "Airway + capnography", causes: "Causes (H's and T's)" };
export const ARREST_ASSESSMENTS: Record<ArrestStep, readonly ApproachAssess[]> = {
  cpr: [],
  rhythm: [{ label: "Attach the monitor: check the rhythm", target: "rhythm" }],
  treat: [],
  capno: [],
  causes: [{ label: "Breath sounds", target: "breath_sounds" }, { label: "Trachea position", target: "trachea" }, { label: "Neck veins", target: "neck_veins" }, { label: "Bleeding / volume status", target: "bleeding" }, { label: "Airway / hypoxia history", target: "airway_history" }],
};
export const ARREST_ACTIONS: Record<ArrestStep, readonly string[]> = {
  cpr: ["Start CPR", "Give oxygen", "Assist ventilation"],
  rhythm: [],
  treat: ["Defibrillate", "Epinephrine", "Antiarrhythmic"],
  capno: [],
  causes: ["Treat hypovolaemia", "Treat prolonged hypoxia", "Treat tension pneumothorax", "Treat cardiac tamponade", "Treat hyperkalaemia", "Treat hypothermia", "Treat pulmonary embolism"],
};
/** Shock and drug choices stay hidden until the rhythm has been checked. */
export function visibleArrestActions(step: ArrestStep, rhythmChecked: boolean): readonly string[] {
  return step === "treat" && !rhythmChecked ? [] : ARREST_ACTIONS[step];
}
export function nextArrestStep(step: ArrestStep): ArrestStep | null {
  const i = ARREST_STEPS.indexOf(step);
  return i >= 0 && i < ARREST_STEPS.length - 1 ? ARREST_STEPS[i + 1] : null;
}
