/**
 * Team members volunteer what they notice, like on a real ward: the quietest person in the room (a first-year
 * nursing student, the nurse on the monitor) sometimes sees the clue the leader is too busy to catch. The voice only
 * ever asks the leader to look; it never states the finding, and it only points at real cues of this case.
 */
import { ADULT_ACLS_CAUSE_CUE_TARGETS, getAdultAclsScenario, type AdultAclsCause, type AdultAclsScenarioId } from "./adult-acls-simulation-world";
import { hashSeed } from "./acls-patient-profile";
import type { Who } from "./acls-narrative";

export type TeamVoice = { id: string; speaker: string; text: string; target: string };

const SPEAKERS = ["A first-year nursing student at the foot of the bed", "The nurse on the monitor", "The porter holding the trolley"] as const;

const PROMPTS: Record<string, (w: Who) => string> = {
  trachea: () => "“Sorry to interrupt… could someone check where the windpipe is sitting?”",
  breath_sounds: () => "“I might be wrong, but the air going in sounds quieter on one side.”",
  neck_veins: (w) => `“The veins in ${w.his} neck look very full to me.”`,
  bleeding: (w) => `“There is a lot of wet on the sheet under ${w.him}. Has anyone looked for bleeding?”`,
  airway_history: (w) => `“The family told me something about ${w.his} last few days. Should I tell you?”`,
};

export const VOICE_MIN_ACTIONS = 2;

export function causeOf(scenarioId: AdultAclsScenarioId): AdultAclsCause | null {
  const cause = getAdultAclsScenario(scenarioId).cause as string;
  return cause in ADULT_ACLS_CAUSE_CUE_TARGETS ? (cause as AdultAclsCause) : null;
}

/** The next unheard voice for this case, or null. Deterministic per run so a replay hears the same person. */
export function pendingVoice(args: { scenarioId: AdultAclsScenarioId; seed: string; observed: ReadonlySet<string>; handled: ReadonlySet<string>; actionsInStage: number; who: Who }): TeamVoice | null {
  if (args.actionsInStage < VOICE_MIN_ACTIONS) return null;
  const cause = causeOf(args.scenarioId);
  if (!cause) return null;
  const targets = ADULT_ACLS_CAUSE_CUE_TARGETS[cause].filter((t) => PROMPTS[t] && !args.observed.has(t) && !args.handled.has(t));
  if (!targets.length) return null;
  const h = hashSeed(`${args.seed}|${args.scenarioId}|voice`);
  const target = targets[h % targets.length];
  return { id: target, speaker: SPEAKERS[(h >>> 4) % SPEAKERS.length], text: PROMPTS[target](args.who), target };
}
