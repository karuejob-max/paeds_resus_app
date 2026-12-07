import { describe, expect, it } from "vitest";
import { aclsBlockReason, palsBlockReason } from "./complete-four";

describe("Complete Four sequencing messages", () => {
  it("PALS stays closed until ACLS learning, verified evidence and simulations are all done", () => {
    expect(aclsBlockReason({ cognitive: true, evidence: true, simulations: true })).toBeNull();
    const msg = aclsBlockReason({ cognitive: true, evidence: false, simulations: false })!;
    expect(msg).toContain("AHA eLearning evidence");
    expect(msg).toContain("ACLS simulations");
    expect(msg).not.toContain("learning modules");
  });
  it("NRP stays closed until PALS Phase 1 and Phase 2 are done", () => {
    expect(palsBlockReason({ cognitive: true, simulations: true })).toBeNull();
    expect(palsBlockReason({ cognitive: true, simulations: false })).toContain("Phase 2");
    expect(palsBlockReason({ cognitive: false, simulations: false })).toContain("Phase 1");
  });
});
