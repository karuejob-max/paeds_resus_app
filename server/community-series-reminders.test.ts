import { describe, expect, it } from "vitest";
import { reminderJoinUrl, reminderLabel, reminderSchedule } from "./community-programme-enrollment";

describe("Code Ready Community series reminders", () => {
  it("creates exactly 24h, 1h, 30m and start reminders", () => {
    const now = new Date("2026-12-28T12:00:00.000Z");
    const schedule = reminderSchedule(new Date("2026-12-29T12:00:00.000Z"), now);
    expect(schedule.map(row => row.reminderType)).toEqual(["24h", "1h", "30m", "start"]);
    expect(schedule.map(row => row.scheduledAt.toISOString())).toEqual([
      "2026-12-28T12:00:00.000Z",
      "2026-12-29T11:00:00.000Z",
      "2026-12-29T11:30:00.000Z",
      "2026-12-29T12:00:00.000Z",
    ]);
  });

  it("does not schedule a reminder in the past when enrolment happens late", () => {
    const now = new Date("2026-12-29T11:45:00.000Z");
    const schedule = reminderSchedule(new Date("2026-12-29T12:00:00.000Z"), now);
    expect(schedule.every(row => row.scheduledAt.getTime() >= now.getTime())).toBe(true);
  });

  it("labels reminder stages clearly and falls back to the public session route", () => {
    expect(reminderLabel("24h")).toBe("24 hours");
    expect(reminderLabel("1h")).toBe("1 hour");
    expect(reminderLabel("30m")).toBe("30 minutes");
    expect(reminderLabel("start")).toBe("now");
    expect(reminderJoinUrl(42, null)).toContain("sessionId=42");
    expect(reminderJoinUrl(42, "https://meet.google.com/abc-defg-hij")).toBe("https://meet.google.com/abc-defg-hij");
  });
});
