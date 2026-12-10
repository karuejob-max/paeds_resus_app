/**
 * The handover to the critical care nurse, taught as SBAR: Situation, Background, Assessment, Recommendation.
 * The learner sorts what they know into the four headings (and leaves out what the nurse does not need).
 * Pure logic, shared by the guide (card text) and the engine (authoritative check of where each card was put).
 * The sort is formative: it is shown in the debrief as a communication skill and is never part of the score.
 */
import type { AdultAclsState } from "./adult-acls-simulation-world";

export type SbarSection = "S" | "B" | "A" | "R" | "X";
export const SBAR_LABEL: Record<SbarSection, string> = { S: "Situation", B: "Background", A: "Assessment", R: "Recommendation", X: "Leave out" };
export const SBAR_HINT: Record<SbarSection, string> = {
  S: "What is happening right now, and why am I calling?",
  B: "What led up to it?",
  A: "What do I find now, and what do I think?",
  R: "What do I need you to do?",
  X: "Not needed for this handover.",
};

/** Where each card belongs. The ids are stable; only the wording changes with the patient. */
export const SBAR_ANSWER: Record<string, SbarSection> = {
  s_event: "S", s_need: "S",
  b_cause: "B", b_course: "B",
  a_vitals: "A", a_neuro: "A", a_ecg: "A",
  r_admit: "R", r_neuro: "R", r_heart: "R", r_targets: "R",
  x_family: "X", x_oxygen: "X", x_round: "X",
};
/** A fixed, deliberately mixed order, so the order of the cards never gives the answer away. */
export const SBAR_ORDER = ["b_course", "r_admit", "s_event", "a_neuro", "x_family", "r_neuro", "a_vitals", "b_cause", "a_ecg", "r_heart", "x_oxygen", "s_need", "r_targets", "x_round"] as const;

const CAUSE: Record<string, { arrest: string; cause: string }> = {
  "vf-pulseless-vt": { arrest: "ventricular fibrillation", cause: "No single reversible cause was found, so a heart cause is likely." },
  pea: { arrest: "pulseless electrical activity", cause: "The likely cause was hypovolaemia from fluid loss." },
  asystole: { arrest: "asystole", cause: "The likely cause was prolonged hypoxia." },
  "reversible-cause-arrest": { arrest: "pulseless electrical activity", cause: "The likely cause was a tension pneumothorax." },
  "tamponade-arrest": { arrest: "pulseless electrical activity", cause: "The likely cause was cardiac tamponade." },
  "hyperkalaemia-arrest": { arrest: "pulseless electrical activity", cause: "The likely cause was hyperkalaemia." },
  "hypothermia-arrest": { arrest: "pulseless electrical activity", cause: "The likely cause was hypothermia." },
  "pulmonary-embolism-arrest": { arrest: "pulseless electrical activity", cause: "The likely cause was a pulmonary embolism." },
  "rosc-post-arrest": { arrest: "cardiac arrest earlier", cause: "The cause of the arrest is still being worked out." },
};
const STEMI_SCENARIOS = ["vf-pulseless-vt", "acs-to-vf"];
export const ecgShowsStemi = (scenarioId: string) => STEMI_SCENARIOS.includes(scenarioId);

/** What the 12-lead ECG shows after ROSC, by cause. It is a clue, never an instruction. */
export function postRoscEcgFinding(scenarioId: string): string {
  switch (scenarioId) {
    case "vf-pulseless-vt": case "acs-to-vf": return "ST elevation in the anterior leads";
    case "hyperkalaemia-arrest": return "tall peaked T waves with a wide QRS";
    case "hypothermia-arrest": return "slow rhythm with J (Osborn) waves";
    case "pulmonary-embolism-arrest": return "sinus tachycardia with signs of right heart strain";
    case "tamponade-arrest": return "small complexes that vary beat to beat (electrical alternans)";
    default: return "no ST elevation, only non-specific changes";
  }
}

export type SbarCard = { id: string; text: string };
type Ctx = Pick<AdultAclsState, "events" | "patient" | "scenarioId" | "environment"> & { observations?: unknown };
type Pron = { name: string; he: string; He: string; his: string };

export function buildSbarCards(state: Ctx, w: Pron, comatose: boolean): SbarCard[] {
  const info = CAUSE[state.scenarioId] ?? { arrest: "cardiac arrest", cause: "The cause is still being worked out." };
  const shocks = state.events.filter((e) => e.type === "defibrillation").length;
  const epi = state.events.filter((e) => e.code === "medication.epinephrine").length;
  const amio = state.events.filter((e) => e.code === "medication.antiarrhythmic_effect" || e.code === "medication.antiarrhythmic_second_dose").length;
  const tube = state.environment.airway;
  const p = state.patient;
  const stemi = ecgShowsStemi(state.scenarioId);
  const course = [`${shocks ? `${shocks} shock${shocks > 1 ? "s" : ""}` : "no shocks"}`, `${epi} dose${epi === 1 ? "" : "s"} of epinephrine${amio ? ` and ${amio} of an antiarrhythmic` : ""}`, tube ? `an ${tube.type === "supraglottic" ? "supraglottic airway" : "endotracheal tube"} confirmed with capnography` : "bag-mask breaths"];
  const text: Record<string, string> = {
    s_event: `${w.name} had a cardiac arrest (${info.arrest}) and has a pulse back after CPR.`,
    s_need: `${w.name} is not safe on the ward and needs a critical care bed now.`,
    b_cause: info.cause,
    b_course: `During the arrest ${w.name} had ${course.slice(0, 2).join(" and ")}, then ${course[2]}.`,
    a_vitals: `Now: heart rate ${Math.round(p.heartRate)}, blood pressure ${Math.round(p.systolicBp)}/${Math.round(p.diastolicBp)}, oxygen saturation ${Math.round(p.spo2)}%.`,
    a_neuro: comatose ? `${w.name} is not following commands.` : `${w.name} is awake and following commands.`,
    a_ecg: `12-lead ECG: ${postRoscEcgFinding(state.scenarioId)}.`,
    r_admit: `Please admit ${w.name} to critical care.`,
    r_neuro: comatose ? "Keep the temperature at or below 37.5 °C for at least 36 hours, start continuous EEG, CT head, treat seizures, and judge prognosis late." : "Monitor closely, keep the glucose normal and avoid a fever.",
    r_heart: stemi ? `Emergency coronary angiography: the cath lab needs to know now.` : `Keep treating the cause, and look again for it if ${w.name} gets worse.`,
    r_targets: "Aim for oxygen saturation 90 to 98%, carbon dioxide 35 to 45 mmHg and a mean pressure of at least 65. Call us at once if the pressure falls or the rhythm changes.",
    x_family: `${w.name}'s relatives live in Kisumu.`,
    x_oxygen: "The ward's oxygen supply was serviced last month.",
    x_round: "The ward round starts at eight tomorrow.",
  };
  return SBAR_ORDER.map((id) => ({ id, text: text[id] }));
}

export type SbarResult = { total: number; correct: number; wrong: { id: string; chosen: SbarSection | undefined; right: SbarSection }[] };
export function evaluateSbar(placements: Record<string, unknown>): SbarResult {
  const wrong: SbarResult["wrong"] = [];
  let correct = 0;
  for (const id of Object.keys(SBAR_ANSWER)) {
    const chosen = placements[id] as SbarSection | undefined;
    if (chosen === SBAR_ANSWER[id]) correct++; else wrong.push({ id, chosen, right: SBAR_ANSWER[id] });
  }
  return { total: Object.keys(SBAR_ANSWER).length, correct, wrong };
}

/** The handover as it should sound, in S, B, A, R order, with nothing the nurse does not need. */
export function sbarScript(cards: SbarCard[]): { section: SbarSection; lines: string[] }[] {
  return (["S", "B", "A", "R"] as const).map((section) => ({ section, lines: cards.filter((c) => SBAR_ANSWER[c.id] === section).map((c) => c.text) }));
}
