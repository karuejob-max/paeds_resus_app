import { describe, expect, it } from "vitest";
import { buildIerpFirstInstalmentReminder } from "./ierp-first-instalment-reminders";

describe("IERP first instalment reminder", () => {
  it("links to the payment box and says verification need not finish first", () => {
    const m = buildIerpFirstInstalmentReminder("Esther Wamuyu", "https://www.paedsresus.com/");
    expect(m.link).toBe("https://www.paedsresus.com/programs/ierp/enroll#ierp-payment");
    expect(m.text).toContain("Hello Esther");
    expect(m.text).toContain("2,500");
    expect(m.text).toContain("do not need to wait");
  });
});
