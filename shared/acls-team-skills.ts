import type { AdultAclsEvent, AdultAclsState } from "./adult-acls-simulation-world";

/** Formative team-skill indicators derived from what the learner actually did. They are not part of the score. */
export type TeamSkill = { id: "awareness" | "prioritising" | "decisiveness" | "safety" | "listening" | "communication"; label: string; rating: "strong" | "developing" | "needs_work"; evidence: string; tip: string };

const NOISE = new Set(["time_advanced", "rehearsal_ended", "end_rehearsal", "deterioration_alert"]);
const isAssess = (e: AdultAclsEvent) => e.type === "assessment" || e.type === "cause_assessment" || e.type === "reassessment";
const CPR_WINDOW_SECONDS = 15;

/** Team members who spoke up during the run, and what the leader did with each worry. */
export type VoiceRecord = { heard: readonly string[]; declined: readonly string[] };
const VOICE_FINDING: Record<string, string> = { trachea: "where the windpipe sits", breath_sounds: "the air entry on both sides", neck_veins: "the neck veins", bleeding: "bleeding or fluid loss", airway_history: "what the family or nurse knew" };

export function buildTeamSkills(state: Pick<AdultAclsState, "events" | "patient" | "criticalFailures">, extras?: { voices?: VoiceRecord }): TeamSkill[] {
  const events = state.events.filter((e) => !NOISE.has(e.type));
  const arrested = events.some((e) => e.type === "cpr" || e.type === "defibrillation") || state.patient.phase === "cardiac_arrest";
  const firstAssess = events.findIndex(isAssess);
  const firstAction = events.findIndex((e) => !isAssess(e));
  const causeTreat = events.findIndex((e) => e.type === "cause_treatment");
  const out: TeamSkill[] = [];

  // Situational awareness: look before you act; look for the cause before treating it.
  const lookedFirst = firstAssess !== -1 && (firstAction === -1 || firstAssess < firstAction);
  const causeInformed = causeTreat === -1 || events.slice(0, causeTreat).some((e) => e.type === "cause_assessment");
  out.push({
    id: "awareness", label: "Situational awareness",
    rating: lookedFirst && causeInformed ? "strong" : lookedFirst || causeInformed ? "developing" : "needs_work",
    evidence: `${lookedFirst ? "You assessed before acting." : "You acted before assessing."} ${causeTreat === -1 ? "" : causeInformed ? "You gathered cause findings before treating the cause." : "You treated a cause without gathering findings first."}`.trim(),
    tip: "Say what you see out loud: rhythm, pulse, then the clues to the cause. Name the cause before you treat it.",
  });

  // Prioritising: in arrest, high-quality CPR starts almost at once.
  const cprStamp = events.find((e) => e.type === "cpr")?.timestamp;
  // The clock starts when the leader finds no pulse, not at the start of the case: scene safety, stimulation, calling for help and the breathing check come first.
  const pulseStamp = events.find((e) => e.code === "assessment.pulse")?.timestamp ?? 0;
  const cprAt = cprStamp === undefined ? undefined : Math.max(0, Math.round((cprStamp - pulseStamp) * 10) / 10);
  if (arrested) out.push({
    id: "prioritising", label: "Prioritising",
    rating: cprAt === undefined ? "needs_work" : cprAt <= CPR_WINDOW_SECONDS ? "strong" : "developing",
    evidence: cprAt === undefined ? "CPR was not started." : `CPR started ${cprAt}s after the pulse check${cprAt <= CPR_WINDOW_SECONDS ? "." : `; aim for under ${CPR_WINDOW_SECONDS}s.`}`,
    tip: "In a pulseless patient the first job is compressions. Everything else can run around them.",
  });

  // Decisiveness: avoid repeated checking without acting.
  let run = 0, longest = 0;
  for (const e of events) { run = e.type === "reassessment" ? run + 1 : 0; longest = Math.max(longest, run); }
  out.push({
    id: "decisiveness", label: "Decisiveness",
    rating: longest >= 3 ? "needs_work" : longest === 2 ? "developing" : "strong",
    evidence: longest >= 2 ? `You reassessed ${longest} times in a row without acting in between.` : "You acted between checks.",
    tip: "Check, decide, act, then recheck. Repeated checks without a decision cost the patient time.",
  });

  // Safety: no unsafe or poor choices.
  const poor = events.filter((e) => e.judgement === "poor_choice").length;
  const crit = state.criticalFailures.length;
  out.push({
    id: "safety", label: "Safe practice",
    rating: crit > 0 ? "needs_work" : poor > 0 ? "developing" : "strong",
    evidence: crit > 0 ? `${crit} critical error(s).` : poor > 0 ? `${poor} poor choice(s) noted.` : "No unsafe or poor choices.",
    tip: "Pause for one second before every high-risk action: right patient state, right drug, right dose.",
  });
  const v = extras?.voices;
  const offered = v ? v.heard.length + v.declined.length : 0;
  if (v && offered > 0) {
    const missed = v.declined.filter((t) => !events.some((e) => e.code.endsWith(`.${t}`) && isAssess(e)));
    out.push({
      id: "listening", label: "Listening to the team",
      rating: v.declined.length === 0 ? "strong" : v.heard.length > 0 ? "developing" : "needs_work",
      evidence: `A team member spoke up ${offered === 1 ? "once" : `${offered} times`}. You acted on ${v.heard.length} and set ${v.declined.length === 0 ? "none" : v.declined.length} aside.${missed.length ? ` What was set aside pointed at a real finding you never checked: ${missed.map((t) => VOICE_FINDING[t] ?? t).join(", ")}.` : ""}`,
      tip: "The quietest person in the room often sees the clue you are too busy to catch. Say “thank you, checking that” and look. If you must wait, say when you will come back to it.",
    });
  }
  const sbar = events.filter((e) => e.type === "sbar_handover");
  if (sbar.length) {
    const complete = sbar.some((e) => e.correct);
    out.push({
      id: "communication", label: "Handover (SBAR)",
      rating: complete && sbar.length === 1 ? "strong" : complete ? "developing" : "needs_work",
      evidence: complete ? (sbar.length === 1 ? "You sorted the handover into Situation, Background, Assessment and Recommendation first time." : `You got the SBAR handover right on attempt ${sbar.findIndex((e) => e.correct) + 1}.`) : "The handover was not fully sorted into Situation, Background, Assessment and Recommendation.",
      tip: "Say it in four breaths: what is happening, what led to it, what I find and think, what I need you to do. Leave out what the receiving nurse cannot use.",
    });
  }
  return out;
}
