import { describe, expect, it } from "vitest";
import { angoffSummary, cutToCorrect } from "./acls-angoff";

describe("angoff", () => {
  it("averages reviewer chances per item, then across items", () => {
    const s = angoffSummary([{ itemId: "a", reviewerId: 1, p: 80 }, { itemId: "a", reviewerId: 2, p: 60 }, { itemId: "b", reviewerId: 1, p: 90 }]);
    expect(s.cutPercent).toBe(80);
    expect(s.itemsRated).toBe(2);
    expect(s.reviewers).toBe(2);
  });
  it("flags big reviewer disagreement and ignores invalid ratings", () => {
    const s = angoffSummary([{ itemId: "a", reviewerId: 1, p: 95 }, { itemId: "a", reviewerId: 2, p: 50 }, { itemId: "a", reviewerId: 3, p: 500 }]);
    expect(s.disagreements).toEqual([{ itemId: "a", min: 50, max: 95 }]);
  });
  it("returns null when nothing is rated and can filter by item", () => {
    expect(angoffSummary([]).cutPercent).toBeNull();
    expect(angoffSummary([{ itemId: "drill:x", reviewerId: 1, p: 70 }], (id) => id.startsWith("role-call:")).cutPercent).toBeNull();
  });
  it("converts a cut percentage to whole questions safely", () => {
    expect(cutToCorrect(83, 6)).toBe(5);
    expect(cutToCorrect(80, 5)).toBe(4);
    expect(cutToCorrect(10, 6)).toBe(3);
    expect(cutToCorrect(100, 6)).toBe(6);
  });
});
