import { describe, expect, it } from "vitest";
import { placementState, placementsOverlap, validatePlacementDates } from "./intern-placements";
import { isRotatingIntern } from "./institution-learning-analytics";

describe("intern placements", () => {
  it("derives state from dates and cancellation", () => {
    const p = { startDate: "2026-12-01", endDate: "2026-12-31", cancelledAt: null };
    expect(placementState(p, "2026-11-30")).toBe("upcoming");
    expect(placementState(p, "2026-12-01")).toBe("current");
    expect(placementState(p, "2026-12-31")).toBe("current");
    expect(placementState(p, "2027-01-01")).toBe("completed");
    expect(placementState({ ...p, cancelledAt: new Date() }, "2026-12-10")).toBe("cancelled");
  });
  it("detects overlapping rotations including shared boundary days", () => {
    expect(placementsOverlap({ startDate: "2026-12-01", endDate: "2026-12-31" }, { startDate: "2026-12-31", endDate: "2027-01-31" })).toBe(true);
    expect(placementsOverlap({ startDate: "2026-12-01", endDate: "2026-12-30" }, { startDate: "2026-12-31", endDate: "2027-01-31" })).toBe(false);
  });
  it("validates dates", () => {
    expect(validatePlacementDates("2026-12-05", "2026-12-01")).toMatch(/before/);
    expect(validatePlacementDates("2026-12-01", "2028-12-01")).toMatch(/year/);
    expect(validatePlacementDates("2026-12-01", "2027-01-31")).toBeNull();
  });
  it("recognises intern designations only", () => {
    expect(isRotatingIntern({ designation: "noi" })).toBe(true);
    expect(isRotatingIntern({ designation: "moi" })).toBe(true);
    expect(isRotatingIntern({ designation: "permanent_nurse" })).toBe(false);
    expect(isRotatingIntern({ designation: null })).toBe(false);
  });
});
