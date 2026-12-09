/**
 * Generic step-by-step practice engine (used by PALS and NRP Phase 2 situations).
 *
 * Same rules as the BLS and ACLS practice rooms:
 *  - The step on screen is named ("Step 3 of 8: Breathing") but never answered; no button is highlighted.
 *  - A button that does not fit the moment is explained and not scored as harm; order slips cost 5 points each (max 20).
 *  - A poor choice (not harmful, but wrong here) costs 10 points once (max 30).
 *  - A harmful action is "critical": it holds the score at 60 and the debrief names it.
 *  - Waiting is allowed; the patient gives cues, then worsens.
 *  - Deterministic, so the server replays the recorded actions and a score can only be earned, never claimed.
 */

export type StepRequirement<A extends string> = { id: string; label: string; accepts: readonly A[]; response: string };

export type StepStage<A extends string> = {
  id: string;
  title: string;
  intro: string;
  needs: readonly StepRequirement<A>[];
  cues?: readonly { after: number; text: string }[];
  worsenAfter?: { idle: number; to: string; text: string };
};

export type StepScenarioDef<A extends string, Id extends string> = {
  id: Id;
  title: string;
  subtitle: string;
  stages: readonly StepStage<A>[];
  harmful?: Readonly<Partial<Record<A, string>>>;
  poor?: Readonly<Partial<Record<A, string>>>;
  notNeeded?: Readonly<Partial<Record<A, string>>>;
  guidelines: readonly string[];
  branchStages?: readonly string[];
};

export type StepEvent<A extends string> = { index: number; type: "story" | "ok" | "not_done" | "poor" | "critical" | "cue" | "worsened" | "done"; stageId: string; text: string; action?: A };

export type StepState<A extends string, Id extends string> = {
  scenarioId: Id;
  stageId: string;
  completed: string[];
  visited: string[];
  idle: number;
  slips: number;
  /** What each slip was, so the debrief can name it. */
  slipNotes?: string[];
  poor: string[];
  harm: string[];
  events: StepEvent<A>[];
  finished: boolean;
};

export type StepScore = {
  score: number;
  checkpointsDone: number;
  checkpointsTotal: number;
  capped: boolean;
  passed: boolean;
  missing: string[];
  reasons: string[];
};

export const R = <A extends string>(id: string, label: string, accepts: readonly A[], response: string): StepRequirement<A> => ({ id, label, accepts, response });

export function makeStepEngine<A extends string, Id extends string>(config: {
  labels: Readonly<Record<A, string>>;
  scenarios: readonly StepScenarioDef<A, Id>[];
  passMark: number;
  finishedText?: string;
}) {
  const { labels, scenarios, passMark } = config;
  type State = StepState<A, Id>;
  const getScenario = (id: Id) => scenarios.find((s) => s.id === id)!;
  const stageById = (def: StepScenarioDef<A, Id>, id: string) => def.stages.find((s) => s.id === id)!;
  const push = (state: State, e: Omit<StepEvent<A>, "index">): State => ({ ...state, events: [...state.events, { ...e, index: state.events.length }] });
  const mainStages = (def: StepScenarioDef<A, Id>) => def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id));
  const nextStageId = (def: StepScenarioDef<A, Id>, current: string): string | null => {
    const main = mainStages(def);
    const i = main.findIndex((s) => s.id === current);
    if (i >= 0) return main[i + 1]?.id ?? null;
    return main[main.length - 1]?.id ?? null;
  };
  const moveTo = (state: State, to: string): State => ({ ...state, stageId: to, idle: 0, visited: state.visited.includes(to) ? state.visited : [...state.visited, to] });

  function create(scenarioId: Id): State {
    const first = getScenario(scenarioId).stages[0];
    return push({ scenarioId, stageId: first.id, completed: [], visited: [first.id], idle: 0, slips: 0, poor: [], harm: [], events: [], finished: false }, { type: "story", stageId: first.id, text: first.intro });
  }

  function reduce(state: State, action: A): State {
    if (state.finished) return state;
    const def = getScenario(state.scenarioId);
    const stage = stageById(def, state.stageId);
    const key = (reqId: string) => `${stage.id}.${reqId}`;
    const req = stage.needs.find((r) => r.accepts.includes(action) && !state.completed.includes(key(r.id)));

    const harmReason = def.harmful?.[action];
    if (harmReason) {
      return push({ ...state, harm: state.harm.includes(harmReason) ? state.harm : [...state.harm, harmReason], idle: state.idle + 1 }, { type: "critical", stageId: stage.id, action, text: `${labels[action]}: this is harmful here. ${harmReason}` });
    }
    if (req) {
      let next: State = push({ ...state, completed: [...state.completed, key(req.id)], idle: 0 }, { type: "ok", stageId: stage.id, action, text: req.response });
      if (stage.needs.every((r) => next.completed.includes(key(r.id)))) {
        const to = nextStageId(def, stage.id);
        if (!to) return push({ ...next, finished: true }, { type: "done", stageId: stage.id, text: config.finishedText ?? "The situation is resolved. Review your debrief." });
        next = push(moveTo(next, to), { type: "story", stageId: to, text: stageById(def, to).intro });
      }
      return next;
    }
    const poorReason = def.poor?.[action];
    if (poorReason) {
      const first = !state.poor.includes(poorReason);
      return push({ ...state, poor: first ? [...state.poor, poorReason] : state.poor, idle: state.idle + 1 }, { type: "poor", stageId: stage.id, action, text: `${labels[action]}: not the best choice. ${poorReason}` });
    }
    if (stage.needs.some((r) => r.accepts.includes(action) && state.completed.includes(key(r.id)))) {
      return push(state, { type: "not_done", stageId: stage.id, action, text: "You have already done that, and it does not need repeating." });
    }
    let next: State = { ...state, slips: state.slips + 1, idle: state.idle + 1, slipNotes: [...(state.slipNotes ?? []), labels[action]] };
    const laterStage = def.stages.some((s) => s.id !== stage.id && s.needs.some((r) => r.accepts.includes(action)));
    next = push(next, { type: "not_done", stageId: stage.id, action, text: def.notNeeded?.[action] ?? (laterStage ? "That belongs to a later step. First finish what the situation in front of you needs." : "That does not apply to this patient right now.") });
    const cue = stage.cues?.find((c) => c.after === next.idle);
    if (cue) next = push(next, { type: "cue", stageId: stage.id, text: cue.text });
    if (stage.worsenAfter && next.idle >= stage.worsenAfter.idle) {
      const to = stage.worsenAfter.to;
      next = push(moveTo(next, to), { type: "worsened", stageId: to, text: stage.worsenAfter.text });
      next = push(next, { type: "story", stageId: to, text: stageById(def, to).intro });
    }
    return next;
  }

  function wait(state: State): State {
    if (state.finished) return state;
    const def = getScenario(state.scenarioId);
    const stage = stageById(def, state.stageId);
    let next: State = { ...state, idle: state.idle + 1 };
    const cue = stage.cues?.find((c) => c.after === next.idle) ?? stage.cues?.[stage.cues.length - 1];
    next = push(next, { type: "cue", stageId: stage.id, text: cue?.text ?? "Time is passing. The patient needs you to act." });
    if (stage.worsenAfter && next.idle >= stage.worsenAfter.idle) {
      const to = stage.worsenAfter.to;
      next = push(moveTo(next, to), { type: "worsened", stageId: to, text: stage.worsenAfter.text });
      next = push(next, { type: "story", stageId: to, text: stageById(def, to).intro });
    }
    return next;
  }

  function score(state: State): StepScore {
    const def = getScenario(state.scenarioId);
    const expected = def.stages.filter((s) => state.visited.includes(s.id) || !(def.branchStages ?? []).includes(s.id));
    const needs = expected.flatMap((s) => s.needs.map((r) => ({ key: `${s.id}.${r.id}`, label: r.label })));
    const done = needs.filter((n) => state.completed.includes(n.key));
    const missing = needs.filter((n) => !state.completed.includes(n.key)).map((n) => n.label);
    const base = needs.length ? Math.round((done.length / needs.length) * 100) : 0;
    const slipPoints = Math.min(20, state.slips * 5);
    const poorPoints = Math.min(30, state.poor.length * 10);
    const raw = Math.max(0, base - slipPoints - poorPoints);
    const capped = (state.harm.length > 0 || !state.finished) && raw > 60;
    const finalScore = capped ? 60 : raw;
    const reasons: string[] = [];
    if (!state.finished) reasons.push("The situation was not finished.");
    for (const m of missing) reasons.push(`Not done: ${m}.`);
    for (const n of [...new Set(state.slipNotes ?? [])].slice(0, 6)) reasons.push(`Tried at the wrong moment or not needed here: ${n}`);
    if (state.slips > 0) reasons.push(`Order or fit: ${state.slips} action${state.slips === 1 ? " was" : "s were"} tried at the wrong moment or did not apply (−${slipPoints}).`);
    for (const p of state.poor) reasons.push(`Not the best choice (−10): ${p}`);
    for (const h of state.harm) reasons.push(`Harmful action: ${h}`);
    if (capped) reasons.unshift(`Your score is held at 60 until the items below are put right (your steps earned ${raw}).`);
    return { score: finalScore, checkpointsDone: done.length, checkpointsTotal: needs.length, capped, passed: finalScore >= passMark && state.harm.length === 0 && state.finished, missing, reasons };
  }

  function replay(scenarioId: Id, actions: readonly (A | "wait")[]): State {
    let state = create(scenarioId);
    for (const a of actions) state = a === "wait" ? wait(state) : reduce(state, a);
    return state;
  }

  return { getScenario, create, reduce, wait, score, replay };
}
