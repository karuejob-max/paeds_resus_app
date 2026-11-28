import { describe, expect, it } from "vitest";
import { EMERGENCY_PREPAREDNESS_CHAIN, ILSP_LEARNING_PHASES } from "./emergency-preparedness-chain";

describe("Emergency Preparedness Chain", () => {
  it("keeps the approved order and ends by feeding back into education", () => {
    expect(EMERGENCY_PREPAREDNESS_CHAIN.map(s => s.key)).toEqual(["education", "competence", "confidence", "systems", "response", "debrief"]);
  });
  it("keeps the four competency phases in order", () => {
    expect(ILSP_LEARNING_PHASES.map(p => p.key)).toEqual(["bls_cognitive", "acls_prework", "acls_phase2", "phase3"]);
  });
});
