import { describe, expect, it } from "vitest";
import {
  buildEscalationMessage,
  canonicalStatusToQi,
  canonicalStatusesForQi,
  daysOverdue,
  defaultDueDate,
  effectiveDueDate,
  evidenceUrlFromClosureNote,
  qiClosureNote,
  qiPriorityToCanonical,
  qiStatusToCanonical,
  recipientsFor,
  targetEscalationLevel,
  toQiActionView,
  withDueState,
  type EscalationItem,
} from "./facility-actions";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("facility action due dates", () => {
  it("defaults to the IERMS 30-day close target", () => {
    expect(defaultDueDate(new Date("2026-12-11T15:30:00Z")).toISOString().slice(0, 10)).toBe("2027-01-10");
  });
  it("uses the action's own due date when set, otherwise 30 days from creation", () => {
    expect(effectiveDueDate(d("2026-12-20"), d("2026-12-01")).toISOString().slice(0, 10)).toBe("2026-12-20");
    expect(effectiveDueDate(null, d("2026-12-01")).toISOString().slice(0, 10)).toBe("2026-12-31");
  });
  it("counts overdue days by calendar day", () => {
    expect(daysOverdue(d("2026-12-10"), new Date("2026-12-11T23:00:00Z"))).toBe(1);
    expect(daysOverdue(d("2026-12-11"), new Date("2026-12-11T23:00:00Z"))).toBe(0);
  });
  it("marks only open work as overdue", () => {
    const now = d("2026-12-20");
    expect(withDueState({ status: "in_progress", dueDate: d("2026-12-15"), createdAt: d("2026-11-15") }, now)).toMatchObject({ overdue: true, daysOverdue: 5 });
    expect(withDueState({ status: "blocked", dueDate: d("2026-12-15"), createdAt: d("2026-11-15") }, now).overdue).toBe(true);
    expect(withDueState({ status: "closed", dueDate: d("2026-12-15"), createdAt: d("2026-11-15") }, now)).toMatchObject({ overdue: false, daysOverdue: 0 });
  });
});

describe("escalation levels", () => {
  const due = d("2026-12-31");
  it("stays quiet until a week before the due date", () => {
    expect(targetEscalationLevel(due, d("2026-12-23"))).toBe(0);
    expect(targetEscalationLevel(due, d("2026-12-24"))).toBe(1);
    expect(targetEscalationLevel(due, d("2026-12-31"))).toBe(1);
  });
  it("alerts leads the day after the due date and admins at 14 days overdue", () => {
    expect(targetEscalationLevel(due, d("2027-01-01"))).toBe(2);
    expect(targetEscalationLevel(due, d("2027-01-13"))).toBe(2);
    expect(targetEscalationLevel(due, d("2027-01-14"))).toBe(3);
  });

  const r = { leads: [10, 11], seniors: [20] };
  const item = (level: 1 | 2 | 3, ownerUserId: number | null = 5): EscalationItem => ({ actionId: 1, institutionId: 1, title: "Restock BVM", ownerUserId, due, level });
  it("sends a reminder to the owner only", () => {
    expect(recipientsFor(item(1), r)).toEqual([5]);
  });
  it("adds IERS leads when the due date is missed, and seniors at level 3", () => {
    expect(recipientsFor(item(2), r).sort()).toEqual([10, 11, 5].sort());
    expect(recipientsFor(item(3), r).sort()).toEqual([10, 11, 20, 5].sort());
  });
  it("sends an unowned action to the leads straight away", () => {
    expect(recipientsFor(item(1, null), r).sort()).toEqual([10, 11]);
  });
  it("falls back to administrators when the facility has no leads", () => {
    expect(recipientsFor(item(1, null), { leads: [], seniors: [20] })).toEqual([20]);
  });
  it("links owners to their shift page and leaders to the facility list", () => {
    const now = d("2027-01-03");
    const owner = buildEscalationMessage([item(2)], true, "https://x.test/", now);
    expect(owner.actionUrl).toBe("/my-shift");
    expect(owner.subject).toMatch(/missed the close date/);
    expect(owner.text).toContain("3 days overdue");
    const lead = buildEscalationMessage([item(1)], false, "https://x.test", d("2026-12-26"));
    expect(lead.actionUrl).toBe("/institution?section=iers&iersTab=evidence");
    expect(lead.subject).toMatch(/due soon/);
  });
});

describe("QI vocabulary mapping", () => {
  it("maps priorities both ways", () => {
    expect(qiPriorityToCanonical("urgent")).toBe("critical");
    expect(qiPriorityToCanonical("low")).toBe("low");
  });
  it("treats QI completion (which needs evidence) as closed", () => {
    expect(qiStatusToCanonical("completed")).toBe("closed");
    expect(canonicalStatusToQi("closed")).toBe("completed");
    expect(canonicalStatusToQi("blocked")).toBe("in_progress");
    expect(canonicalStatusToQi("awaiting_verification")).toBe("in_progress");
    expect(canonicalStatusesForQi("in_progress")).toEqual(["in_progress", "blocked", "awaiting_verification"]);
  });
  it("round-trips the evidence URL through the closure note", () => {
    expect(evidenceUrlFromClosureNote(qiClosureNote("https://drive.example/evidence"))).toBe("https://drive.example/evidence");
    expect(evidenceUrlFromClosureNote("Verified by leader")).toBeNull();
    expect(evidenceUrlFromClosureNote(qiClosureNote("not recorded"))).toBeNull();
  });
  it("presents a canonical row in the old QI action shape", () => {
    const v = toQiActionView({
      id: 7, institutionId: 3, sourceId: 42, gapDescription: "Fix oxygen delay", ownerUserId: 9, dueDate: null,
      priority: "critical", status: "closed", closureNote: qiClosureNote("https://e.test/x"), closedAt: d("2026-12-05"),
      createdAt: d("2026-12-01"), updatedAt: d("2026-12-05"),
    }, d("2027-02-01"));
    expect(v).toMatchObject({ id: 7, reportId: 42, institutionalAccountId: 3, actionText: "Fix oxygen delay", priority: "urgent", status: "completed", evidenceUrl: "https://e.test/x", overdue: false });
    expect(v.dueAt.toISOString().slice(0, 10)).toBe("2026-12-31");
  });
});
