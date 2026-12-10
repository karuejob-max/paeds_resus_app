import { describe, expect, it } from "vitest";
import { ADULT_ACLS_SCENARIOS, createAdultAclsSimulation, getAdultAclsCurrentCue, reduceAdultAclsSimulation, adultAclsPostRoscMissing, type AdultAclsCommand, type AdultAclsState } from "./adult-acls-simulation-world";
import { getAdultAclsCaseDefinition } from "./adult-acls-case-definitions";

const run = (s: AdultAclsState, ...c: AdultAclsCommand[]) => c.reduce((a, x) => reduceAdultAclsSimulation(a, x), s);
const honest = (id: string, skipEnd = true) => run(createAdultAclsSimulation(id as never, "team_leader", "standard"), ...getAdultAclsCaseDefinition(id as never).honestPath.filter((c) => !(skipEnd && c.type === "end_rehearsal")));

describe("findings after the cause is treated", () => {
  it("history never changes, so the family's account stays the same", () => {
    const s = honest("pea");
    expect(String(getAdultAclsCurrentCue(s, "airway_history"))).not.toMatch(/Improving since/);
  });
  it("no finding anywhere is replaced by a vague line", () => {
    for (const sc of ADULT_ACLS_SCENARIOS) {
      const s = honest(sc.id);
      for (const t of ["breath_sounds", "trachea", "neck_veins", "bleeding", "airway_history"] as const) expect(String(getAdultAclsCurrentCue(s, t))).not.toMatch(/Improving since/);
    }
  });
});

describe("handover waits for immediate post-arrest care", () => {
  it("is refused until oxygen, ventilation, blood pressure support and a reassessment are done", () => {
    const arrested = run(createAdultAclsSimulation("pea", "team_leader", "standard"), ...getAdultAclsCaseDefinition("pea").honestPath.filter((c) => !["end_rehearsal", "reassess", "support_perfusion", "assist_ventilation"].includes(c.type)), { type: "reassess" });
    if (arrested.patient.phase === "post_rosc" || arrested.patient.phase === "rosc") {
      expect(adultAclsPostRoscMissing(arrested).length).toBeGreaterThan(0);
      const tried = run(arrested, { type: "plan_critical_care", items: ["icu_transfer"] });
      expect(tried.events.at(-1)?.type).toBe("not_done");
    }
  });
  it("is allowed after the care is done", () => {
    const s = honest("pea");
    expect(adultAclsPostRoscMissing(s)).toEqual(["a 12-lead ECG"]);
    expect(adultAclsPostRoscMissing(run(s, { type: "obtain_ecg" }, { type: "assess", target: "mental_status" }))).toEqual([]);
  });
});

describe("the best possible care reaches the target", () => {
  it("full oxygen with bag breaths brings every scenario to a saturation of at least 94", () => {
    for (const sc of ADULT_ACLS_SCENARIOS) {
      let s = honest(sc.id);
      s = run(s, { type: "assist_ventilation", ratePerMin: 10 }, { type: "reassess" }, { type: "reassess" }, { type: "reassess" }, { type: "reassess" });
      expect(s.patient.spo2, sc.id).toBeGreaterThanOrEqual(94);
    }
  });
});

describe("one check reads every bedside vital", () => {
  it("a single reassessment refreshes saturation, pressure, rate, breathing and mental state", () => {
    let s = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
    s = run(s, { type: "assess", target: "spo2" }, { type: "assess", target: "blood_pressure" }, { type: "give_oxygen", device: "non_rebreather", flowLpm: 15 }, { type: "reassess" });
    const o = s.observations as Record<string, unknown>;
    expect(o.spo2).toBe(s.patient.spo2);
    expect(o.blood_pressure).toBe(s.patient.systolicBp);
    expect(o.breathing).toBeDefined();
    expect(o.mental_status).toBeDefined();
  });
  it("a second bolus is one press and the log remembers the dose", () => {
    let s = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
    s = run(s, { type: "support_perfusion", method: "fluid_bolus", volumeMl: 500 });
    expect(s.events.some((e) => /method=fluid_bolus.*volumeMl=500/.test(e.pressed ?? ""))).toBe(true);
  });
});
