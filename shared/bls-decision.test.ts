import { describe, expect, it } from "vitest";
import { BLS_ACTION_LABELS, BLS_SCENARIOS, blsVariantIds, createBlsSimulation, getBlsScenario, reduceBlsSimulation, replayBlsRun, scoreBlsSimulation, type BlsAction, type BlsScenarioId } from "./bls-simulation-world";
import { BLS_ACTION_SHORT, PLAN_DISTRACTORS, PLAN_MAX_ACTIONS, blsCorrectPlan, blsDecision, blsPlanIsFullyRight, chooseBlsVariant } from "./bls-decision";

const everyCase = BLS_SCENARIOS.flatMap((s) => blsVariantIds(s.id).map((v) => ({ id: s.id as BlsScenarioId, variant: v })));

/** Plays a whole case the way a learner who reads everything would: the one fully-right plan every round. Returns the actions and the taps. */
function playHonestly(id: BlsScenarioId, variant: string, seed = "t") {
  const def = getBlsScenario(id, variant);
  let state = createBlsSimulation(id, variant);
  const taken: BlsAction[] = [];
  let taps = 0;
  for (let round = 0; round < 40 && !state.finished; round++) {
    const d = blsDecision(def, state, seed);
    taps += 1;
    for (const a of d.correct) { taken.push(a); state = reduceBlsSimulation(state, a); }
  }
  return { state, taken, taps };
}

describe("blsDecision plans", () => {
  it("is the same round for the same seed and state, and a different order for a different seed", () => {
    const def = getBlsScenario("adult-witnessed-collapse");
    const s = createBlsSimulation("adult-witnessed-collapse");
    expect(blsDecision(def, s, "a")).toEqual(blsDecision(def, s, "a"));
    const orders = new Set(Array.from({ length: 12 }, (_, i) => blsDecision(def, s, `seed${i}`).options.map((o) => o.id).join("|")));
    expect(orders.size).toBeGreaterThan(3);
  });

  it.each(everyCase)("$id / $variant: reading the patient and choosing the right plan every round finishes with full marks", ({ id, variant }) => {
    for (const seed of ["a", "b", "c"]) {
      const { state, taken } = playHonestly(id, variant, seed);
      const score = scoreBlsSimulation(replayBlsRun(id, taken, variant));
      expect(state.finished).toBe(true);
      expect(state.harm).toEqual([]);
      expect(state.slips).toBe(0);
      expect(score.score).toBe(100);
      expect(score.passed).toBe(true);
    }
  });

  it.each(everyCase)("$id / $variant: needs few taps (one decision per step, at most 8 a case)", ({ id, variant }) => {
    const { taps, taken } = playHonestly(id, variant);
    expect(taps).toBeLessThanOrEqual(8);
    expect(taps).toBeLessThan(taken.length);
  });

  it.each(everyCase)("$id / $variant: every round has exactly one fully-right plan and enough wrong ones to make it a decision", ({ id, variant }) => {
    const def = getBlsScenario(id, variant);
    let state = createBlsSimulation(id, variant);
    for (let round = 0; round < 40 && !state.finished; round++) {
      const d = blsDecision(def, state, "x");
      expect(d.options.length).toBeGreaterThanOrEqual(3);
      expect(d.options.length).toBeLessThanOrEqual(1 + PLAN_DISTRACTORS);
      expect(new Set(d.options.map((o) => o.id)).size).toBe(d.options.length);
      const right = d.options.filter((o) => blsPlanIsFullyRight(state, o.actions));
      expect(right.map((o) => o.actions)).toEqual([d.correct]);
      for (const o of d.options) { expect(o.actions.length).toBeGreaterThan(0); expect(o.actions.length).toBeLessThanOrEqual(Math.max(PLAN_MAX_ACTIONS, d.correct.length)); }
      for (const a of d.correct) state = reduceBlsSimulation(state, a);
    }
    expect(state.finished).toBe(true);
  });

  it.each(everyCase)("$id / $variant: a round never runs past something the patient shows that the next choice depends on", ({ id, variant }) => {
    const def = getBlsScenario(id, variant);
    let state = createBlsSimulation(id, variant);
    for (let round = 0; round < 40 && !state.finished; round++) {
      const plan = blsCorrectPlan(def, state);
      let s = state;
      plan.forEach((a, i) => {
        const before = s.findings.filter((f) => f.decides).map((f) => `${f.key}@${f.at}`).join();
        s = reduceBlsSimulation(s, a);
        const after = s.findings.filter((f) => f.decides).map((f) => `${f.key}@${f.at}`).join();
        if (after !== before) expect(i).toBe(plan.length - 1);
      });
      state = s;
    }
  });

  it("a tap on a plan is the same as tapping its actions one by one: the run, the events and the score are identical", () => {
    const { taken } = playHonestly("child-two-rescuer-arrest", "no-shock");
    let live = createBlsSimulation("child-two-rescuer-arrest", "no-shock");
    for (const a of taken) live = reduceBlsSimulation(live, a);
    expect(replayBlsRun("child-two-rescuer-arrest", taken, "no-shock")).toEqual(live);
  });

  it("wrong plans are caught per action: a plan with a wrong action never earns full credit and is charged", () => {
    const def = getBlsScenario("adult-witnessed-collapse");
    let state = createBlsSimulation("adult-witnessed-collapse");
    const d = blsDecision(def, state, "z");
    const wrong = d.options.find((o) => o.id !== d.correct.join("+"))!;
    for (const a of wrong.actions) state = reduceBlsSimulation(state, a);
    // Order matters across steps, so a wrong action can also make a later right one a slip; it can never earn more than the right plan.
    expect(state.completed.length).toBeLessThan(d.correct.length);
    expect(state.slips + state.poor.length + state.harm.length).toBeGreaterThan(0);
  });

  it("short plan wording exists for every action and keeps the technique detail", () => {
    for (const a of Object.keys(BLS_ACTION_LABELS) as BlsAction[]) expect(BLS_ACTION_SHORT[a]).toBeTruthy();
    expect(BLS_ACTION_SHORT.ratio_15_2).toContain("15");
    expect(BLS_ACTION_SHORT.ratio_30_2).toContain("30");
    expect(BLS_ACTION_SHORT.comp_infant_two_finger).toMatch(/infant/i);
    expect(BLS_ACTION_SHORT.comp_adult).toMatch(/adult/i);
  });

  it("chooseBlsVariant avoids the one just played when there is a choice, and always returns a real twist", () => {
    for (const s of BLS_SCENARIOS) {
      const ids = blsVariantIds(s.id);
      for (const avoid of ids) for (let i = 0; i < 8; i++) {
        const v = chooseBlsVariant(s.id, avoid, () => i / 8);
        expect(ids).toContain(v);
        if (ids.length > 1) expect(v).not.toBe(avoid);
      }
    }
  });
});
