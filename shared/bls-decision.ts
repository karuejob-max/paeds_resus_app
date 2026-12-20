import { BASE_VARIANT, blsVariantIds, getBlsScenario, reduceBlsSimulation, type BlsAction, type BlsScenarioDef, type BlsScenarioId, type BlsState } from "./bls-simulation-world";

/**
 * How a BLS situation is PRESENTED: one decision per step, and each choice is a short PLAN (up to three actions done in order)
 * instead of a menu of single actions. One tap on a plan records its actions one after another through the same engine, so a
 * saved run replays and scores exactly as if each action had been tapped separately: order slips, poor choices and harmful
 * actions are all still caught per action. This changes nothing about the engine or the score; it only decides what is on screen.
 *
 * A round never runs past a finding the next choice depends on (`decides`), so the learner has to read it first.
 * Exactly one plan in a round is fully right; the others are built from it by swapping in a tempting wrong action or putting
 * two actions in the wrong order, and each is checked against the engine so it really is wrong.
 */
export const PLAN_MAX_ACTIONS = 3;
export const PLAN_DISTRACTORS = 3;

/** Short wording for plans. Keeps the detail that tells one technique from another (age, hands, depth, ratio). */
export const BLS_ACTION_SHORT: Readonly<Record<BlsAction, string>> = {
  scene_safety: "Check the scene is safe",
  check_responsive: "Tap and shout to check for a response",
  call_emergency: "Call the emergency number",
  send_for_aed: "Send someone for the AED",
  check_breathing_pulse: "Check breathing and pulse (no more than 10 seconds)",
  open_airway: "Open the airway: head tilt and chin lift",
  jaw_thrust: "Open the airway: jaw thrust, no head tilt",
  comp_adult: "Adult compressions: both hands, 5 to 6 cm deep, 100 to 120 a minute",
  comp_child: "Child compressions: one or two hands, about 5 cm (one third of chest depth)",
  comp_infant_two_finger: "Infant compressions: two fingers, about 4 cm (one third of chest depth)",
  comp_infant_two_thumb: "Infant compressions: two thumbs, hands round the chest, about 4 cm",
  ratio_30_2: "Add breaths: 30 compressions then 2 breaths",
  ratio_15_2: "Add breaths: 15 compressions then 2 breaths",
  breaths_adult_pulse: "Rescue breaths only: 1 every 6 seconds",
  breaths_child_pulse: "Rescue breaths only: 1 every 2 to 3 seconds",
  two_breaths_first: "Give 2 effective rescue breaths first",
  dry_chest: "Dry the chest before the pads go on",
  attach_aed: "Turn on the AED and attach the pads",
  aed_analyse: "Let the AED analyse, with no one touching the patient",
  deliver_shock: "Make sure everyone is clear, then press the shock button",
  resume_cpr: "Resume compressions straight away",
  ask_choking: "Ask: are you choking? Can you cough or speak?",
  encourage_cough: "Encourage forceful coughing and stay beside them",
  abdominal_thrusts: "Abdominal thrusts: inward and upward above the navel",
  back_blows: "5 firm back blows between the shoulder blades",
  chest_thrusts_infant: "5 chest thrusts: two fingers, infant on the back, head low",
  check_mouth: "Look in the mouth; remove an object only if you can see it",
  blind_sweep: "Sweep a finger through the mouth without looking",
  uterine_displacement: "Push the uterus to her left by hand while compressions continue",
  tilt_left_wedge: "Tilt her whole body onto her left side on a wedge",
  alert_obstetric_team: "Alert the obstetric and newborn team",
  naloxone_nasal: "Give naloxone nasal spray",
  recovery_position: "Roll onto the side into the recovery position",
  stay_and_monitor: "Stay and keep watching, rechecking breathing and pulse",
  reach_throw: "Reach or throw a flotation aid; do not enter the water",
  enter_water: "Swim out and bring the child back yourself",
  lay_flat_firm: "Lay the child on their back on a firm, flat surface",
  hand_over_ems: "Hand over: what you found, what you did, and when",
};

/** Actions that look like each other, so choosing the wrong one is a real mistake and not an obvious one. */
const LOOKALIKES: readonly (readonly BlsAction[])[] = [
  ["comp_adult", "comp_child", "comp_infant_two_finger", "comp_infant_two_thumb"],
  ["ratio_30_2", "ratio_15_2"],
  ["breaths_adult_pulse", "breaths_child_pulse"],
  ["open_airway", "jaw_thrust"],
  ["abdominal_thrusts", "back_blows", "chest_thrusts_infant"],
  ["check_mouth", "blind_sweep"],
  ["uterine_displacement", "tilt_left_wedge"],
];

export const blsStepText = (def: BlsScenarioDef, a: BlsAction): string => def.labels?.[a] ?? BLS_ACTION_SHORT[a];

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

export type BlsPlan = { id: string; actions: BlsAction[] };
export type BlsDecision = { options: BlsPlan[]; correct: BlsAction[] };
const plan = (actions: BlsAction[]): BlsPlan => ({ id: actions.join("+"), actions });

const stageOf = (def: BlsScenarioDef, id: string) => def.stages.find((s) => s.id === id)!;
const decisive = (r: { shows?: readonly { decides?: boolean }[] }) => Boolean(r.shows?.some((f) => f.decides));

/** The one fully-right plan: what this step still needs, then (if short and nothing needs reading first) the next step's needs. */
export function blsCorrectPlan(def: BlsScenarioDef, state: BlsState, rand: () => number = () => 0): BlsAction[] {
  let s = state;
  const out: BlsAction[] = [];
  while (!s.finished) {
    const stage = stageOf(def, s.stageId);
    const todo = stage.needs.filter((r) => !s.completed.includes(`${stage.id}.${r.id}`));
    if (!todo.length) break;
    const take: typeof todo = [];
    for (const r of todo) { take.push(r); if (decisive(r)) break; }
    if (out.length > 0 && out.length + take.length > PLAN_MAX_ACTIONS) break;
    for (const r of take) {
      const a = r.accepts[Math.floor(rand() * r.accepts.length)] ?? r.accepts[0];
      out.push(a);
      s = reduceBlsSimulation(s, a);
    }
    if (decisive(take[take.length - 1]) || out.length >= PLAN_MAX_ACTIONS || s.stageId === stage.id) break;
  }
  return out;
}

/** Plays a plan from a state and says whether every action in it was right. Used to prove each wrong option really is wrong. */
export function blsPlanIsFullyRight(state: BlsState, actions: readonly BlsAction[]): boolean {
  let s = state;
  for (const a of actions) s = reduceBlsSimulation(s, a);
  return s.events.slice(state.events.length).filter((e) => e.action !== undefined).every((e) => e.type === "ok");
}

/** The plans to put on screen right now. The same seed and state always give the same round. */
export function blsDecision(def: BlsScenarioDef, state: BlsState, seed: string): BlsDecision {
  if (state.finished) return { options: [], correct: [] };
  const rand = rng(`${seed}|${state.scenarioId}|${state.variantId}|${state.stageId}|${state.completed.length}|${state.events.length}`);
  const correct = blsCorrectPlan(def, state, rand);
  if (!correct.length) return { options: [], correct: [] };

  // The steps this plan walks through, and the steps still ahead of it.
  const covered: string[] = [state.stageId];
  let s = state;
  for (const a of correct) { s = reduceBlsSimulation(s, a); if (!covered.includes(s.stageId)) covered.push(s.stageId); }
  const coveredStages = covered.map((id) => stageOf(def, id));
  const accepted = new Set<BlsAction>(coveredStages.flatMap((st) => st.needs.flatMap((r) => r.accepts)));
  const done = new Set<BlsAction>(def.stages.flatMap((st) => st.needs.filter((r) => state.completed.includes(`${st.id}.${r.id}`)).flatMap((r) => r.accepts)));
  const lastIdx = Math.max(...covered.map((id) => def.stages.findIndex((st) => st.id === id)));
  const ahead = def.stages.slice(lastIdx + 1).filter((st) => !(def.branchStages ?? []).includes(st.id));

  const usable = (a: BlsAction) => !accepted.has(a) && !done.has(a);
  // Look-alikes first (the wrong technique for this patient), then what is poor or harmful here, then jumping ahead or the wrong order.
  // Things that do not apply to this patient at all come last, because they are too easy to rule out.
  const risky = [...new Set([...Object.keys(def.harmful ?? {}), ...Object.keys(def.poor ?? {}), ...coveredStages.flatMap((st) => [...Object.keys(st.harmful ?? {}), ...Object.keys(st.poor ?? {})])])] as BlsAction[];
  const premature = [...new Set(ahead.flatMap((st) => st.needs.flatMap((r) => r.accepts)))];
  const irrelevant = [...new Set([...Object.keys(def.notNeeded ?? {}), ...coveredStages.flatMap((st) => Object.keys(st.notNeeded ?? {}))])] as BlsAction[];
  const tierOf = new Map<BlsAction, number>();
  const rank = (list: readonly BlsAction[], tier: number) => { for (const a of list) if (usable(a) && !tierOf.has(a)) tierOf.set(a, tier); };
  const lookalikes = correct.flatMap((a) => LOOKALIKES.find((f) => f.includes(a)) ?? []).filter((a) => !correct.includes(a));
  rank(lookalikes, 0); rank(risky, 1); rank(premature, 1); rank(irrelevant, 2);

  const candidates: { actions: BlsAction[]; via: string; tier: number }[] = [];
  for (const [w, tier] of tierOf) for (let i = 0; i < correct.length; i++) {
    // A look-alike only replaces the action it looks like.
    if (tier === 0 && !(LOOKALIKES.find((f) => f.includes(w))?.includes(correct[i]))) continue;
    const c = [...correct]; c[i] = w; candidates.push({ actions: c, via: w, tier });
  }
  for (let i = 0; i + 1 < correct.length; i++) { const c = [...correct]; [c[i], c[i + 1]] = [c[i + 1], c[i]]; candidates.push({ actions: c, via: `swap${i}`, tier: 1 }); }

  const key = (c: BlsAction[]) => c.join("+");
  const seen = new Set([key(correct)]);
  const valid = candidates.filter((c) => {
    if (seen.has(key(c.actions))) return false;
    seen.add(key(c.actions));
    return !blsPlanIsFullyRight(state, c.actions);
  });
  // Best tier first, a different wrong action each time before any is reused, and never two look-alikes of the same family when another kind exists.
  const ordered = shuffle(valid, rand).sort((x, y) => x.tier - y.tier);
  const picked: typeof valid = [];
  const used = new Set<string>();
  const familyOf = (c: { via: string }) => LOOKALIKES.findIndex((f) => f.includes(c.via as BlsAction));
  for (const c of ordered) {
    if (picked.length >= PLAN_DISTRACTORS) break;
    if (used.has(c.via)) continue;
    if (c.tier === 0 && picked.filter((p) => p.tier === 0).length >= 2) continue;
    if (c.tier === 0 && picked.some((p) => p.tier === 0 && familyOf(p) === familyOf(c))) continue;
    picked.push(c); used.add(c.via);
  }
  for (const c of ordered) { if (picked.length >= PLAN_DISTRACTORS) break; if (!picked.includes(c) && !used.has(c.via)) { picked.push(c); used.add(c.via); } }
  for (const c of ordered) { if (picked.length >= PLAN_DISTRACTORS) break; if (!picked.includes(c)) picked.push(c); }

  return { options: shuffle([plan(correct), ...picked.map((c) => plan(c.actions))], rand), correct };
}

/** Convenience for tests and tools: the definition for a scenario id and twist. */
export const blsDefinition = (id: string, variantId: string = BASE_VARIANT): BlsScenarioDef => getBlsScenario(id as BlsScenarioId, variantId);

/** A different patient each attempt: picks any twist, avoiding the one just played when there is a choice. */
export function chooseBlsVariant(id: BlsScenarioId, avoid?: string | null, rand: () => number = Math.random): string {
  const all = blsVariantIds(id);
  const pool = all.length > 1 ? all.filter((v) => v !== avoid) : all;
  return pool[Math.floor(rand() * pool.length)] ?? BASE_VARIANT;
}
