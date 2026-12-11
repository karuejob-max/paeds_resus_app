import { describe, expect, it } from "vitest";
import { ADULT_ACLS_CASE_DEFINITIONS } from "./adult-acls-case-definitions";
import { getAdultAclsScoreBreakdown, ADULT_ACLS_FREE_THINKING_SECONDS, ADULT_ACLS_MAX_IDLE_ADVANCE_SECONDS, advanceAdultAclsSimulation, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsCommand } from "./adult-acls-simulation-world";

const targets = ["rhythm", "pulse", "blood_pressure", "breathing", "mental_status", "spo2", "heart_rate"] as const;

describe("fair timing", () => {
  it("a learner who reads and checks everything before treating is not punished for the taps", () => {
    for (const id of ["unstable-bradycardia", "high-grade-av-block", "unstable-tachycardia", "acs-to-vf", "stable-wide-complex-tachycardia"] as const) {
      let s = createAdultAclsSimulation(id, "team_leader", "standard");
      for (let round = 0; round < 3; round++) for (const target of targets) s = reduceAdultAclsSimulation(s, { type: "assess", target } as AdultAclsCommand);
      expect(["cardiac_arrest", "failed"].includes(s.patient.phase), id).toBe(false);
      expect(s.events.some((e) => e.type === "acs_escalation" || e.type === "wct_destabilised"), id).toBe(false);
    }
  });

  it("reading time up to the free allowance costs nothing; the idle cost per action is capped", () => {
    expect(ADULT_ACLS_FREE_THINKING_SECONDS).toBeGreaterThanOrEqual(15);
    expect(ADULT_ACLS_MAX_IDLE_ADVANCE_SECONDS).toBeLessThanOrEqual(60);
  });

  it("a patient left untreated for long enough still deteriorates", () => {
    let s = createAdultAclsSimulation("unstable-bradycardia", "team_leader", "standard");
    for (let i = 0; i < 12; i++) s = advanceAdultAclsSimulation(s, ADULT_ACLS_MAX_IDLE_ADVANCE_SECONDS);
    expect(["cardiac_arrest", "failed"]).toContain(s.patient.phase);
  });

  it("every case can still be scored 100 by a learner who takes a full minute over every action", () => {
    for (const d of ADULT_ACLS_CASE_DEFINITIONS) {
      let s = createAdultAclsSimulation(d.id, "team_leader", "standard");
      for (const c of d.honestPath) {
        s = reduceAdultAclsSimulation(s, c);
        if (c.type !== "resume_cpr" && c.type !== "adjust_pacer" && c.type !== "check_pacer" && s.patient.phase !== "ended" && s.patient.phase !== "failed") s = advanceAdultAclsSimulation(s, 30);
      }
      const b = getAdultAclsScoreBreakdown(s);
      expect(b.score, `${d.id}: ${b.reasons.join(" | ")}`).toBe(100);
    }
  });
});
