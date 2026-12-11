import { describe, expect, it } from "vitest";
import { claimReminderStage, claimReminderText } from "./cpd-claim-reminders";

describe("NCK claim reminders", () => {
  it("reminds the day before and on the claim-by date only", () => {
    expect(claimReminderStage("2026-12-13", "2026-12-12")).toBe("day_before");
    expect(claimReminderStage("2026-12-13", "2026-12-13")).toBe("deadline_day");
    expect(claimReminderStage("2026-12-13", "2026-12-11")).toBeNull();
    expect(claimReminderStage("2026-12-13", "2026-12-14")).toBeNull();
    expect(claimReminderStage(null, "2026-12-13")).toBeNull();
  });

  it("names the session and NCK's date", () => {
    const text = claimReminderText({ sessionName: "Neonatal Septic Shock", claimByDate: "2026-12-13", stage: "day_before" });
    expect(text.body).toContain("Neonatal Septic Shock");
    expect(text.body).toContain("13th December 2026");
    expect(claimReminderText({ sessionName: "X", claimByDate: "2026-12-13", stage: "deadline_day" }).title).toMatch(/Last day/);
  });
});
