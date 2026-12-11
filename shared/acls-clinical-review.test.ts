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
  it("raises the displayed rate to the paced rate", () => {
    const s = run(createAdultAclsSimulation("high-grade-av-block"), { type: "assess", target: "rhythm" }, { type: "pace" });
    expect(s.patient.heartRate).toBeGreaterThanOrEqual(70);
  });
});
