import { describe, expect, it } from "vitest";
import { BLS_ACTION_LABELS, BLS_ACTION_GROUPS, BLS_SCENARIOS, BLS_WORLD_VERSION, blsReadingChecks, blsVariantIds, blsVariantNote, createBlsSimulation, getBlsScenario, reduceBlsSimulation, replayBlsRun, scoreBlsSimulation, waitInBlsSimulation, type BlsAction, type BlsScenarioId } from "./bls-simulation-world";
import { BLS_VARIANTS } from "./bls-variants";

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

describe("BLS twists: the patient is not always the same", () => {
  const twists = BLS_SCENARIOS.flatMap((s) => blsVariantIds(s.id).filter((v) => v !== "base").map((v) => ({ id: s.id as BlsScenarioId, variant: v })));
  const play = (id: BlsScenarioId, variant: string, actions: BlsAction[]) => replayBlsRun(id, actions, variant);

  it("keeps the world version, so earlier clears and share links stay valid", () => {
    expect(BLS_WORLD_VERSION).toBe("1.0.0");
  });

  it("every situation has at least one twist, and every twist is described for clinical sign-off", () => {
    for (const s of BLS_SCENARIOS) expect((BLS_VARIANTS[s.id] ?? []).length).toBeGreaterThan(0);
    for (const t of twists) {
      const v = BLS_VARIANTS[t.id].find((x) => x.id === t.variant)!;
      expect(v.summary.length).toBeGreaterThan(40);
      expect(blsVariantNote(t.id, t.variant)).toBe(v.debrief);
    }
  });

  it("a run with no variant is the original script, and an unknown variant plays the original too", () => {
    const actions = honest("adult-witnessed-collapse");
    expect(replayBlsRun("adult-witnessed-collapse", actions)).toEqual(replayBlsRun("adult-witnessed-collapse", actions, "base"));
    expect(replayBlsRun("adult-witnessed-collapse", actions, "nope").variantId).toBe("base");
    expect(createBlsSimulation("adult-witnessed-collapse").events[0].variant).toBeUndefined();
    expect(createBlsSimulation("adult-witnessed-collapse", "no-shock").events[0].variant).toBe("no-shock");
  });

  it("findings are display-only: the original script scores exactly the same with them", () => {
    for (const s of BLS_SCENARIOS) {
      const state = replayBlsRun(s.id, honest(s.id));
      expect(state.findings.length).toBeGreaterThan(0);
      expect(scoreBlsSimulation(state).score).toBe(100);
    }
  });

  it.each(twists)("$id / $variant: following the original script by rote does not earn full marks, so the patient has to be read", ({ id, variant }) => {
    const state = play(id, variant, honest(id));
    expect(scoreBlsSimulation(state).score).toBeLessThan(100);
  });

  it("no shock advised: the shock step is gone, and pressing for one is a poor choice that is named", () => {
    const def = getBlsScenario("adult-witnessed-collapse", "no-shock");
    expect(def.stages.flatMap((s) => s.needs).some((r) => r.accepts.includes("deliver_shock"))).toBe(false);
    const upToAnalyse: BlsAction[] = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse", "comp_adult", "ratio_30_2", "attach_aed", "aed_analyse"];
    let s = play("adult-witnessed-collapse", "no-shock", upToAnalyse);
    expect(s.findings.find((f) => f.key === "aed")?.value).toContain("NO SHOCK ADVISED");
    s = reduceBlsSimulation(s, "deliver_shock");
    expect(s.poor.join(" ")).toContain("no shock is advised");
    s = reduceBlsSimulation(reduceBlsSimulation(s, "resume_cpr"), "hand_over_ems");
    expect(scoreBlsSimulation(s)).toMatchObject({ score: 90, passed: true });
    expect(blsReadingChecks(s).find((c) => c.label === "AED")).toMatchObject({ good: false });
  });

  it("a pulse felt but no normal breathing: rescue breaths and rechecking, and compressions are a poor choice", () => {
    const toCheck: BlsAction[] = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse"];
    let s = play("adult-witnessed-collapse", "pulse-felt", toCheck);
    expect(s.findings.find((f) => f.key === "pulse")?.value).toContain("Definite pulse");
    expect(s.stageId).toBe("breaths");
    const bad = reduceBlsSimulation(s, "comp_adult");
    expect(bad.poor.join(" ")).toContain("compressions are not needed");
    expect(blsReadingChecks(bad).find((c) => c.label === "Pulse")).toMatchObject({ good: false });
    s = ["open_airway", "breaths_adult_pulse", "stay_and_monitor", "hand_over_ems"].reduce((st, a) => reduceBlsSimulation(st, a as BlsAction), s);
    expect(s.finished).toBe(true);
    expect(scoreBlsSimulation(s).score).toBe(100);
    expect(blsReadingChecks(s).find((c) => c.label === "Pulse")).toMatchObject({ good: true });
  });

  it("an opioid overdose with no pulse needs compressions with breaths: breaths alone are poor, naloxone does not replace CPR", () => {
    const toCheck: BlsAction[] = ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse"];
    const s = play("opioid-overdose", "no-pulse", toCheck);
    expect(s.stageId).toBe("cpr");
    expect(reduceBlsSimulation(s, "breaths_adult_pulse").poor.join(" ")).toContain("no pulse");
  });

  it("mild choking: coughing is right, thrusts are poor, and an unhelped patient becomes severe and then needs thrusts", () => {
    for (const [id, thrust] of [["adult-choking", "abdominal_thrusts"], ["infant-choking", "back_blows"]] as const) {
      const ask = id === "adult-choking" ? "ask_choking" : "check_responsive";
      const s = play(id, "mild", [ask]);
      expect(s.stageId).toBe("cough");
      expect(reduceBlsSimulation(s, thrust).poor.length).toBe(1);
      let w = s;
      for (let i = 0; i < 6; i++) w = waitInBlsSimulation(w);
      expect(w.stageId).toBe("relieve");
      expect(w.events.some((e) => e.type === "worsened")).toBe(true);
      const done = play(id, "mild", [ask, "encourage_cough", "stay_and_monitor", "hand_over_ems"]);
      expect(done.finished).toBe(true);
      expect(scoreBlsSimulation(done).score).toBe(100);
    }
  });

  it("an infant with mild choking still treats an abdominal thrust as harmful", () => {
    const s = reduceBlsSimulation(play("infant-choking", "mild", ["check_responsive"]), "abdominal_thrusts");
    expect(s.harm.length).toBe(1);
  });

  it("an AED that advises a shock in a drowning case needs the shock, then compressions", () => {
    const s = play("drowning-child", "shock-advised", ["scene_safety", "check_responsive", "lay_flat_firm", "call_emergency", "check_breathing_pulse", "open_airway", "two_breaths_first", "comp_child", "ratio_15_2", "dry_chest", "attach_aed", "aed_analyse", "deliver_shock", "resume_cpr", "hand_over_ems"]);
    expect(s.finished).toBe(true);
    expect(scoreBlsSimulation(s).score).toBe(100);
  });

  it("the reading check does not count a finding nobody acted on, and ignores findings the next choice does not depend on", () => {
    expect(blsReadingChecks(createBlsSimulation("adult-witnessed-collapse"))).toEqual([]);
    const s = replayBlsRun("adult-witnessed-collapse", ["scene_safety", "check_responsive", "call_emergency", "send_for_aed", "check_breathing_pulse"]);
    expect(blsReadingChecks(s)).toEqual([]);
  });

  it("a no-shock case never talks about a shock that was not delivered", () => {
    for (const id of ["adult-witnessed-collapse", "child-two-rescuer-arrest", "infant-lone-rescuer-arrest", "pregnant-woman-arrest"] as const) {
      const def = getBlsScenario(id, "no-shock");
      const text = JSON.stringify(def.stages.filter((st) => st.id === "handover" || st.id === "after"));
      expect(text.toLowerCase()).not.toContain("one shock");
      expect(def.stages.find((st) => st.id === "after")?.title).toBe("After the analysis");
    }
  });
});
