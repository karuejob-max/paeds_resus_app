import { describe, expect, it } from "vitest";
import { buildLicenceRotaReminder } from "./licence-rota-reminders";

describe("licence rota reminder", () => {
  it("links to the licence upload and returns to My Shift", () => {
    const m = buildLicenceRotaReminder("https://www.paedsresus.com/");
    expect(m.link).toBe("https://www.paedsresus.com/provider-profile?returnTo=%2Fmy-shift#professional-credentials");
    expect(m.text).toContain("an expired one is fine");
    expect(m.text).toMatch(/UTL/);
    expect(m.text).toMatch(/ERT/);
  });
});

import { buildLicenceUpdateReminder } from "./licence-rota-reminders";
describe("buildLicenceUpdateReminder", () => {
  it("links to the credentials section of the profile", () => {
    const m = buildLicenceUpdateReminder("https://www.paedsresus.com/");
    expect(m.link).toBe("https://www.paedsresus.com/provider-profile#professional-credentials");
    expect(m.text).toContain("licence");
  });
});
