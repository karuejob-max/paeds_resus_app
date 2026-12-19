import { describe, expect, it } from "vitest";
import { buildUtlReminder, formatUtlDutyDate, groupPendingByPerson } from "./utl-duty-reminders";

describe("UTL duty reminders", () => {
  it("groups per person, earliest first", () => {
    const g = groupPendingByPerson([{ userId: 1, date: "2026-12-10", shiftType: "day" }, { userId: 1, date: "2026-12-08", shiftType: "night" }, { userId: 2, date: "2026-12-09", shiftType: "day" }]);
    expect(g.get(1)?.map(d => d.date)).toEqual(["2026-12-08", "2026-12-10"]);
    expect(g.size).toBe(2);
  });
  it("links straight to the page where duties are accepted", () => {
    const m = buildUtlReminder([{ userId: 1, date: "2026-12-08", shiftType: "day" }], "https://www.paedsresus.com/");
    expect(m.link).toBe("https://www.paedsresus.com/my-shift");
    expect(m.subject).toMatch(/accept or decline/);
  });
  it("includes the weekday, ordinal date, and readable shift in duty emails", () => {
    expect(formatUtlDutyDate("2026-12-13", "morning")).toBe("Sunday, 13th December 2026 Day Shift");
    expect(formatUtlDutyDate("2026-12-10", "night")).toBe("Thursday, 10th December 2026 Night Shift");
    const m = buildUtlReminder([{ userId: 1, date: "2026-12-13", shiftType: "morning" }], "https://x.test");
    expect(m.text).toContain("Sunday, 13th December 2026 Day Shift");
    expect(m.html).toContain("Sunday, 13th December 2026 Day Shift");
  });
  it("uses correct ordinal suffixes for teen and boundary dates", () => {
    expect(formatUtlDutyDate("2026-12-11", "night")).toContain("11th");
    expect(formatUtlDutyDate("2026-12-21", "night")).toContain("21st");
    expect(formatUtlDutyDate("2026-12-22", "night")).toContain("22nd");
    expect(formatUtlDutyDate("2026-12-23", "night")).toContain("23rd");
    expect(formatUtlDutyDate("2026-12-31", "day")).toBe("Thursday, 31st December 2026 Day Shift");
    expect(formatUtlDutyDate("2027-01-01", "night")).toBe("Friday, 1st January 2027 Night Shift");
  });
  it("summarises many duties", () => {
    const d = Array.from({ length: 7 }, (_, i) => ({ userId: 1, date: `2026-12-1${i}`, shiftType: "day" }));
    const m = buildUtlReminder(d, "https://x.test");
    expect(m.text).toContain("Thursday, 10th December 2026 Day Shift");
    expect(m.text).toContain("Monday, 14th December 2026 Day Shift");
    expect(m.subject).toContain("7");
    expect(m.text).toContain("and 2 more");
  });
});
