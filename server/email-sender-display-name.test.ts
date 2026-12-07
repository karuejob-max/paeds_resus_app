import { beforeEach, describe, expect, it } from "vitest";
import { getSesSource } from "./email";
describe("SES sender display name", () => {
  beforeEach(() => {
    process.env.SES_FROM_EMAIL = "noreply@paedsresus.com";
    delete process.env.SES_FROM_NAME;
  });
  it("defaults to the Paeds Resus display name", () => {
    expect(getSesSource()).toBe('"Paeds Resus" <noreply@paedsresus.com>');
  });
  it("sanitizes header newlines and quote characters", () => {
    process.env.SES_FROM_NAME = "Paeds Resus\r\n\"Injected\"";
    expect(getSesSource()).toBe('"Paeds Resus Injected" <noreply@paedsresus.com>');
  });
});
