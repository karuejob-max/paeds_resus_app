import { describe, expect, it } from "vitest";
import { buildReminderEmail, monthKey, nairobiMonthStart, reminderKindForDay } from "./instalment-reminders";

describe("instalment reminders", () => {
  it("picks the kind from the Nairobi calendar day", () => {
    expect(reminderKindForDay(new Date("2026-12-24T07:00:00Z"))).toBe("payday");
    expect(reminderKindForDay(new Date("2026-12-31T22:00:00Z"))).toBe("missed"); // 1 Jan 01:00 EAT
    expect(reminderKindForDay(new Date("2026-12-08T07:00:00Z"))).toBe("final");
    expect(reminderKindForDay(new Date("2026-12-15T07:00:00Z"))).toBeNull();
  });
  it("finds Nairobi month boundaries", () => {
    expect(nairobiMonthStart(new Date("2026-12-07T10:00:00Z")).toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(nairobiMonthStart(new Date("2026-12-07T10:00:00Z"), 1).toISOString()).toBe("2026-10-31T21:00:00.000Z");
    expect(monthKey(new Date("2026-12-31T22:00:00Z"))).toBe("2027-01");
  });
  it("shows balance and a pay link, and never claims access is lost", () => {
    const m = buildReminderEmail({ userId: 1, name: "Alyne Kavosa", email: "a@b.c", program: "nerp", balanceKes: 12500, paidKes: 2500, totalKes: 15000, nextKes: 2500, lastPaidAt: null }, "missed", "https://www.paedsresus.com");
    expect(m.text).toContain("KES 12,500");
    expect(m.link).toBe("https://www.paedsresus.com/programs/nerp-acls");
    expect(m.text).not.toMatch(/lock|suspend|lose access/i);
  });
});
