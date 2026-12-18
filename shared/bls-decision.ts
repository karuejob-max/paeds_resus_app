import { BLS_SCENARIOS, type BlsAction, type BlsScenarioDef, type BlsState } from "./bls-simulation-world";

/**
 * How a BLS situation is PRESENTED: one decision at a time, with a few options in a shuffled order, instead of a menu of every
 * action laid out in protocol order. This changes nothing about the engine or the score: every option is still an ordinary
 * `BlsAction`, so a saved run replays and scores exactly as before. It only decides which few buttons are on screen now.
 *
 * Each round offers up to DECISION_MAX_CORRECT things the step still needs, plus DECISION_DISTRACTORS tempting alternatives,
 * so the learner must decide rather than tap the next line. Every round offers at least one correct action, so a learner who
 * knows the answer can always move on.
 */
export const DECISION_MAX_CORRECT = 2;
export const DECISION_DISTRACTORS = 3;

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed: string): () => number {
  let a = hash(seed) || 1;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export type BlsDecision = { options: BlsAction[]; correct: BlsAction[] };

/** The few actions to put on screen right now. The same seed and state always give the same round. */
export function blsDecision(def: BlsScenarioDef, state: BlsState, seed: string): BlsDecision {
  const stage = def.stages.find((s) => s.id === state.stageId);
  if (!stage) return { options: [], correct: [] };
  const rand = rng(`${seed}|${state.scenarioId}|${state.stageId}|${state.completed.length}|${state.events.length}`);

  const remaining = stage.needs.filter((r) => !state.completed.includes(`${stage.id}.${r.id}`));
  const picked = shuffle(remaining, rand).slice(0, DECISION_MAX_CORRECT);
  const correct = picked.map((r) => shuffle(r.accepts, rand)[0]);
  const doneHere = new Set(stage.needs.filter((r) => state.completed.includes(`${stage.id}.${r.id}`)).flatMap((r) => r.accepts));
  const acceptedNow = new Set(stage.needs.flatMap((r) => r.accepts));

  const not = (a: BlsAction) => !correct.includes(a) && !acceptedNow.has(a) && !doneHere.has(a);
  // Most tempting first: harmful and poor choices for THIS patient, then things that belong to a later step, then things that do not apply.
  const risky = shuffle([...Object.keys(def.harmful ?? {}), ...Object.keys(def.poor ?? {})] as BlsAction[], rand).filter(not);
  const premature = shuffle(def.stages.filter((s) => s.id !== stage.id).flatMap((s) => s.needs.flatMap((r) => r.accepts)), rand).filter(not);
  const irrelevant = shuffle(Object.keys(def.notNeeded ?? {}) as BlsAction[], rand).filter(not);
  const distractors: BlsAction[] = [];
  const take = (pool: readonly BlsAction[], n: number) => { for (const a of pool) { if (n <= 0) return; if (!distractors.includes(a)) { distractors.push(a); n -= 1; } } };
  take(risky, 1);
  take(premature, 2);
  take(irrelevant, DECISION_DISTRACTORS - distractors.length);
  take(risky, DECISION_DISTRACTORS - distractors.length);
  take(premature, DECISION_DISTRACTORS - distractors.length);

  return { options: shuffle([...correct, ...distractors], rand), correct };
}

/** Convenience for tests and tools: the definition for a scenario id. */
export const blsDefinition = (id: string): BlsScenarioDef => BLS_SCENARIOS.find((s) => s.id === id)!;
