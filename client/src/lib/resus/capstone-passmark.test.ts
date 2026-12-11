import { describe, expect, it } from "vitest";
import { CAPSTONE_PASS_PERCENT, reviewCapstoneOrder } from "@shared/capstone-passmark";
import { ACLS_CAPSTONE_SCENARIOS, calculateACLSScore } from "./acls-capstone";
import { BLS_CAPSTONE_SCENARIOS, calculateBLSScore } from "./bls-capstone";

describe("capstone pass mark", () => {
  it("is 70%", () => expect(CAPSTONE_PASS_PERCENT).toBe(70));

  it("passes a fully correct order", () => {
    const phase = Object.keys(ACLS_CAPSTONE_SCENARIOS)[0] as keyof typeof ACLS_CAPSTONE_SCENARIOS;
    const result = calculateACLSScore(phase, [...ACLS_CAPSTONE_SCENARIOS[phase].correctOrder]);
    expect(result.score).toBe(100);
    expect(result.passed).toBe(true);
  });

  it("never passes an order scoring below 70%", () => {
    const phase = Object.keys(BLS_CAPSTONE_SCENARIOS)[0] as keyof typeof BLS_CAPSTONE_SCENARIOS;
    const correct = [...BLS_CAPSTONE_SCENARIOS[phase].correctOrder];
    const candidates: string[][] = [[...correct].reverse()];
    for (let i = 0; i < correct.length; i++) candidates.push([...correct.slice(i), ...correct.slice(0, i)]);
    for (let i = 0; i + 1 < correct.length; i++) { const o = [...correct]; [o[i], o[i + 1]] = [o[i + 1], o[i]]; candidates.push(o); }
    const results = candidates.map((order) => calculateBLSScore(phase, order));
    for (const r of results) expect(r.passed).toBe(r.score >= 70);
    expect(results.some((r) => r.score < 70)).toBe(true);
  });

  it("names missing critical steps and steps placed well out of order", () => {
    expect(reviewCapstoneOrder(["a", "b", "c", "d"], ["a", "d"], ["c", "b", "a"])).toEqual({ missingCritical: ["d"], misplaced: ["c", "a"] });
  });
});
