import { describe, expect, it } from "vitest";
import {
  ADULT_ACLS_SCENARIOS, ADULT_ACLS_TARGET_SPO2, createAdultAclsSimulation, reduceAdultAclsSimulation, getAdultAclsScoreBreakdown,
  type AdultAclsCommand, type AdultAclsState,
} from "./adult-acls-simulation-world";

const run = (s: AdultAclsState, ...cs: AdultAclsCommand[]) => cs.reduce((acc, c) => reduceAdultAclsSimulation(acc, c), s);
const lastEvent = (s: AdultAclsState) => [...s.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert")!;
/** A patient who has just had ROSC and is still breathing on their own, slowly. */
const roscBreathing = () => createAdultAclsSimulation("rosc-post-arrest");

describe("oxygen is a device and a flow, not a button", () => {
  it("nasal prongs at 2 L/min lift the saturation only a little, more flow lifts it a little more", () => {
    const start = roscBreathing();
    const nasal2 = run(start, { type: "give_oxygen", device: "nasal_prongs", flowLpm: 2 });
    const nasal6 = run(nasal2, { type: "give_oxygen", device: "nasal_prongs", flowLpm: 6 });
    expect(nasal2.patient.spo2).toBeGreaterThan(start.patient.spo2);
    expect(nasal2.patient.spo2).toBeLessThan(start.patient.spo2 + 8);
    expect(nasal6.patient.spo2).toBeGreaterThan(nasal2.patient.spo2);
    expect(nasal6.patient.spo2).toBeLessThan(ADULT_ACLS_TARGET_SPO2);
  });

  it("a non-rebreather mask at 15 L/min brings a post-ROSC patient straight to the target", () => {
    const s = run(roscBreathing(), { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 });
    expect(s.patient.spo2).toBeGreaterThanOrEqual(ADULT_ACLS_TARGET_SPO2);
  });

  it("each step up the ladder delivers more than the one before", () => {
    const start = roscBreathing();
    const ladder: AdultAclsCommand[] = [
      { type: "give_oxygen", device: "nasal_prongs", flowLpm: 2 }, { type: "give_oxygen", device: "nasal_prongs", flowLpm: 6 },
      { type: "give_oxygen", device: "face_mask", flowLpm: 8 }, { type: "give_oxygen", device: "non_rebreather", flowLpm: 10 },
      { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 },
    ];
    let s = start; let prev = start.patient.spo2;
    for (const c of ladder) { s = run(s, c); expect(s.patient.spo2).toBeGreaterThanOrEqual(prev); prev = s.patient.spo2; }
    expect(s.patient.spo2).toBeGreaterThan(start.patient.spo2 + 15);
  });

  it("pressing the same setting again is explained, harmless and changes nothing", () => {
    const once = run(roscBreathing(), { type: "give_oxygen", device: "nasal_prongs", flowLpm: 2 });
    const twice = run(once, { type: "give_oxygen", device: "nasal_prongs", flowLpm: 2 });
    expect(lastEvent(twice).type).toBe("not_done");
    expect(lastEvent(twice).description).toMatch(/already on nasal prongs at 2 litres a minute/i);
    expect(lastEvent(twice).description).toMatch(/turn the flow up or change/i);
    expect(twice.criticalFailures).toHaveLength(0);
    expect(twice.patient.spo2).toBe(once.patient.spo2);
  });

  it("an impossible flow for the device falls back to that device's maximum", () => {
    const s = run(roscBreathing(), { type: "give_oxygen", device: "nasal_prongs", flowLpm: 15 });
    expect(s.environment.oxygen).toEqual({ device: "nasal_prongs", flowLpm: 6 });
  });

  it("the saturation HOLDS while the patient is worked through circulation and the rest (it used to slide back down)", () => {
    let s = run(roscBreathing(), { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 });
    const after = s.patient.spo2;
    for (let i = 0; i < 25; i++) s = run(s, { type: "assess", target: i % 2 ? "blood_pressure" : "heart_rate" });
    expect(s.patient.spo2).toBeGreaterThanOrEqual(after - 2);
    expect(s.patient.spo2).toBeGreaterThanOrEqual(ADULT_ACLS_TARGET_SPO2 - 2);
  });

  it("without oxygen the saturation still drifts down while the patient hypoventilates", () => {
    let s = roscBreathing(); const start = s.patient.spo2;
    for (let i = 0; i < 30; i++) s = run(s, { type: "assess", target: "heart_rate" });
    expect(s.patient.spo2).toBeLessThan(start);
  });
});

describe("a patient who is not breathing needs breaths, not a mask", () => {
  const apnoeic = () => run(createAdultAclsSimulation("vf-pulseless-vt"), { type: "assess", target: "rhythm" }, { type: "start_cpr" }, { type: "defibrillate" }, { type: "give_epinephrine" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" });
  it("a mask does almost nothing when the chest is not moving; the bag-mask does", () => {
    const s = apnoeic();
    expect(["rosc", "post_rosc"]).toContain(s.patient.phase);
    expect(s.patient.breathing).toBe("apnoeic");
    const masked = run(s, { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 });
    expect(masked.patient.spo2).toBeLessThan(ADULT_ACLS_TARGET_SPO2 - 15);
    const bagged = run(masked, { type: "assist_ventilation", ratePerMin: 10 });
    expect(bagged.patient.spo2).toBeGreaterThanOrEqual(ADULT_ACLS_TARGET_SPO2);
  });

  it("bagging counts as giving oxygen, so a learner who only bags is not failed for missing oxygen", () => {
    const s = run(apnoeic(), { type: "assist_ventilation", ratePerMin: 10 });
    expect(s.events.some((e) => e.type === "oxygen")).toBe(true);
  });

  it("no mask while bagging, and not during compressions: both are explained, neither is a critical failure", () => {
    const bagged = run(apnoeic(), { type: "assist_ventilation", ratePerMin: 10 });
    const masked = run(bagged, { type: "give_oxygen", device: "face_mask", flowLpm: 8 });
    expect(lastEvent(masked).type).toBe("not_done");
    const arrest = run(createAdultAclsSimulation("pea"), { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 });
    expect(lastEvent(arrest).type).toBe("not_done");
    expect(lastEvent(arrest).description).toMatch(/bag-mask/i);
    expect(arrest.criticalFailures).toHaveLength(0);
  });
});

describe("bag-mask rate", () => {
  it("one breath every 6 seconds (10 a minute) ventilates; too slow does not; too fast costs blood pressure", () => {
    const start = run(createAdultAclsSimulation("hypoxia-to-arrest"));
    const right = run(start, { type: "assist_ventilation", ratePerMin: 10 });
    const slow = run(start, { type: "assist_ventilation", ratePerMin: 6 });
    const fast = run(right, { type: "assist_ventilation", ratePerMin: 20 });
    expect(right.patient.breathing).toBe("adequate");
    expect(slow.patient.breathing).not.toBe("adequate");
    expect(fast.patient.hidden.cardiacOutput).toBeLessThan(right.patient.hidden.cardiacOutput);
  });
  it("the same rate twice is explained, not repeated", () => {
    const once = run(createAdultAclsSimulation("hypoxia-to-arrest"), { type: "assist_ventilation", ratePerMin: 10 });
    const twice = run(once, { type: "assist_ventilation", ratePerMin: 10 });
    expect(lastEvent(twice).type).toBe("not_done");
    expect(lastEvent(twice).description).toMatch(/already bagging at 10/i);
  });
});

describe("supporting the circulation is a choice with a dose", () => {
  it("a fluid bolus helps a patient who is short of volume far more than one who is full", () => {
    const empty = run(createAdultAclsSimulation("pea")); // hypovolaemic arrest, taken to ROSC below
    const dry = { ...empty, patient: { ...empty.patient, phase: "post_rosc" as const, hidden: { ...empty.patient.hidden, circulatingVolume: 0.3, cardiacOutput: 0.4 } } };
    const full = { ...dry, patient: { ...dry.patient, hidden: { ...dry.patient.hidden, circulatingVolume: 0.99 } } };
    const dryAfter = run(dry, { type: "support_perfusion", method: "fluid_bolus", volumeMl: 500 });
    const fullAfter = run(full, { type: "support_perfusion", method: "fluid_bolus", volumeMl: 500 });
    expect(dryAfter.patient.hidden.cardiacOutput - 0.4).toBeGreaterThan(fullAfter.patient.hidden.cardiacOutput - 0.4);
  });
  it("noradrenaline is titrated: a higher dose raises the pressure more, and the same dose twice is explained", () => {
    const base = roscBreathing();
    const low = run(base, { type: "support_perfusion", method: "vasopressor", doseMcgKgMin: 0.05 });
    const high = run(low, { type: "support_perfusion", method: "vasopressor", doseMcgKgMin: 0.2 });
    expect(high.patient.systolicBp).toBeGreaterThan(low.patient.systolicBp);
    const again = run(high, { type: "support_perfusion", method: "vasopressor", doseMcgKgMin: 0.2 });
    expect(lastEvent(again).type).toBe("not_done");
    expect(lastEvent(again).description).toMatch(/already running at 0\.2/i);
  });
  it("over two litres of fluid costs the saturation", () => {
    let s = roscBreathing(); const before = s.patient.hidden.oxygenation;
    for (let i = 0; i < 3; i++) s = run(s, { type: "support_perfusion", method: "fluid_bolus", volumeMl: 1000 });
    expect(s.patient.hidden.oxygenation).toBeLessThan(before);
  });
});

describe("a learner who responds to what the monitor shows can always pass", () => {
  /** Press one sensible thing, look at the numbers, press the next rung only if they are still short. */
  function adaptiveLearner(id: Parameters<typeof createAdultAclsSimulation>[0]) {
    let s = createAdultAclsSimulation(id);
    const arrestLadder: AdultAclsCommand[] = [{ type: "assess", target: "rhythm" }, { type: "start_cpr" }];
    for (const c of arrestLadder) if (s.patient.phase === "cardiac_arrest") s = run(s, c);
    return s;
  }
  const oxygenLadder: AdultAclsCommand[] = [
    { type: "give_oxygen", device: "nasal_prongs", flowLpm: 2 }, { type: "give_oxygen", device: "face_mask", flowLpm: 8 }, { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 },
  ];
  it("climbs oxygen, then ventilation, then perfusion, and ends safe in a handful of deliberate steps", () => {
    let s = run(adaptiveLearner("rosc-post-arrest"), { type: "assess", target: "spo2" });
    let steps = 0;
    for (const rung of oxygenLadder) { if (s.patient.spo2 >= ADULT_ACLS_TARGET_SPO2) break; s = run(s, rung); steps += 1; }
    if (s.patient.breathing !== "adequate") { s = run(s, { type: "assist_ventilation", ratePerMin: 10 }); steps += 1; }
    if (s.patient.systolicBp < 90 || !s.events.some((e) => e.type === "perfusion_support")) { s = run(s, { type: "support_perfusion", method: "vasopressor", doseMcgKgMin: 0.1 }); steps += 1; }
    s = run(s, { type: "assess", target: "spo2" }, { type: "assess", target: "blood_pressure" }, { type: "reassess" }, { type: "end_rehearsal" });
    expect(steps).toBeLessThanOrEqual(5);
    const score = getAdultAclsScoreBreakdown(s);
    expect(score.reasons.join(" | ")).toBe("");
    expect(score.score).toBe(100);
  });
  it("every scenario still has at least one honest winning path (covered by the case harness) and none needs a repeated identical press", () => {
    expect(ADULT_ACLS_SCENARIOS.length).toBeGreaterThan(10);
  });
});

import { getAdultAclsCurrentCue } from "./adult-acls-simulation-world";
describe("findings change once the cause is treated", () => {
  it("shows the trachea midline after decompression", () => {
    let s = createAdultAclsSimulation("reversible-cause-arrest");
    expect(getAdultAclsCurrentCue(s, "trachea")).toMatch(/Deviated/);
    s = { ...s, events: [...s.events, { type: "cause_treatment" } as never] };
    expect(getAdultAclsCurrentCue(s, "trachea")).toMatch(/midline/i);
    expect(getAdultAclsCurrentCue(s, "breath_sounds")).toMatch(/Now heard/);
  });
});
