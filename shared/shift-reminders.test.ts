import { describe, expect, it } from "vitest";
import { beforeStartDue, minutesUntilStart, shiftReminderPath, shiftReminderText, tomorrowNairobi } from "./shift-reminders";

describe("shift reminders", () => {
  it("works out minutes to a Nairobi start time", () => {
    // 2026-12-07 17:30 Nairobi = 14:30 UTC
    expect(minutesUntilStart(new Date("2026-12-07T13:00:00Z"), "2026-12-07", "17:30")).toBe(90);
    expect(minutesUntilStart(new Date("2026-12-07T13:00:00Z"), "2026-12-07", null)).toBeNull();
  });
  it("the short-notice reminder is due in the last 90 minutes only", () => {
    expect(beforeStartDue(91)).toBe(false);
    expect(beforeStartDue(90)).toBe(true);
    expect(beforeStartDue(5)).toBe(true);
    expect(beforeStartDue(0)).toBe(false);
    expect(beforeStartDue(null)).toBe(false);
  });
  it("finds tomorrow in Nairobi time near midnight UTC", () => {
    expect(tomorrowNairobi(new Date("2026-12-04T22:30:00Z"))).toBe("2026-12-06"); // already 5 Dec in Nairobi
    expect(tomorrowNairobi(new Date("2026-12-04T10:00:00Z"))).toBe("2026-12-05");
  });
  it("mentions the emergency role when there is one", () => {
    const t = shiftReminderText({ kind: "evening_before", dutyDate: "2026-12-07", label: "Night", startTime: "17:30", endTime: "07:30", department: "OPD", ertRole: "AIRWAY" });
    expect(t.title).toBe("Tomorrow: Night shift");
    expect(t.body).toContain("You are AIRWAY on the emergency team.");
  });
});

describe("shiftReminderPath", () => {
  it("sends everyone to My Shift, where a pending duty is pinned at the top", () => {
    expect(shiftReminderPath("pending_acceptance")).toBe("/my-shift");
    expect(shiftReminderPath(null)).toBe("/my-shift");
  });

  it("sends a shift at a known hospital to that hospital's member workspace", () => {
    expect(shiftReminderPath(null, 7)).toBe("/institution?institutionId=7&workspace=member");
  });
});
