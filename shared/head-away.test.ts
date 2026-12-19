import { describe, expect, it } from "vitest";
import { formatAwayDate, headAwayState, validateHeadAway } from "./head-away";

describe("head away cover", () => {
  it("knows when the Head is away, inclusive of both dates", () => {
    const window = { from: "2026-12-20", until: "2026-12-31" };
    expect(headAwayState(window, "2026-12-19")).toBe("upcoming");
    expect(headAwayState(window, "2026-12-20")).toBe("away_now");
    expect(headAwayState(window, "2026-12-31")).toBe("away_now");
    expect(headAwayState(window, "2027-01-01")).toBe("past");
    expect(headAwayState({ from: null, until: null }, "2026-12-20")).toBe("none");
  });

  it("rejects periods that cannot be saved", () => {
    expect(validateHeadAway("2026-12-20", "2026-12-31", "2026-12-15")).toBeNull();
    expect(validateHeadAway("2026-12-10", "2026-12-16", "2026-12-15")).toBeNull();
    expect(validateHeadAway("2026-12-31", "2026-12-20", "2026-12-15")).toMatch(/on or after/);
    expect(validateHeadAway("2026-12-01", "2026-12-10", "2026-12-15")).toMatch(/passed/);
    expect(validateHeadAway("2026-12-16", "2027-06-30", "2026-12-15")).toMatch(/at most/);
    expect(validateHeadAway("16/12/2026", "2026-12-20", "2026-12-15")).toMatch(/real dates/);
  });

  it("formats a date without shifting the day", () => {
    expect(formatAwayDate("2026-12-20")).toBe("20 Dec 2026");
  });
});
