import type { AdultAclsEvent, AdultAclsState } from "./adult-acls-simulation-world";

export type DebriefCheck = { id: string; label: string; met: boolean; detail: string };
export type DebriefMoment = { at: number; text: string; tone: "good" | "warn" | "bad" };
export type Debrief = {
  headline: string;
  checks: DebriefCheck[];
  moments: DebriefMoment[];
  timeToFirstAssessment: number | null;
  timeToFirstTreatment: number | null;
  wentWell: string[];
  nextTime: string[];
  /** Exactly what held the score back, item by item. Empty when nothing was lost. */
  lostPoints: string[];
};

const ASSESS = new Set(["assessment", "reassessment", "cause_assessment"]);
const NOISE = new Set(["time_advanced"]);
const CALLOUT = "deterioration_alert";

export type DebriefInput = {
  state: Pick<AdultAclsState, "events" | "patient" | "criticalFailures" | "elapsedSeconds">;
  breakdown?: { score?: number; assessment?: boolean; indicatedAction?: boolean; reassessment?: boolean; safeEndState?: boolean; terminalOutcome?: boolean; criticalFailures?: boolean; poorChoices?: string[]; reasons?: string[]; missing?: string[]; capped?: boolean; rawScore?: number } | null;
  score?: number | null;
};

const tone = (e: AdultAclsEvent): DebriefMoment["tone"] => (e.judgement === "critical" ? "bad" : e.judgement === "poor_choice" ? "warn" : e.correct ? "good" : "warn");

/** Turns the server-authoritative event record into a plain-language debrief. Presentation only; scoring stays in the engine. */
/** The press log keeps the machine wording for the owner; the learner reads plain words. */
const PLAIN: Record<string, string> = {
  interpret_capnography: "a capnography read", identify_rhythm: "a rhythm", defibrillate: "a shock", give_epinephrine: "epinephrine", give_antiarrhythmic: "an antiarrhythmic",
  place_advanced_airway: "an advanced airway", fix_airway: "an airway fix", attach_capnography: "capnography", treat_reversible_cause: "a cause treatment", resume_cpr: "resuming CPR",
  start_cpr: "starting CPR", give_oxygen: "oxygen", pace: "starting the pacer", give_sedation: "analgesia or sedation", give_calcium: "calcium", give_magnesium: "magnesium", give_naloxone: "naloxone", adjust_pacer: "changing the pacer current", check_pacer: "checking for capture", reduce_oxygen: "turning the oxygen down", assist_ventilation: "breaths", support_perfusion: "circulation support", plan_critical_care: "the critical care plan", handover_sbar: "the SBAR handover",
};
export function plainPressed(pressed: string): string {
  const type = pressed.split(/[\s(]/)[0];
  return PLAIN[type] ?? type.replace(/_/g, " ");
}

export function buildDebrief({ state, breakdown, score }: DebriefInput): Debrief {
  const events = state.events.filter((e) => !NOISE.has(e.type));
  const firstAssess = events.find((e) => e.type === "assessment");
  const firstTreat = events.find((e) => e.type !== CALLOUT && !ASSESS.has(e.type) && e.type !== "rehearsal_ended" && e.type !== "end_rehearsal" && e.judgement !== "critical" && e.correct);
  const b = breakdown ?? {};
  const died = state.events.some((e) => e.type === "patient_death");
  const checks: DebriefCheck[] = [
    { id: "assess", label: "Assessed before acting", met: Boolean(b.assessment), detail: firstAssess ? `First assessment at ${firstAssess.timestamp}s` : "No assessment recorded" },
    { id: "action", label: "Right treatment, in the right order", met: Boolean(b.indicatedAction), detail: b.indicatedAction ? "All indicated actions done in order" : b.missing?.length ? `Missing: ${b.missing.join("; ")}` : "Everything required was done, but not in the expected order (see the list above)" },
    { id: "reassess", label: "Reassessed after treating", met: Boolean(b.reassessment), detail: b.reassessment ? "You checked the response" : "Always recheck after an intervention" },
    { id: "safe", label: "Patient left safe", met: Boolean(b.safeEndState) && !died, detail: died ? "Patient did not survive this run" : b.safeEndState ? "Oxygenation, pressure and mental state acceptable" : "End state was not safe" },
    { id: "critical", label: "No critical errors", met: state.criticalFailures.length === 0 && !died, detail: state.criticalFailures.length ? `${state.criticalFailures.length} critical error(s)` : "None" },
  ];
  const moments: DebriefMoment[] = events.map((e) => ({ at: e.timestamp, text: e.consequence ? `${e.description} — ${e.consequence}` : e.description, tone: tone(e) }));
  const wentWell = checks.filter((c) => c.met).map((c) => c.label);
  const nextTime: string[] = [];
  if (!b.assessment) nextTime.push("Start by assessing rhythm and pulse before any treatment.");
  if (b.assessment === true && !b.indicatedAction) {
    if (b.missing?.length) for (const item of b.missing) nextTime.push(item);
    else nextTime.push("Keep the order: assess the rhythm, treat, then reassess.");
  }
  if (!b.reassessment) nextTime.push("After every intervention, reassess: pulse, rhythm, pressure, oxygen.");
  for (const p of b.poorChoices ?? []) nextTime.push(`Avoid: ${p}`);
  if (state.criticalFailures.length) nextTime.push("Critical errors cap your score. Slow down and check the patient before each high-risk action.");
  // Only the learner's own mistakes belong here (never team call-outs, readings or story lines), each tied to what was pressed and why it was wrong.
  const slips = events.filter((e) => e.type !== CALLOUT && !ASSESS.has(e.type) && e.type !== "rhythm_identified" && (e.judgement === "critical" || e.judgement === "poor_choice" || (!e.correct && e.type !== "not_done"))).slice(0, 4);
  for (const e of slips) nextTime.push(`At ${e.timestamp}s${e.pressed ? ` you chose ${plainPressed(e.pressed)}` : ""}: ${e.consequence ? `${e.description} ${e.consequence}` : e.description}`.replace(/\s+/g, " ").trim());
  for (const e of events.filter((x) => x.type === "rhythm_identified" && !x.correct).slice(0, 2)) nextTime.push(`At ${e.timestamp}s ${e.description}`);
  for (const e of events.filter((x) => x.type === "critical_care_plan" && !x.correct).slice(0, 1)) nextTime.push(`Transfer plan: ${e.description}`);
  for (const r of b.reasons ?? []) if (/^Order:/.test(r)) nextTime.push(r);
  const s = score ?? b.score ?? null;
  const headline = died ? "The patient did not survive. Every code teaches something: look at the moments below."
    : s !== null && s >= 95 && state.criticalFailures.length === 0 ? "Textbook resuscitation."
    : s !== null && s >= 85 ? "Strong run. A few details to tighten."
    : s !== null && s >= 70 ? "Cleared. Now go for a cleaner run."
    : "Not cleared yet. You are close: fix the points below and go again.";
  const lostPoints = (b.reasons ?? []).filter(Boolean);
  return { lostPoints, headline, checks, moments, timeToFirstAssessment: firstAssess?.timestamp ?? null, timeToFirstTreatment: firstTreat?.timestamp ?? null, wentWell, nextTime };
}
