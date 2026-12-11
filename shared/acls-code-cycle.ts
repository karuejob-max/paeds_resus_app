/**
 * The arrest as a running code: two minutes of compressions, a rhythm check, a decision, hands back on the chest.
 * Pure logic (no React) so the cycle rules are unit-tested. Nothing here changes the score: it decides what the
 * learner is shown next so the case visibly flows from one cycle to the next.
 */
import type { AdultAclsState } from "./adult-acls-simulation-world";
import type { Who } from "./acls-narrative";

type EventLike = Pick<AdultAclsState["events"][number], "type" | "code">;

/** Cycle 1 is the compressions before the first rhythm check; each "resume CPR" starts the next one. */
export function arrestCycle(events: readonly EventLike[]): number {
  return 1 + events.filter((e) => e.type === "cpr_resumed").length;
}

export const SHOCKABLE = ["ventricular_fibrillation", "ventricular_tachycardia"] as const;
export const isShockable = (rhythm: string) => (SHOCKABLE as readonly string[]).includes(rhythm);

/**
 * When the anaesthetist offers the advanced airway: the cycle after the first shock for a shockable rhythm,
 * and the cycle after the second rhythm check (when no epinephrine is due) for a non-shockable one.
 */
export function airwayOfferedFromCycle(shockable: boolean): number {
  return shockable ? 2 : 3;
}

export type CauseTarget = "breath_sounds" | "trachea" | "neck_veins" | "bleeding" | "airway_history";
export type CauseFocus = { title: string; prompt: (w: Who) => string; targets: readonly CauseTarget[] };

/** The H's and T's are spread across the cycles, the way a real code goes: a couple of clues each pause, never all at once. */
export function causeFocus(cycle: number): CauseFocus | null {
  if (cycle < 2) return null;
  if (cycle === 2) return { title: "Think: the H's", prompt: (w) => `While compressions go on, the nurse asks: “Is there something we can find out about ${w.name} while we wait? What happened, and is ${w.he} short of blood or oxygen?”`, targets: ["airway_history", "bleeding"] };
  if (cycle === 3) return { title: "Think: the T's in the chest", prompt: (w) => `Another two minutes. The nurse asks: “What about ${w.his} chest and neck? Is anything pressing on the heart or the lungs?”`, targets: ["breath_sounds", "trachea", "neck_veins"] };
  return { title: "Keep looking for a cause", prompt: (w) => `The code goes on. The nurse asks: “Is there anything we have not ruled out for ${w.name}?”`, targets: ["airway_history", "bleeding", "breath_sounds", "trachea", "neck_veins"] };
}

export const cycleRibbon = (cycle: number, beat: "cpr" | "check") => beat === "cpr" ? `Cycle ${cycle} · compressions running` : `Cycle ${cycle} · rhythm check, hands off the chest`;

export function checkBeatStory(w: Who, cycle: number): string {
  return cycle === 1
    ? `Two minutes of good compressions go by. “Pause for the rhythm check. Everyone clear.” Hands come off ${w.name}'s chest.`
    : `Another two minutes are up. “Pause for the rhythm check. Everyone clear.” Hands come off ${w.name}'s chest, and the monitor settles.`;
}
export function resumeStory(w: Who, shocked: boolean): string {
  return shocked ? `The shock is delivered and nobody waits to see what it did: hands straight back on ${w.name}'s chest. The compressor counts out loud and the next two minutes begin.`
    : `No shock is advised, so hands go straight back on ${w.name}'s chest. The compressor counts out loud and the next two minutes begin.`;
}
export function cprBeatStory(w: Who, cycle: number, cprActive = true): string {
  if (cycle === 1 && !cprActive) return `${w.name} is not breathing and has no pulse. The team is waiting. What do you do?`;
  return cycle === 1 ? `Compressions are going. Keep them going: hard, fast, with full recoil. When the two minutes are up, you pause for the rhythm check.`
    : `Compressions are going again: cycle ${cycle}. This is the time to give drugs, secure the airway and think about why ${w.name} arrested, all without stopping the chest.`;
}

/** Epinephrine in arrest is repeated every 3 to 5 minutes (AHA adult cardiac arrest algorithm). */
export const EPINEPHRINE_MIN_SECONDS = 180;
export const EPINEPHRINE_MAX_SECONDS = 300;
export type EpinephrineTiming = { state: "none" | "too_soon" | "window" | "overdue"; lastAt: number | null; dueFrom: number | null; dueBy: number | null };

export function epinephrineTiming(events: readonly { code: string; timestamp: number }[], now: number): EpinephrineTiming {
  const doses = events.filter((e) => e.code === "medication.epinephrine");
  if (!doses.length) return { state: "none", lastAt: null, dueFrom: null, dueBy: null };
  const lastAt = doses[doses.length - 1].timestamp;
  const since = now - lastAt;
  return { state: since < EPINEPHRINE_MIN_SECONDS ? "too_soon" : since <= EPINEPHRINE_MAX_SECONDS ? "window" : "overdue", lastAt, dueFrom: lastAt + EPINEPHRINE_MIN_SECONDS, dueBy: lastAt + EPINEPHRINE_MAX_SECONDS };
}
