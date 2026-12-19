import { describe, expect, it } from "vitest";
import { nextReminderDue, roleLink, roleMessage, whatsappNudgeLink } from "./role-outreach";

import { supportWhatsAppUrl } from "./support-contact";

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

  it("opens the hospital's member workspace when the hospital is known", () => {
    expect(roleLink("https://www.paedsresus.com/", 42, 7)).toBe("https://www.paedsresus.com/institution?institutionId=7&workspace=member&focus=role-42");
  });

  it("renders an action-first UTL reminder with a readable date and real CTA", () => {
    const m = roleMessage("reminder_1", {
      name: "Mercy Wanjiru",
      roleKey: "unit_team_leader",
      shiftDate: "2026-12-25",
      shiftType: "morning",
      link: "https://x/y",
    });
    expect(m.subject).toBe("Reminder: confirm your UTL duty — Friday, 25 December 2026");
    expect(m.text).toContain("UTL duty");
    expect(m.text).toContain("Friday, 25 December 2026 · Day shift");
    expect(m.html).toContain("Confirm your UTL duty");
    expect(m.html).toContain("Unit Team Lead");
    expect(m.html).toContain("Review and respond");
    expect(m.html).toContain("https://x/y");
    expect(m.html).toContain("Message Paeds Resus on WhatsApp");
  });

  it("renders ERTL responsibilities separately from UTL", () => {
    const m = roleMessage("initial", {
      name: "Mercy Wanjiru",
      roleKey: "team_leader",
      shiftDate: "2026-12-25",
      shiftType: "night",
      link: "https://x/y",
    });
    expect(m.subject).toBe("Action needed: confirm your ERTL duty — Friday, 25 December 2026");
    expect(m.html).toContain("Emergency Response Team Lead");
    expect(m.html).toContain("Coordinates the Emergency Response Team");
    expect(m.html).toContain("Night shift");
  });

  it("includes the optional licence check without breaking the CTA", () => {
    const m = roleMessage("reminder_2", {
      name: "<Mercy>",
      roleKey: "unit_team_leader",
      shiftDate: "2026-12-25",
      shiftType: "day",
      link: "https://x/y?a=1&b=2",
      licenceLink: "https://x/profile#licence",
    });
    expect(m.html).toContain("Add my licence");
    expect(m.html).toContain("https://x/profile#licence");
    expect(m.html).not.toContain("<Mercy>");
  });

  it("keeps SMS short and actionable", () => {
    const m = roleMessage("reminder_1", { name: "Mercy Wanjiru", roleKey: "unit_team_leader", shiftDate: "2026-12-07", shiftType: "night", link: "https://x/y" });
    expect(m.sms).toContain("https://x/y");
    expect(m.sms.length).toBeLessThan(220);
  });

  it("builds a Kenyan WhatsApp link", () => {
    expect(whatsappNudgeLink("0712 345 678", "Hi there")).toBe("https://wa.me/254712345678?text=Hi%20there");
    expect(whatsappNudgeLink(null, "x")).toBeNull();
  });
});

describe("support contact", () => {
  it("opens a WhatsApp chat with Paeds Resus with the question prefilled", () => {
    expect(supportWhatsAppUrl("I have a question")).toBe("https://wa.me/254706781260?text=I%20have%20a%20question");
  });
});
