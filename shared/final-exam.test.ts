import { describe, expect, it } from "vitest";
import { finalExamPassed } from "./final-exam";
describe("finalExamPassed", () => {
  it("passes at 84 and above only", () => {
    expect(finalExamPassed(84)).toBe(true);
    expect(finalExamPassed(83)).toBe(false);
    expect(finalExamPassed(100)).toBe(true);
    expect(finalExamPassed(NaN)).toBe(false);
  });
});
