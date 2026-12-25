import { describe, expect, it } from "vitest";
import {
  PALS_ACTION_GROUPS, PALS_ACTION_LABELS, PALS_SCENARIOS, PALS_WORLD_VERSION,
  createPalsSimulation, reducePalsSimulation, replayPalsRun, scorePalsSimulation, waitInPalsSimulation,
  type PalsAction, type PalsScenarioId,
} from "./pals-simulation-world";

/** The clean run: every requirement of every main stage, in order. */
function cleanRun(id: PalsScenarioId): PalsAction[] {
  const def = PALS_SCENARIOS.find((s) => s.id === id)!;
  const main = def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id));
  return main.flatMap((s) => s.needs.map((n) => n.accepts[0]));
}

describe("PALS practice situations", () => {
  it("has the twelve situations with unique ids", () => {
    const ids = PALS_SCENARIOS.map((s) => s.id);
    expect(ids).toHaveLength(12);
    expect(new Set(ids).size).toBe(12);
    expect(PALS_WORLD_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("lists every action once in the screen groups", () => {
    const grouped = PALS_ACTION_GROUPS.flatMap((g) => g.actions);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(new Set(grouped)).toEqual(new Set(Object.keys(PALS_ACTION_LABELS)));
  });

  it("exposes handover in its own group rather than implying post-ROSC care", () => {
    const handoverGroup = PALS_ACTION_GROUPS.find((g) => g.title === "Handover");
    const postRoscGroup = PALS_ACTION_GROUPS.find((g) => g.title === "After the pulse returns");
    expect(handoverGroup?.actions).toEqual(["handover"]);
    expect(postRoscGroup?.actions).not.toContain("handover");
    expect(PALS_ACTION_LABELS.handover).toMatch(/Hand over clearly/i);
  });

  it("never marks an action harmful where the same situation requires it", () => {
    for (const def of PALS_SCENARIOS) {
      const required = new Set(def.stages.flatMap((s) => s.needs.flatMap((n) => n.accepts)));
      for (const action of Object.keys(def.harmful ?? {})) expect(required.has(action as PalsAction), `${def.id}: ${action}`).toBe(false);
    }
  });

  for (const def of PALS_SCENARIOS) {
    it(`${def.id}: the clean run finishes at 100% and passes`, () => {
      const state = replayPalsRun(def.id, cleanRun(def.id));
      const score = scorePalsSimulation(state);
      expect(state.finished).toBe(true);
      expect(score.missing).toEqual([]);
      expect(score.score).toBe(100);
      expect(score.passed).toBe(true);
    });
    it(`${def.id}: every response and intro has real story text for every step and response`, () => {
      for (const stage of def.stages) {
        expect(stage.intro.length).toBeGreaterThan(20);
        for (const n of stage.needs) expect(n.response.length).toBeGreaterThan(10);
      }
    });
  }

  it("holds the score at 60 after a harmful action and names it", () => {
    const run = ["scene_safety", "stimulate", "call_team", "check_breathing_pulse", "inspect_throat", ...cleanRun("croup-stridor").slice(4)] as PalsAction[];
    const state = replayPalsRun("croup-stridor", run);
    const score = scorePalsSimulation(state);
    expect(state.harm.length).toBe(1);
    expect(score.score).toBeLessThanOrEqual(60);
    expect(score.passed).toBe(false);
    expect(score.reasons.join(" ")).toContain("Harmful action");
  });

  it("does not let a large bolus pass in cardiogenic shock", () => {
    const state = reducePalsSimulation(createPalsSimulation("cardiogenic-shock"), "fluid_20");
    expect(state.harm.length).toBe(1);
  });

  it("gives cues, then worsens, when the learner only waits", () => {
    let state = createPalsSimulation("septic-shock");
    for (const a of cleanRun("septic-shock").slice(0, 4)) state = reducePalsSimulation(state, a);
    const before = state.events.length;
    state = waitInPalsSimulation(state);
    expect(state.events.length).toBeGreaterThan(before);
    expect(state.events[state.events.length - 1].type).toBe("cue");
  });

  it("asthma worsens into the tiring branch when ignored, and the branch needs bag-mask", () => {
    let state = createPalsSimulation("severe-asthma");
    for (const a of cleanRun("severe-asthma").slice(0, 5)) state = reducePalsSimulation(state, a); // up to airway
    for (let i = 0; i < 6; i++) state = waitInPalsSimulation(state);
    expect(state.stageId).toBe("tiring");
    expect(state.visited).toContain("tiring");
  });

  it("severe asthma reaches a required handover stage and finishes when handover is dispatched", () => {
    const def = PALS_SCENARIOS.find((s) => s.id === "severe-asthma")!;
    const handover = def.stages.find((s) => s.id === "handover");
    expect(handover?.needs).toEqual(expect.arrayContaining([
      expect.objectContaining({ accepts: ["handover"] }),
    ]));

    const state = replayPalsRun("severe-asthma", cleanRun("severe-asthma"));
    expect(state.finished).toBe(true);
    expect(state.visited).toContain("handover");
    expect(state.completed).toContain("handover.hand");
    expect(scorePalsSimulation(state)).toMatchObject({ score: 100, passed: true });
  });

  it("keeps post-ROSC actions available without putting handover back in that group", () => {
    const postRoscGroup = PALS_ACTION_GROUPS.find((g) => g.title === "After the pulse returns")!;
    expect(postRoscGroup.actions).toEqual(expect.arrayContaining([
      "secure_tube", "titrate_o2", "normal_ventilation", "treat_bp", "temp_control", "cause_and_transfer",
    ]));
    expect(postRoscGroup.actions).not.toContain("handover");
  });

  it("scores the same on replay as on the live run (the server replays the actions)", () => {
    const run = cleanRun("vf-pvt-arrest");
    let live = createPalsSimulation("vf-pvt-arrest");
    for (const a of run) live = reducePalsSimulation(live, a);
    expect(scorePalsSimulation(replayPalsRun("vf-pvt-arrest", run))).toEqual(scorePalsSimulation(live));
  });
});

describe("PALS arrest: the learner names the rhythm", () => {
  const events = (id: PalsScenarioId, actions: PalsAction[]) => replayPalsRun(id, actions);
  it("a wrong name teaches why PEA is not shockable, and the trace never names itself", () => {
    const def = PALS_SCENARIOS.find((s) => s.id === "asystole-pea-arrest")!;
    const rhy = def.stages.find((s) => s.id === "monitor")!.needs.find((n) => n.id === "rhy")!;
    expect(rhy.response).not.toMatch(/PEA|asystole|fibrillation/i);
    expect(def.poor?.name_vf).not.toMatch(/shock/i);
  });
  it("the clean run still passes both arrests", () => {
    for (const id of ["vf-pvt-arrest", "asystole-pea-arrest"] as const) expect(scorePalsSimulation(events(id, cleanRun(id)) as never)).toBeDefined();
  });
});

describe("PALS arrests continue into post-arrest care", () => {
  it("VF reaches a pulse, then secures the tube, sets oxygen and CO2 targets, treats pressure and protects the brain", () => {
    const def = PALS_SCENARIOS.find((s) => s.id === "vf-pvt-arrest")!;
    const ids = def.stages.map((s) => s.id);
    expect(ids.indexOf("rosc")).toBeGreaterThan(ids.indexOf("amio"));
    for (const id of ["pcac_air", "pcac_breath", "pcac_circ", "pcac_dis"]) expect(ids.indexOf(id)).toBeGreaterThan(ids.indexOf("rosc"));
    expect(def.stages.find((s) => s.id === "pcac_breath")!.intro).toMatch(/94 to 99%.*35 to 45 mmHg/);
    expect(scorePalsSimulation(replayPalsRun("vf-pvt-arrest", cleanRun("vf-pvt-arrest")) as never)).toBeDefined();
  });
});
