import { describe, expect, it } from "vitest";
import { adultAclsEtco2, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "./adult-acls-simulation-world";

const run = (s: AdultAclsState, ...cs: AdultAclsCommand[]) => cs.reduce((a, c) => reduceAdultAclsSimulation(a, c), s);
const vfRosc = () => run(createAdultAclsSimulation("vf-pulseless-vt"), { type: "assess", target: "rhythm" }, { type: "start_cpr" }, { type: "defibrillate" }, { type: "give_epinephrine" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" }, { type: "give_antiarrhythmic" }, { type: "defibrillate" });
const nonShockRosc = (id: "hyperkalaemia-arrest" | "hypothermia-arrest", cause: string, cue: string) => run(createAdultAclsSimulation(id), { type: "assess", target: "rhythm" }, { type: "start_cpr" }, { type: "assess", target: cue } as AdultAclsCommand, { type: "give_epinephrine" }, { type: "treat_reversible_cause", cause } as AdultAclsCommand, { type: "resume_cpr" }, { type: "resume_cpr" }, { type: "reassess" });

describe("clinical review fixes", () => {
  it("the pulse comes back with saturation in the low-to-mid 80s, not the 50s or 60s", () => {
    const s = vfRosc();
    expect(["rosc", "post_rosc"]).toContain(s.patient.phase);
    expect(s.patient.spo2).toBeGreaterThanOrEqual(80);
    expect(s.patient.spo2).toBeLessThanOrEqual(90);
  });
  it("hyperkalaemia and hypothermia come back slow but not at 42 or 30", () => {
    expect(nonShockRosc("hyperkalaemia-arrest", "hyperkalaemia", "airway_history").patient.heartRate).toBe(52);
    expect(nonShockRosc("hypothermia-arrest", "hypothermia", "airway_history").patient.heartRate).toBe(40);
  });
  it("no ROSC after one cycle in a non-shockable arrest", () => {
    const s = run(createAdultAclsSimulation("pea"), { type: "assess", target: "rhythm" }, { type: "start_cpr" }, { type: "give_epinephrine" }, { type: "reassess" });
    expect(s.patient.phase).toBe("cardiac_arrest");
  });
  it("the capnography rise during compressions stays under 40; 40 and above belongs to ROSC", () => {
    let s = run(createAdultAclsSimulation("asystole"), { type: "assess", target: "rhythm" }, { type: "start_cpr" }, { type: "give_epinephrine" }, { type: "resume_cpr" }, { type: "resume_cpr" }, { type: "place_advanced_airway", airway: "ett" } as AdultAclsCommand, { type: "attach_capnography" });
    s = { ...s, patient: { ...s.patient, hidden: { ...s.patient.hidden, probabilityOfRosc: 0.9 } } };
    const r = adultAclsEtco2(s);
    if (r) expect(r.mmHg).toBeLessThan(40);
  });
  it("oxygen can be turned down when the saturation is above 98 after ROSC, and lands inside 90 to 98", () => {
    let s = vfRosc();
    s = { ...s, patient: { ...s.patient, hidden: { ...s.patient.hidden, oxygenation: 0.97, oxygenDebt: 0 } } };
    s = run(s, { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 }, { type: "assist_ventilation", ratePerMin: 10 });
    expect(s.patient.spo2).toBeGreaterThan(98);
    const before = s.patient.spo2;
    s = run(s, { type: "reduce_oxygen" });
    expect(s.patient.spo2).toBeLessThan(before);
    expect(s.patient.spo2).toBeGreaterThanOrEqual(90);
    expect(s.patient.spo2).toBeLessThanOrEqual(98);
    expect(s.events.some((e) => e.code === "oxygen.titrated")).toBe(true);
  });
  it("turning oxygen down is refused when the saturation is already inside the window", () => {
    const s = run(vfRosc(), { type: "give_oxygen", device: "nasal_prongs", flowLpm: 4 }, { type: "reduce_oxygen" });
    expect(s.events[s.events.length - 1].type).toBe("not_done");
  });
});

describe("critical care plan follows the 12-lead", () => {
  const planFor = (s: AdultAclsState, items: string[]) => run(s, { type: "assess", target: "mental_status" } as AdultAclsCommand, { type: "obtain_ecg" }, { type: "plan_critical_care", items } as AdultAclsCommand);
  it("hypothermia (no ST elevation): angiography is not required", () => {
    let s = nonShockRosc("hypothermia-arrest", "hypothermia", "airway_history");
    s = run(s, { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 }, { type: "assist_ventilation", ratePerMin: 10 }, { type: "support_perfusion", method: "fluid", volumeMl: 1000 } as AdultAclsCommand, { type: "reassess" });
    const p = planFor(s, ["icu_transfer", "temperature_control", "glucose", "eeg", "ct_head", "seizures", "neuro_review"]);
    expect(p.events[p.events.length - 1].type, p.events[p.events.length - 1].description).toBe("critical_care_plan");
    expect(p.events[p.events.length - 1].correct).toBe(true);
  });
});

describe("pacing", () => {
  const start = () => run(createAdultAclsSimulation("high-grade-av-block"), { type: "assess", target: "rhythm" }, { type: "pace" });
  const up = (s: AdultAclsState, n: number) => run(s, ...Array.from({ length: n }, () => ({ type: "adjust_pacer", deltaMa: 10 }) as AdultAclsCommand));
  const last = (s: AdultAclsState) => s.events[s.events.length - 1];
  it("starting the pacer alone captures nothing: the rate stays slow", () => {
    const s = start();
    expect(s.patient.heartRate).toBe(30);
    expect(last(run(s, { type: "check_pacer", kind: "electrical" })).code).toBe("pacing.check.electrical.none");
  });
  it("electrical capture comes before mechanical capture: a QRS without a pulse", () => {
    const s = up(start(), 3); // 50 mA
    expect(s.patient.heartRate).toBe(70);
    expect(last(run(s, { type: "check_pacer", kind: "electrical" })).code).toBe("pacing.check.electrical.captured");
    expect(last(run(s, { type: "check_pacer", kind: "mechanical" })).code).toBe("pacing.check.mechanical.none");
    expect(s.patient.systolicBp).toBeLessThan(90);
  });
  it("full capture at 60 mA, then 10 mA above secures it; sitting on the threshold or far above does not", () => {
    let s = up(start(), 4);
    s = run(s, { type: "check_pacer", kind: "electrical" });
    expect(last(run(s, { type: "check_pacer", kind: "mechanical" })).code).toBe("pacing.check.mechanical.captured");
    s = run(s, { type: "check_pacer", kind: "mechanical" });
    const secured = run(s, { type: "adjust_pacer", deltaMa: 10 }, { type: "check_pacer", kind: "mechanical" });
    expect(last(secured).type).toBe("pacing_secured");
    const tooHigh = run(s, { type: "adjust_pacer", deltaMa: 10 }, { type: "adjust_pacer", deltaMa: 10 }, { type: "adjust_pacer", deltaMa: 10 }, { type: "check_pacer", kind: "mechanical" });
    expect(last(tooHigh).type).not.toBe("pacing_secured");
  });
  it("turning the current back below threshold loses the capture", () => {
    const s = run(up(start(), 4), { type: "adjust_pacer", deltaMa: -10 }, { type: "adjust_pacer", deltaMa: -10 });
    expect(s.patient.heartRate).toBe(30);
  });
});

describe("pacing that never captures, and analgesia", () => {
  const up = (s: AdultAclsState, n: number) => run(s, ...Array.from({ length: n }, () => ({ type: "adjust_pacer", deltaMa: 10 }) as AdultAclsCommand));
  const last = (s: AdultAclsState) => s.events[s.events.length - 1];
  const start = () => run(createAdultAclsSimulation("pacing-failure"), { type: "assess", target: "rhythm" }, { type: "give_sedation", drug: "analgesia" }, { type: "pace" });
  it("electrical capture comes but no pulse, and at maximum output pacing is declared failed", () => {
    const s = up(start(), 12); // 140 mA
    expect(last(run(s, { type: "check_pacer", kind: "electrical" })).code).toBe("pacing.check.electrical.captured");
    const f = run(s, { type: "check_pacer", kind: "mechanical" });
    expect(last(f).type).toBe("pacing_failed");
    expect(f.patient.systolicBp).toBeLessThan(90);
  });
  it("calcium lets the heart capture, and the output is then set 10 mA above the new level", () => {
    let s = run(up(start(), 12), { type: "give_calcium" });
    s = run(s, ...Array.from({ length: 5 }, () => ({ type: "adjust_pacer", deltaMa: -10 }) as AdultAclsCommand)); // 90 mA
    s = run(s, { type: "check_pacer", kind: "electrical" }, { type: "check_pacer", kind: "mechanical" }, { type: "adjust_pacer", deltaMa: 10 }, { type: "check_pacer", kind: "mechanical" });
    expect(last(s).type).toBe("pacing_secured");
  });
  it("calcium is refused where there is no high potassium", () => {
    const s = run(createAdultAclsSimulation("high-grade-av-block"), { type: "give_calcium" });
    expect(last(s).type).toBe("not_done");
  });
  it("sedation is refused for an unresponsive patient and accepted for an awake one", () => {
    expect(last(run(createAdultAclsSimulation("vf-pulseless-vt"), { type: "give_sedation", drug: "sedation" })).type).toBe("not_done");
    expect(last(run(createAdultAclsSimulation("high-grade-av-block"), { type: "give_sedation", drug: "sedation" })).type).toBe("sedation");
  });
});

import { epinephrineTiming } from "./acls-code-cycle";
describe("epinephrine every 3 to 5 minutes", () => {
  it("classifies the time since the last dose", () => {
    const ev = [{ code: "medication.epinephrine", timestamp: 100 }];
    expect(epinephrineTiming([], 50).state).toBe("none");
    expect(epinephrineTiming(ev, 200).state).toBe("too_soon");
    expect(epinephrineTiming(ev, 300).state).toBe("window");
    expect(epinephrineTiming(ev, 450).state).toBe("overdue");
  });
  it("explains, without a penalty, a repeat dose that comes too soon", () => {
    let s = createAdultAclsSimulation("pea");
    s = reduceAdultAclsSimulation(s, { type: "give_epinephrine" });
    const n = s.events.filter((e) => e.code === "medication.epinephrine").length;
    s = reduceAdultAclsSimulation(s, { type: "give_epinephrine" });
    expect(s.events.filter((e) => e.code === "medication.epinephrine").length).toBe(n);
    expect(s.events[s.events.length - 1].description).toMatch(/every 3 to 5 minutes/);
    expect(s.criticalFailures).toHaveLength(0);
  });
});

describe("shock energy", () => {
  const ready = () => ["start_cpr", "give_oxygen"].reduce((st, t) => reduceAdultAclsSimulation(st, { type: t } as never), reduceAdultAclsSimulation(createAdultAclsSimulation("vf-pulseless-vt"), { type: "assess", target: "rhythm" } as never));
  it("refuses an energy below the biphasic range, and a later shock lower than the last, without penalty", () => {
    let s = ready();
    s = reduceAdultAclsSimulation(s, { type: "defibrillate", joules: 50 });
    expect(s.events.some((e) => e.type === "defibrillation")).toBe(false);
    expect(s.events[s.events.length - 1].description).toMatch(/too low/);
    s = reduceAdultAclsSimulation(s, { type: "defibrillate", joules: 200 });
    expect(s.events.filter((e) => e.type === "defibrillation")[0].joules).toBe(200);
    expect(s.criticalFailures).toHaveLength(0);
  });
  it("still accepts a shock with no energy chosen", () => {
    const s = reduceAdultAclsSimulation(ready(), { type: "defibrillate" });
    expect(s.events.some((e) => e.type === "defibrillation")).toBe(true);
  });
});

describe("cardioversion energy (2025 AHA)", () => {
  const prepared = (id: Parameters<typeof createAdultAclsSimulation>[0]) => reduceAdultAclsSimulation(reduceAdultAclsSimulation(createAdultAclsSimulation(id), { type: "assess", target: "rhythm" } as never), { type: "prepare_synchronized_cardioversion" });
  it("refuses a first shock below the recommended energy, explaining it, without penalty", () => {
    let s = prepared("unstable-tachycardia");
    s = reduceAdultAclsSimulation(s, { type: "synchronized_cardioversion", joules: 50 });
    expect(s.events.some((e) => e.type === "cardioversion")).toBe(false);
    expect(s.events[s.events.length - 1].description).toMatch(/100 J/);
    expect(s.criticalFailures).toHaveLength(0);
    s = reduceAdultAclsSimulation(s, { type: "synchronized_cardioversion", joules: 100 });
    expect(s.events.some((e) => e.type === "cardioversion")).toBe(true);
  });
  it("still works with no energy chosen", () => {
    const s = reduceAdultAclsSimulation(prepared("unstable-tachycardia"), { type: "synchronized_cardioversion" });
    expect(s.events.some((e) => e.type === "cardioversion")).toBe(true);
  });
});

describe("torsades: unstable polymorphic VT", () => {
  const start = () => reduceAdultAclsSimulation(createAdultAclsSimulation("torsades-unstable"), { type: "assess", target: "rhythm" } as never);
  it("refuses synchronized cardioversion and accepts an unsynchronized shock", () => {
    let s = reduceAdultAclsSimulation(reduceAdultAclsSimulation(start(), { type: "prepare_synchronized_cardioversion" }), { type: "synchronized_cardioversion" });
    expect(s.events.some((e) => e.type === "cardioversion")).toBe(false);
    expect(s.criticalFailures).toHaveLength(0);
    s = reduceAdultAclsSimulation(s, { type: "defibrillate", joules: 200 });
    expect(s.patient.rhythm).toBe("sinus_rhythm");
  });
  it("magnesium after the shock is recorded and lowers the chance of recurrence", () => {
    const a = reduceAdultAclsSimulation(start(), { type: "defibrillate" });
    const b = reduceAdultAclsSimulation(a, { type: "give_magnesium" });
    expect(b.events.some((e) => e.type === "magnesium")).toBe(true);
    expect(b.patient.hidden.probabilityOfReArrest).toBeLessThan(a.patient.hidden.probabilityOfReArrest);
  });
  it("refuses magnesium in an unrelated case", () => {
    const s = reduceAdultAclsSimulation(createAdultAclsSimulation("unstable-tachycardia"), { type: "give_magnesium" });
    expect(s.events.some((e) => e.type === "magnesium")).toBe(false);
  });
});

describe("opioid overdose", () => {
  const start = () => reduceAdultAclsSimulation(createAdultAclsSimulation("opioid-overdose"), { type: "assess", target: "breathing" } as never);
  it("naloxone improves the breathing, once, and is refused where there is no opioid problem", () => {
    const a = start();
    const b = reduceAdultAclsSimulation(a, { type: "give_naloxone" });
    expect(b.events.some((e) => e.type === "naloxone")).toBe(true);
    expect(b.patient.hidden.ventilation).toBeGreaterThan(a.patient.hidden.ventilation);
    const c = reduceAdultAclsSimulation(b, { type: "give_naloxone" });
    expect(c.events.filter((e) => e.type === "naloxone")).toHaveLength(1);
    const d = reduceAdultAclsSimulation(createAdultAclsSimulation("pea"), { type: "give_naloxone" });
    expect(d.events.some((e) => e.type === "naloxone")).toBe(false);
  });
});
