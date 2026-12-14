import { describe, expect, it } from "vitest";
import { formatDutyDate } from "./format-duty-date";

describe("formatDutyDate", () => {
  it("shows the weekday and full date for a date-only shift value", () => {
    expect(formatDutyDate("2026-12-13")).toBe("Sunday, 13 December 2026");
  });

  it("does not shift a date-only value across time zones", () => {
    expect(formatDutyDate("2026-08-24T00:00:00.000Z")).toBe("Monday, 24 August 2026");
  });

  it("handles missing or invalid dates safely", () => {
    expect(formatDutyDate(null)).toBe("Date pending");
    expect(formatDutyDate("not-a-date")).toBe("Date pending");
  });
});
