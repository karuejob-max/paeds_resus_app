import { describe, expect, it } from "vitest";
import { linkedInAddUrl, verifyUrl } from "./linkedin-cert";

describe("linkedin certificate link", () => {
  const base = { name: "BLS Provider", certificateNumber: "PR-123", verificationCode: "abcdef1234567890abcd", issueDate: "2026-03-05T00:00:00Z", expiryDate: "2028-03-05T00:00:00Z", origin: "https://www.paedsresus.com/" };
  it("points at the public verify page", () => { expect(verifyUrl(base.origin, base.verificationCode)).toBe("https://www.paedsresus.com/verify?code=abcdef1234567890abcd"); });
  it("fills only real fields", () => {
    const u = new URL(linkedInAddUrl(base));
    expect(u.searchParams.get("organizationName")).toBe("Paeds Resus");
    expect(u.searchParams.get("certId")).toBe("PR-123");
    expect(u.searchParams.get("issueYear")).toBe("2026"); expect(u.searchParams.get("issueMonth")).toBe("3");
    expect(u.searchParams.get("expirationYear")).toBe("2028");
    expect(u.searchParams.get("certUrl")).toContain("/verify?code=abcdef");
  });
  it("omits dates it does not have", () => {
    const u = new URL(linkedInAddUrl({ ...base, issueDate: null, expiryDate: null }));
    expect(u.searchParams.has("issueYear")).toBe(false); expect(u.searchParams.has("expirationYear")).toBe(false);
  });
});
