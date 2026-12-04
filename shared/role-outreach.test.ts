import { describe, expect, it } from "vitest";
import { nextReminderDue, roleLink, roleMessage, whatsappNudgeLink } from "./role-outreach";

describe("role outreach", () => {
  it("reminds once at about a day and once more at about three days", () => {
    expect(nextReminderDue(5, new Set(), 100)).toBeNull();
    expect(nextReminderDue(21, new Set(), 100)).toBe("reminder_1");
    expect(nextReminderDue(30, new Set(["reminder_1"]), 100)).toBeNull();
    expect(nextReminderDue(70, new Set(["reminder_1"]), 100)).toBe("reminder_2");
    expect(nextReminderDue(100, new Set(["reminder_1", "reminder_2"]), 100)).toBeNull();
  });
  it("stops once the shift has started", () => {
    expect(nextReminderDue(30, new Set(), 0)).toBeNull();
  });
  it("links straight to the role", () => {
    expect(roleLink("https://www.paedsresus.com/", 42)).toBe("https://www.paedsresus.com/my-shift?tab=team&focus=role-42");
  });
  it("writes a short friendly message", () => {
    const m = roleMessage("reminder_1", { name: "Mercy Wanjiru", roleKey: "unit_team_leader", shiftDate: "2026-12-07", shiftType: "night", link: "https://x/y" });
    expect(m.text).toMatch(/^Mercy, Reminder/);
    expect(m.sms).toContain("https://x/y");
    expect(m.sms.length).toBeLessThan(220);
  });
  it("builds a Kenyan WhatsApp link", () => {
    expect(whatsappNudgeLink("0712 345 678", "Hi there")).toBe("https://wa.me/254712345678?text=Hi%20there");
    expect(whatsappNudgeLink(null, "x")).toBeNull();
  });
});

import { supportWhatsAppUrl } from "./support-contact";
describe("support contact", () => {
  it("opens a WhatsApp chat with Paeds Resus with the question prefilled", () => {
    expect(supportWhatsAppUrl("I have a question")).toBe("https://wa.me/254706781260?text=I%20have%20a%20question");
  });
});
