import { describe, expect, it } from "vitest";
import { ahaDatesMismatch, ahaExpiryFromIssue, isAhaCredentialType } from "./aha-ecard";

describe("AHA eCard dates", () => {
  it("expires two years after the issue date", () => {
    expect(ahaExpiryFromIssue("2025-03-14")).toBe("2027-03-14");
    expect(ahaExpiryFromIssue("2024-02-29")).toBe("2026-02-28");
  });
  it("detects a typed expiry that does not match issue + 2 years", () => {
    expect(ahaDatesMismatch("2025-03-14", "2027-03-14")).toBe(false);
    expect(ahaDatesMismatch("2025-03-14", "2028-03-14")).toBe(true);
    expect(ahaDatesMismatch(null, "2027-03-14")).toBe(true);
    expect(ahaDatesMismatch(new Date("2025-03-14T00:00:00Z"), new Date("2027-03-14T00:00:00Z"))).toBe(false);
  });
  it("recognises AHA credential types only", () => {
    expect(isAhaCredentialType("external_aha_acls")).toBe(true);
    expect(isAhaCredentialType("regulatory_license")).toBe(false);
    expect(isAhaCredentialType("external_aha_other")).toBe(false);
  });
});
