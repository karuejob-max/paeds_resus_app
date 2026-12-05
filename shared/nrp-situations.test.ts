import { describe, expect, it } from "vitest";
import {
  NRP_ACTION_GROUPS, NRP_ACTION_LABELS, NRP_SITUATIONS, NRP_SITUATIONS_VERSION,
  createNrpSituation, reduceNrpSituation, replayNrpSituation, scoreNrpSituation, waitInNrpSituation,
  type NrpAction, type NrpSituationId,
} from "./nrp-situations";

/** The clean run: every requirement of every main stage, in order. */
function cleanRun(id: NrpSituationId): NrpAction[] {
  const def = NRP_SITUATIONS.find((s) => s.id === id)!;
  const main = def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id));
  return main.flatMap((s) => s.needs.map((n) => n.accepts[0]));
}

describe("NRP practice situations", () => {
  it("has the ten situations with unique ids", () => {
    const ids = NRP_SITUATIONS.map((s) => s.id);
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    expect(NRP_SITUATIONS_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("lists every action once in the screen groups", () => {
    const grouped = NRP_ACTION_GROUPS.flatMap((g) => g.actions);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(new Set(grouped)).toEqual(new Set(Object.keys(NRP_ACTION_LABELS)));
  });

  it("never marks an action harmful where the same situation requires it", () => {
    for (const def of NRP_SITUATIONS) {
      const required = new Set(def.stages.flatMap((s) => s.needs.flatMap((n) => n.accepts)));
      for (const action of Object.keys(def.harmful ?? {})) expect(required.has(action as NrpAction), `${def.id}: ${action}`).toBe(false);
    }
  });

  for (const def of NRP_SITUATIONS) {
    it(`${def.id}: the clean run finishes at 100% and passes`, () => {
      const state = replayNrpSituation(def.id, cleanRun(def.id));
      const score = scoreNrpSituation(state);
      expect(state.finished).toBe(true);
      expect(score.missing).toEqual([]);
      expect(score.score).toBe(100);
      expect(score.passed).toBe(true);
    });
    it(`${def.id}: every response and intro has real story text for every step and response`, () => {
      for (const stage of def.stages) {
        expect(stage.intro.length).toBeGreaterThan(15);
        for (const n of stage.needs) expect(n.response.length).toBeGreaterThan(10);
      }
    });
  }

  it("holds the score at 60 after routine tracheal suction in a meconium baby and names it", () => {
    const run = cleanRun("meconium-non-vigorous");
    const withHarm = ["tracheal_suction" as NrpAction, ...run];
    const state = replayNrpSituation("meconium-non-vigorous", withHarm);
    const score = scoreNrpSituation(state);
    expect(state.harm.length).toBe(1);
    expect(score.score).toBeLessThanOrEqual(60);
    expect(score.passed).toBe(false);
  });

  it("does not let compressions start before ventilation is effective", () => {
    const state = reduceNrpSituation(createNrpSituation("ppv-not-working"), "compressions_3_1");
    expect(state.poor.length).toBe(1);
  });

  it("gives cues when the learner only waits", () => {
    let state = createNrpSituation("term-apnoeic-initial-steps");
    const before = state.events.length;
    state = waitInNrpSituation(state);
    expect(state.events.length).toBeGreaterThan(before);
    expect(state.events[state.events.length - 1].type).toBe("cue");
  });

  it("scores the same on replay as on the live run", () => {
    const run = cleanRun("epinephrine-case");
    let live = createNrpSituation("epinephrine-case");
    for (const a of run) live = reduceNrpSituation(live, a);
    expect(scoreNrpSituation(replayNrpSituation("epinephrine-case", run))).toEqual(scoreNrpSituation(live));
  });
});
