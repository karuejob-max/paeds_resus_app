import { describe, expect, it } from "vitest";
import { grandfatherCreditKes, grandfatherTargetKes } from "./code-ready-grandfather";

describe("grandfathering finished learners", () => {
  it("counts BLS as the first step and ACLS as the whole fee", () => {
    expect(grandfatherTargetKes({ bls: true, acls: false })).toBe(1000);
    expect(grandfatherTargetKes({ bls: true, acls: true })).toBe(7000);
    expect(grandfatherTargetKes({ bls: false, acls: true })).toBe(7000);
    expect(grandfatherTargetKes({ bls: false, acls: false })).toBe(0);
  });
  it("adds only what is missing and never takes anything away", () => {
    expect(grandfatherCreditKes({ bls: true, acls: false }, 0)).toBe(1000);
    expect(grandfatherCreditKes({ bls: true, acls: true }, 2500)).toBe(4500);
    expect(grandfatherCreditKes({ bls: true, acls: false }, 5000)).toBe(0);
  });
});
