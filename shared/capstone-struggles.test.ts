import { describe, expect, it } from "vitest";
import { summariseCapstoneStruggles } from "./capstone-struggles";

describe("summariseCapstoneStruggles", () => {
  it("ranks phases by fail rate and counts each missed step once per failed attempt", () => {
    const out = summariseCapstoneStruggles([
      { programType: "acls", phase: "vf", passed: false, missingCritical: ["Shock", "Shock"], misplaced: ["Epinephrine"] },
      { programType: "acls", phase: "vf", passed: false, missingCritical: ["Shock"], misplaced: [] },
      { programType: "acls", phase: "vf", passed: true, missingCritical: [], misplaced: ["Airway"] },
      { programType: "bls", phase: "adult", passed: true, missingCritical: [], misplaced: [] },
    ]);
    expect(out[0]).toMatchObject({ programType: "acls", phase: "vf", attempts: 3, failed: 2, failRate: 67 });
    expect(out[0].missedCritical).toEqual([{ step: "Shock", attempts: 2, share: 100 }]);
    expect(out[0].misordered).toEqual([{ step: "Epinephrine", attempts: 1, share: 50 }]);
    expect(out[1]).toMatchObject({ programType: "bls", failRate: 0, missedCritical: [] });
  });
});
