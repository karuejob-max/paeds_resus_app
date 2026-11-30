import { describe, expect, it } from "vitest";
import { periodBounds } from "../routers/institution-performance";

const now = new Date("2026-11-30T12:00:00Z");

describe("custom report periods", () => {
  it("accepts any start and end inside a year, in EAT", () => {
    const p = periodBounds("custom", "2026-03-03", now, "2026-11-30");
    expect(p.periodStart).toBe("2026-03-03");
    expect(p.periodEnd).toBe("2026-11-30");
    expect(p.start.toISOString()).toBe("2026-03-02T21:00:00.000Z");
    expect(p.end.toISOString()).toBe("2026-11-30T20:59:59.999Z");
  });
  it("needs both dates", () => {
    expect(() => periodBounds("custom", "2026-03-03", now)).toThrow(/start date and an end date/);
  });
  it("rejects an end before the start, a future end and more than a year", () => {
    expect(() => periodBounds("custom", "2026-05-01", now, "2026-04-01")).toThrow(/on or after/);
    expect(() => periodBounds("custom", "2026-11-01", now, "2026-12-15")).toThrow(/future/);
    expect(() => periodBounds("custom", "2025-01-01", now, "2026-11-30")).toThrow(/one year/);
  });
  it("keeps the calendar rules for the other types", () => {
    expect(periodBounds("annual", "2026-01-01", now).periodEnd).toBe("2026-12-31");
    expect(() => periodBounds("quarterly", "2026-03-03", now)).toThrow();
  });
});
