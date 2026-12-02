import type { AdultAclsEvent, AdultAclsState } from "./adult-acls-simulation-world";

export type TeamLine = { at: number; who: string; text: string; urgent?: boolean };

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/**
 * Simulated teammates. They report what was done and keep time, like a good code team,
 * but never tell the leader which treatment to choose: the decision stays the learner's.
 */
export function buildTeamFeed(state: Pick<AdultAclsState, "events" | "elapsedSeconds" | "environment" | "patient">): TeamLine[] {
  const lines: TeamLine[] = [];
  let shocks = 0, epi = 0;
  for (const e of state.events as AdultAclsEvent[]) {
    const at = e.timestamp;
    if (e.type === "cpr") lines.push({ at, who: "Compressor", text: "Compressions on. Rate 100 to 120, depth 5 to 6 cm." });
    else if (e.type === "defibrillation") { shocks++; lines.push({ at, who: "Defibrillator", text: `Shock ${shocks} delivered. Resuming compressions.` }); }
    else if (e.type === "medication" && e.code.includes("epinephrine")) { epi++; lines.push({ at, who: "IV/IO", text: `Epinephrine 1 mg given (dose ${epi}).` }, { at, who: "Scribe", text: `Epinephrine at ${mmss(at)}. Next due ${mmss(at + 180)} to ${mmss(at + 300)}.` }); }
    else if (e.type === "medication") lines.push({ at, who: "IV/IO", text: "Drug given as ordered." });
    else if (e.type === "ventilation") lines.push({ at, who: "Airway", text: "Breath delivered, chest rise seen." });
    else if (e.type === "oxygen") lines.push({ at, who: "Airway", text: "Oxygen on." });
    else if (e.type === "pacing") lines.push({ at, who: "Defibrillator", text: "Pacing started. Capture not yet confirmed." });
    else if (e.type === "rosc") lines.push({ at, who: "Scribe", text: `Pulse back at ${mmss(at)}.` });
    else if (e.type === "patient_death") lines.push({ at, who: "Scribe", text: `No response. Time ${mmss(at)}.`, urgent: true });
  }
  // Time-keeping: the scribe calls two-minute rhythm checks while CPR is running.
  if (state.environment.cprActive && state.patient.phase === "cardiac_arrest") {
    const lastCheck = Math.max(0, ...state.events.filter((e) => e.type === "cpr" || e.type === "defibrillation" || e.type === "reassessment" || (e.type === "assessment" && e.code === "assessment.rhythm")).map((e) => e.timestamp));
    const since = state.elapsedSeconds - lastCheck;
    if (since >= 110) lines.push({ at: state.elapsedSeconds, who: "Scribe", text: `${Math.floor(since / 60)} minutes of CPR since the last check. Rhythm check is due.`, urgent: true });
    const lastEpi = Math.max(-1, ...state.events.filter((e) => e.code.includes("epinephrine")).map((e) => e.timestamp));
    if (lastEpi >= 0 && state.elapsedSeconds - lastEpi >= 180) lines.push({ at: state.elapsedSeconds, who: "Scribe", text: "Epinephrine window is open (3 to 5 minutes since the last dose)." });
    if (since >= 110) lines.push({ at: state.elapsedSeconds, who: "Compressor 2", text: "Ready to swap at the rhythm check." });
  }
  return lines.sort((a, b) => a.at - b.at);
}
