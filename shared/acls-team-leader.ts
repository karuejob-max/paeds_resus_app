import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsScenarioId, type AdultAclsState } from "./adult-acls-simulation-world";
import { buildLeaderPath, callKey, leaderLine } from "./acls-role-runs";

/**
 * Human team leader for the real-team room. The leader holds the order: at each step they choose what to order next.
 * Every wrong option is verified against the engine at that exact moment (the engine refuses it, calls it a poor
 * choice, or calls it harmful), so no distractor can accidentally be a right answer. The team still follows the
 * correct order, so one slip does not derail four other learners, but the leader is told why it was wrong.
 */
export const TEAM_LEADER_ROLE = "team_leader" as const;
export const TEAM_LEADER_INFO = { title: "Team leader", job: "Decide the next order at every step: assess, treat, reassess. Say it clearly and the team acts." };

const POOL: readonly AdultAclsCommand[] = [
  { type: "start_cpr" }, { type: "defibrillate" }, { type: "give_epinephrine" }, { type: "give_antiarrhythmic" }, { type: "pace" },
  { type: "give_atropine" }, { type: "give_adenosine" }, { type: "synchronized_cardioversion" }, { type: "prepare_synchronized_cardioversion" },
  { type: "vagal_manoeuvre" }, { type: "give_aspirin" }, { type: "obtain_ecg" }, { type: "activate_reperfusion" }, { type: "assist_ventilation" },
  { type: "support_perfusion" }, { type: "give_oxygen" }, { type: "reassess" },
];

function seeded(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; }; }

function isWrongNow(state: AdultAclsState, cmd: AdultAclsCommand): boolean {
  const after = reduceAdultAclsSimulation(state, cmd);
  if (after === state || after.events.length === state.events.length) return true;
  const e = after.events[after.events.length - 1];
  return e.type === "not_done" || e.judgement !== "ok" || after.criticalFailures.length > state.criticalFailures.length;
}

export type LeaderQuestion = { step: number; itemId: string; prompt: string; options: string[]; correct: number; why: string };

const CACHE = new Map<string, { step: number; right: string; wrong: string[]; why: string }[]>();
function baseQuestions(scenarioId: AdultAclsScenarioId) {
  const hit = CACHE.get(scenarioId); if (hit) return hit;
  const path = buildLeaderPath(scenarioId);
  let state = createAdultAclsSimulation(scenarioId, "team_leader", "guided");
  const out: { step: number; right: string; wrong: string[]; why: string }[] = [];
  for (const step of path) {
    const rightLine = leaderLine(step.command);
    const seen = new Set<string>([rightLine]);
    const wrong: string[] = [];
    for (const cand of POOL) {
      if (callKey(cand) === callKey(step.command)) continue;
      const line = leaderLine(cand);
      if (seen.has(line) || !isWrongNow(state, cand)) continue;
      seen.add(line); wrong.push(line);
    }
    if (wrong.length >= 2) out.push({ step: step.index, right: rightLine, wrong, why: `${rightLine.replace(/^Leader: '|'$/g, "")} is the order for this moment; the others are refused, wasted or harmful right now.` });
    state = reduceAdultAclsSimulation(state, step.command);
  }
  CACHE.set(scenarioId, out);
  return out;
}

/** The leader's questions for this run. Options are shuffled per seed; at most four options. */
export function leaderQuestions(scenarioId: AdultAclsScenarioId, seed: number): LeaderQuestion[] {
  return baseQuestions(scenarioId).map((b) => {
    const rand = seeded(seed + b.step * 7919);
    const pickedWrong = [...b.wrong].sort(() => rand() - 0.5).slice(0, 3);
    const options = [b.right, ...pickedWrong];
    for (let i = options.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [options[i], options[j]] = [options[j], options[i]]; }
    return { step: b.step, itemId: `acls-leader:${scenarioId}:${b.step}`, prompt: "You are the team leader. What do you order next?", options, correct: options.indexOf(b.right), why: b.why };
  });
}

export const leaderStepsFor = (scenarioId: AdultAclsScenarioId): Set<number> => new Set(baseQuestions(scenarioId).map((q) => q.step));
