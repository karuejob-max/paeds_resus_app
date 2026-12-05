import { describe, expect, it } from "vitest";
import { handsOnPhase2Block } from "./hands-on-phase2-gate";

const base = { isHandsOn: true, programType: "bls", isAdmin: false, automatedMastery: false, recordedPhase2: false };

describe("hands-on booking needs Phase 2", () => {
  it("blocks a BLS or ACLS learner without Phase 2", () => {
    expect(handsOnPhase2Block(base)).toContain("BLS Phase 2");
    expect(handsOnPhase2Block({ ...base, programType: "acls" })).toContain("ACLS Phase 2");
  });
  it("allows automated mastery, an instructor-recorded Phase 2, admins, online sessions", () => {
    expect(handsOnPhase2Block({ ...base, automatedMastery: true })).toBeNull();
    expect(handsOnPhase2Block({ ...base, recordedPhase2: true })).toBeNull();
    expect(handsOnPhase2Block({ ...base, isAdmin: true })).toBeNull();
    expect(handsOnPhase2Block({ ...base, isHandsOn: false })).toBeNull();
  });
  it("blocks PALS like BLS and ACLS", () => {
    expect(handsOnPhase2Block({ ...base, programType: "pals" })).toContain("PALS Phase 2");
  });
  it("does not block courses with no automated Phase 2 yet", () => {
    for (const programType of ["nrp", "heartsaver", "instructor"]) expect(handsOnPhase2Block({ ...base, programType })).toBeNull();
  });
});
