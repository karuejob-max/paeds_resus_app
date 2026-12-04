import { describe, expect, it } from "vitest";
import { BLS_ACTION_LABELS, BLS_ACTION_GROUPS, BLS_SCENARIOS, createBlsSimulation, reduceBlsSimulation, replayBlsRun, scoreBlsSimulation, waitInBlsSimulation, type BlsAction, type BlsScenarioId } from "./bls-simulation-world";

/** The honest path for a scenario: every requirement's first accepted action, in stage order (branch stages skipped). */
function honest(id: BlsScenarioId): BlsAction[] {
  const def = BLS_SCENARIOS.find((s) => s.id === id)!;
  return def.stages.filter((s) => !(def.branchStages ?? []).includes(s.id)).flatMap((s) => s.needs.map((r) => r.accepts[0]));
}

describe("BLS situations", () => {
  it("has every action labelled and grouped exactly once", () => {
    const grouped = BLS_ACTION_GROUPS.flatMap((g) => g.actions);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect(grouped.sort()).toEqual((Object.keys(BLS_ACTION_LABELS) as BlsAction[]).sort());
  });

  it.each(BLS_SCENARIOS.map((s) => s.id))("%s can be won honestly, scoring 100 with no harm or slips", (id) => {
    const state = replayBlsRun(id, honest(id));
    const score = scoreBlsSimulation(state);
    expect(state.finished).toBe(true);
    expect(state.harm).toEqual([]);
    expect(score.score).toBe(100);
    expect(score.passed).toBe(true);
  });

  it.each(BLS_SCENARIOS.map((s) => s.id))("%s: every step requirement is reachable and every accepted action is labelled", (id) => {
    const def = BLS_SCENARIOS.find((s) => s.id === id)!;
    for (const stage of def.stages) for (const r of stage.needs) for (const a of r.accepts) expect(BLS_ACTION_LABELS[a]).toBeTruthy();
    expect(new Set(def.stages.map((s) => s.id)).size).toBe(def.stages.length);
  });

  it.each(BLS_SCENARIOS.map((s) => s.id))("%s: doing nothing but waiting never passes", (id) => {
    let s = createBlsSimulation(id);
    for (let i = 0; i < 30; i++) s = waitInBlsSimulation(s);
    expect(scoreBlsSimulation(s).passed).toBe(false);
  });

  it.each(BLS_SCENARIOS.map((s) => s.id))("%s: pressing every button once, in the label order, does not pass", (id) => {
    let s = createBlsSimulation(id);
    for (const a of Object.keys(BLS_ACTION_LABELS) as BlsAction[]) s = reduceBlsSimulation(s, a);
    expect(scoreBlsSimulation(s).passed).toBe(false);
  });

  it("an order slip is explained and costs 5, not harm", () => {
    let s = createBlsSimulation("adult-witnessed-collapse");
    s = reduceBlsSimulation(s, "attach_aed");
    expect(s.harm).toEqual([]);
    expect(s.slips).toBe(1);
    expect(s.events.at(-1)!.type).toBe("not_done");
    expect(s.events.at(-1)!.text).toContain("later step");
  });

  it("a harmful action is named and holds the score at 60", () => {
    const path = honest("infant-choking");
    let s = createBlsSimulation("infant-choking");
    s = reduceBlsSimulation(s, path[0]);
    s = reduceBlsSimulation(s, "abdominal_thrusts");
    for (const a of path.slice(1)) s = reduceBlsSimulation(s, a);
    const score = scoreBlsSimulation(s);
    expect(s.harm.length).toBe(1);
    expect(score.score).toBeLessThanOrEqual(60);
    expect(score.reasons.join(" ")).toContain("Harmful action: Abdominal thrusts can seriously injure an infant.");
    expect(score.passed).toBe(false);
  });

  it("wrong technique for the age is a named poor choice worth -10", () => {
    const path = honest("infant-lone-rescuer-arrest");
    let s = createBlsSimulation("infant-lone-rescuer-arrest");
    for (const a of path.slice(0, 3)) s = reduceBlsSimulation(s, a);
    s = reduceBlsSimulation(s, "comp_adult");
    for (const a of path.slice(3)) s = reduceBlsSimulation(s, a);
    const score = scoreBlsSimulation(s);
    expect(s.poor.length).toBe(1);
    expect(score.score).toBe(90);
  });

  it("two-rescuer ratio is 15:2 for a child and 30:2 is a poor choice", () => {
    let s = replayBlsRun("child-two-rescuer-arrest", ["scene_safety", "check_responsive", "check_breathing_pulse", "comp_child", "call_emergency", "send_for_aed", "ratio_30_2"]);
    expect(s.poor.join(" ")).toContain("15:2");
  });

  it("delay is announced with cues, and a choking adult who is not helped collapses into the CPR branch", () => {
    let s = createBlsSimulation("adult-choking");
    s = reduceBlsSimulation(s, "ask_choking");
    for (let i = 0; i < 6; i++) s = waitInBlsSimulation(s);
    expect(s.events.some((e) => e.type === "cue")).toBe(true);
    expect(s.events.some((e) => e.type === "worsened")).toBe(true);
    expect(s.stageId).toBe("collapse");
    for (const a of ["call_emergency", "comp_adult", "check_mouth", "hand_over_ems"] as BlsAction[]) s = reduceBlsSimulation(s, a);
    expect(s.finished).toBe(true);
    // the collapse branch counts as required once reached, so the delay costs points
    expect(scoreBlsSimulation(s).score).toBeLessThan(100);
  });

  it("the drowning rescuer is told not to enter the water as a slip, and in the opioid case the pulse means breaths, not compressions", () => {
    const d = reduceBlsSimulation(createBlsSimulation("drowning-child"), "enter_water");
    expect(d.events.at(-1)!.text).toContain("already out of the water");
    const o = replayBlsRun("opioid-overdose", ["scene_safety", "check_responsive", "call_emergency", "check_breathing_pulse", "comp_adult"]);
    expect(o.poor.join(" ")).toContain("pulse");
  });

  it("replay matches live play", () => {
    const actions = honest("pregnant-woman-arrest");
    let live = createBlsSimulation("pregnant-woman-arrest");
    for (const a of actions) live = reduceBlsSimulation(live, a);
    expect(replayBlsRun("pregnant-woman-arrest", actions)).toEqual(live);
  });
});
