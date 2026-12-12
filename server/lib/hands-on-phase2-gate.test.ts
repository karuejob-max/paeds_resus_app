import { describe, expect, it } from "vitest";
import { blsFirstBlock, handsOnPhase2Block } from "./hands-on-phase2-gate";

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
    for (const programType of ["heartsaver", "instructor"]) expect(handsOnPhase2Block({ ...base, programType })).toBeNull();
  });
});

describe("ACLS and PALS hands-on booking needs BLS Phase 2 first", () => {
  const bls = { isHandsOn: true, programType: "acls", isAdmin: false, blsPhase2Complete: false };
  it("blocks ACLS and PALS without BLS Phase 2", () => {
    expect(blsFirstBlock(bls)).toContain("BLS Phase 2");
    expect(blsFirstBlock({ ...bls, programType: "pals" })).toContain("PALS hands-on");
  });
  it("allows BLS Phase 2 done, admins, online sessions, and other courses", () => {
    expect(blsFirstBlock({ ...bls, blsPhase2Complete: true })).toBeNull();
    expect(blsFirstBlock({ ...bls, isAdmin: true })).toBeNull();
    expect(blsFirstBlock({ ...bls, isHandsOn: false })).toBeNull();
    for (const programType of ["bls", "nrp", "heartsaver"]) expect(blsFirstBlock({ ...bls, programType })).toBeNull();
  });
});
