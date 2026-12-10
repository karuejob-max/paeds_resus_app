import { describe, expect, it } from "vitest";
import { createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand, type AdultAclsState } from "./adult-acls-simulation-world";
import { rhythmTrace } from "./acls-narrative";

const run = (s: AdultAclsState, ...c: AdultAclsCommand[]) => c.reduce((a, x) => reduceAdultAclsSimulation(a, x), s);
const last = (s: AdultAclsState, type: string) => [...s.events].reverse().find((e) => e.type === type);

describe("rhythm identification", () => {
  it("never names the rhythm in the trace", () => {
    for (const r of ["pulseless_electrical_activity", "ventricular_fibrillation", "asystole", "sinus_rhythm"]) expect(rhythmTrace(r, 90)).not.toMatch(/PEA|fibrillation|asystole|sinus/i);
  });
  it("gives no therapy hint when the learner gets it wrong", () => {
    const s = run(createAdultAclsSimulation("pea", "team_leader", "standard"), { type: "start_cpr" }, { type: "assess", target: "rhythm" }, { type: "identify_rhythm", rhythm: "ventricular_fibrillation" });
    const e = last(s, "rhythm_identified")!;
    expect(e.correct).toBe(false);
    expect(e.description).not.toMatch(/shock/i);
    expect(e.pressed).toMatch(/identify_rhythm/);
  });
  it("is refused before the monitor is on", () => {
    const s = run(createAdultAclsSimulation("pea", "team_leader", "standard"), { type: "identify_rhythm", rhythm: "asystole" });
    expect(last(s, "rhythm_identified")).toBeUndefined();
  });
});

describe("ordering", () => {
  it("does not penalise CPR given before the monitor is on", () => {
    const s = run(createAdultAclsSimulation("pea", "team_leader", "standard"), { type: "start_cpr" }, { type: "assess", target: "rhythm" });
    expect(s.events.find((e) => e.pressed?.startsWith("start_cpr"))).toBeTruthy();
  });
});

import { getAdultAclsCaseDefinition } from "./adult-acls-case-definitions";
describe("transfer to critical care", () => {
  const rosc = () => run(createAdultAclsSimulation("pea", "team_leader", "standard"), ...getAdultAclsCaseDefinition("pea").honestPath.filter((c) => c.type !== "end_rehearsal"), { type: "obtain_ecg" }, { type: "assess", target: "mental_status" });
  it("names exactly what a missing plan item is and rejects unsafe items", () => {
    const s = run(rosc(), { type: "plan_critical_care", items: ["icu_transfer", "hyperventilate"] });
    const e = last(s, "critical_care_plan")!;
    expect(e.correct).toBe(false);
    expect(e.description).toMatch(/temperature/i);
    expect(e.description).toMatch(/hyperventilating/i);
  });
  it("accepts a full plan", () => {
    const base = rosc();
    const coma = base.patient.mentalStatus === "unresponsive" || base.patient.mentalStatus === "altered";
    const items = coma ? ["icu_transfer", "temperature_control", "glucose", "eeg", "ct_head", "seizures", "neuro_review", "pci"] : ["icu_transfer", "glucose", "pci"];
    const e = last(run(base, { type: "plan_critical_care", items: items as never }), "critical_care_plan")!;
    expect(e.correct).toBe(true);
  });
});
