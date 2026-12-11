import { describe, expect, it } from "vitest";
import { formatDue, sortActionsForList, sourceLabel } from "./facility-actions";

describe("facility action list helpers", () => {
  it("labels every source, including QI reports", () => {
    expect(sourceLabel("qi_report")).toBe("QI report");
    expect(sourceLabel("drill")).toBe("Drill / debrief");
    expect(sourceLabel("something_new")).toBe("something new");
  });
  it("puts overdue work first and finished work last", () => {
    const sorted = sortActionsForList([
      { id: 1, status: "closed", overdue: false, daysOverdue: 0, effectiveDueDate: "2026-12-01" },
      { id: 2, status: "open", overdue: false, daysOverdue: 0, effectiveDueDate: "2026-12-20" },
      { id: 3, status: "open", overdue: true, daysOverdue: 2, effectiveDueDate: "2026-12-09" },
      { id: 4, status: "blocked", overdue: true, daysOverdue: 9, effectiveDueDate: "2026-12-02" },
      { id: 5, status: "in_progress", overdue: false, daysOverdue: 0, effectiveDueDate: "2026-12-15" },
    ]);
    expect(sorted.map(a => a.id)).toEqual([4, 3, 5, 2, 1]);
  });
  it("formats a missing due date plainly", () => {
    expect(formatDue(null)).toBe("not set");
    expect(formatDue("2026-12-31T00:00:00.000Z")).toMatch(/2026/);
  });
});
