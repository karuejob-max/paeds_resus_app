import { describe, expect, it } from "vitest";
import { buildUtlReminder, groupPendingByPerson } from "./utl-duty-reminders";

describe("UTL duty reminders", () => {
  it("groups per person, earliest first", () => {
    const g = groupPendingByPerson([{ userId: 1, date: "2026-12-10", shiftType: "day" }, { userId: 1, date: "2026-12-08", shiftType: "night" }, { userId: 2, date: "2026-12-09", shiftType: "day" }]);
    expect(g.get(1)?.map(d => d.date)).toEqual(["2026-12-08", "2026-12-10"]);
    expect(g.size).toBe(2);
  });
  it("links straight to the page where duties are accepted", () => {
    const m = buildUtlReminder([{ userId: 1, date: "2026-12-08", shiftType: "day" }], "https://www.paedsresus.com/");
    expect(m.link).toBe("https://www.paedsresus.com/utl-duty");
    expect(m.subject).toMatch(/accept or decline/);
  });
  it("summarises many duties", () => {
    const d = Array.from({ length: 7 }, (_, i) => ({ userId: 1, date: `2026-12-1${i}`, shiftType: "day" }));
    const m = buildUtlReminder(d, "https://x.test");
    expect(m.subject).toContain("7");
    expect(m.text).toContain("and 2 more");
  });
});
