import { describe, expect, it } from "vitest";
import { adultAclsEtco2, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "./adult-acls-simulation-world";

const run = (s: AdultAclsState, ...cs: AdultAclsCommand[]) => cs.reduce((acc, c) => reduceAdultAclsSimulation(acc, c), s);
const last = (s: AdultAclsState) => [...s.events].reverse().find((e) => e.type !== "time_advanced" && e.type !== "deterioration_alert")!;
const inArrest = (id: "pea" | "vf-pulseless-vt" = "pea") => run(createAdultAclsSimulation(id), { type: "start_cpr" });

describe("breaths during CPR", () => {
  it("without an advanced airway the breaths are a compression ratio, 30:2", () => {
    const s = run(inArrest(), { type: "assist_ventilation", ratio: "30:2" });
    expect(last(s).judgement).toBe("ok");
    expect(s.environment.ventilationSupport?.ratio).toBe("30:2");
  });
  it("15:2 and continuous compressions are called out", () => {
    expect(last(run(inArrest(), { type: "assist_ventilation", ratio: "15:2" })).description).toMatch(/child ratio/);
    expect(last(run(inArrest(), { type: "assist_ventilation", ratio: "continuous" })).judgement).toBe("poor_choice");
  });
  it("an older command with only a rate still counts as ordinary bagging", () => {
    expect(last(run(inArrest(), { type: "assist_ventilation", ratePerMin: 10 })).judgement).toBe("ok");
  });
  it("once an airway is in, the rate is asynchronous and a new rate is accepted", () => {
    const s = run(inArrest("vf-pulseless-vt"), { type: "assist_ventilation", ratio: "30:2" }, { type: "place_advanced_airway", airway: "supraglottic" }, { type: "assist_ventilation", ratePerMin: 10 });
    expect(last(s).judgement).toBe("ok");
    expect(s.environment.ventilationSupport?.ratio).toBeUndefined();
  });
});

describe("advanced airway and waveform capnography", () => {
  it("needs CPR first, an airway before capnography, and capnography before reading it", () => {
    expect(last(run(createAdultAclsSimulation("pea"), { type: "place_advanced_airway" })).type).toBe("not_done");
    expect(last(run(inArrest(), { type: "attach_capnography" })).type).toBe("not_done");
    expect(last(run(inArrest(), { type: "assess", target: "etco2" })).type).toBe("not_done");
  });
  it("a misplaced tube shows no trace, and is fixed by repositioning it", () => {
    let s = run(inArrest("pea"), { type: "place_advanced_airway", airway: "ett" }, { type: "attach_capnography" });
    expect(adultAclsEtco2(s)?.category).toBe("no_waveform");
    expect(run(s, { type: "interpret_capnography", reading: "low" }).events.at(-1)?.judgement).toBe("poor_choice");
    expect(last(run(s, { type: "interpret_capnography", reading: "no_waveform" })).judgement).toBe("ok");
    s = run(s, { type: "fix_airway", action: "reposition" });
    expect(adultAclsEtco2(s)?.category).not.toBe("no_waveform");
  });
  it("removing a tube that is in the right place is a poor choice", () => {
    const s = run(inArrest("vf-pulseless-vt"), { type: "place_advanced_airway", airway: "ett" }, { type: "attach_capnography" }, { type: "fix_airway", action: "replace" });
    expect(last(s).judgement).toBe("poor_choice");
  });
  it("a low trace during CPR improves once the compressions are coached, and coaching twice changes nothing", () => {
    const base = run(inArrest("vf-pulseless-vt"), { type: "place_advanced_airway", airway: "supraglottic" }, { type: "attach_capnography" });
    expect(adultAclsEtco2(base)?.category).toBe("low");
    const coached = run(base, { type: "coach_cpr" });
    expect(adultAclsEtco2(coached)?.category).toBe("adequate");
    expect(last(run(coached, { type: "coach_cpr" })).type).toBe("not_done");
  });
  it("after ROSC the number jumps and reads as a sudden rise", () => {
    const s = { ...run(inArrest("vf-pulseless-vt"), { type: "place_advanced_airway", airway: "supraglottic" }, { type: "attach_capnography" }) };
    s.patient = { ...s.patient, phase: "rosc" };
    expect(adultAclsEtco2(s)?.category).toBe("sudden_rise");
  });
  it("a misplaced tube starves the patient of ventilation", () => {
    const bad = run(inArrest("asystole"), { type: "assist_ventilation", ratio: "30:2" }, { type: "place_advanced_airway", airway: "ett" }, { type: "assist_ventilation", ratePerMin: 10 });
    expect(bad.patient.hidden.ventilation).toBeLessThan(0.2);
    expect(run(bad, { type: "fix_airway" }).patient.hidden.ventilation).toBeGreaterThan(0.5);
  });
});
