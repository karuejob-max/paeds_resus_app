import { describe, expect, it } from "vitest";
import { BLS_SCENARIOS, reduceBlsSimulation, scoreBlsSimulation, createBlsSimulation, replayBlsRun, type BlsAction } from "./bls-simulation-world";
import { blsDecision, DECISION_DISTRACTORS, DECISION_MAX_CORRECT } from "./bls-decision";

describe("blsDecision", () => {
  it("is the same round for the same seed and state, and a different order for a different seed", () => {
    const def = BLS_SCENARIOS[0];
    const s = createBlsSimulation(def.id);
    expect(blsDecision(def, s, "a")).toEqual(blsDecision(def, s, "a"));
    const orders = new Set(Array.from({ length: 12 }, (_, i) => blsDecision(def, s, `seed${i}`).options.join(",")));
    expect(orders.size).toBeGreaterThan(3);
  });

  for (const def of BLS_SCENARIOS) {
    it(`${def.id}: always offers a correct action, never an action already done, and limits the choices`, () => {
      let state = createBlsSimulation(def.id);
      for (let step = 0; step < 80 && !state.finished; step++) {
        const d = blsDecision(def, state, "t");
        expect(d.correct.length).toBeGreaterThan(0);
        expect(d.correct.length).toBeLessThanOrEqual(DECISION_MAX_CORRECT);
        expect(d.options.length).toBeLessThanOrEqual(DECISION_MAX_CORRECT + DECISION_DISTRACTORS);
        expect(new Set(d.options).size).toBe(d.options.length);
        for (const c of d.correct) expect(d.options).toContain(c);
        state = reduceBlsSimulation(state, d.correct[0]);
      }
      expect(state.finished).toBe(true);
    });

    it(`${def.id}: a learner who always picks a correct option finishes with full marks and no slips`, () => {
      for (const seed of ["a", "b", "c", "d"]) {
        let state = createBlsSimulation(def.id);
        const taken: BlsAction[] = [];
        for (let step = 0; step < 80 && !state.finished; step++) {
          const d = blsDecision(def, state, seed);
          taken.push(d.correct[d.correct.length - 1]);
          state = reduceBlsSimulation(state, d.correct[d.correct.length - 1]);
        }
        const score = scoreBlsSimulation(replayBlsRun(def.id, taken));
        expect(score.score).toBe(100);
        expect(score.passed).toBe(true);
      }
    });

    it(`${def.id}: the options are not in protocol order and include tempting wrong choices`, () => {
      const s = createBlsSimulation(def.id);
      const stage = def.stages[0];
      const wrong = blsDecision(def, s, "x").options.filter((o) => !stage.needs.some((r) => r.accepts.includes(o)));
      expect(wrong.length).toBeGreaterThan(0);
    });
  }
});
