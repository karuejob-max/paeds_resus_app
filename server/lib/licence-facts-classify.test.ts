import { describe, expect, it } from "vitest";
import { classifyUtlLicences } from "./licence-facts";

const now = new Date("2026-12-05T00:00:00Z").getTime();
const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("classifyUtlLicences (licence first)", () => {
  it("accepts verified, awaiting review and expired licences; a missing one is simply absent", () => {
    const r = classifyUtlLicences([
      { userId: 1, status: "verified", expiresAt: d("2027-01-01") },
      { userId: 2, status: "pending", expiresAt: d("2027-01-01") },
      { userId: 3, status: "verified", expiresAt: d("2026-08-01") },
      { userId: 4, status: "pending", expiresAt: d("2026-08-01") },
    ], now);
    expect([...r.eligible].sort()).toEqual([1, 2, 3, 4]);
    expect([...r.provisional]).toEqual([2]);
    expect([...r.expired].sort()).toEqual([3, 4]);
    expect(r.eligible.has(5)).toBe(false);
  });
  it("a renewed licence cancels the expired flag", () => {
    const r = classifyUtlLicences([
      { userId: 1, status: "verified", expiresAt: d("2026-08-01") },
      { userId: 1, status: "pending", expiresAt: d("2028-01-01") },
    ], now);
    expect([...r.expired]).toEqual([]);
    expect([...r.provisional]).toEqual([1]);
  });
});

import { expiredCredentialBlocksVerification } from "./licence-facts";

describe("expiredCredentialBlocksVerification", () => {
  const now = new Date("2026-12-06T00:00:00Z");
  const past = new Date("2026-06-01T00:00:00Z");
  const future = new Date("2027-06-01T00:00:00Z");
  it("lets a reviewer verify an expired nursing licence", () => {
    expect(expiredCredentialBlocksVerification("regulatory_license", past, now)).toBe(false);
  });
  it("still blocks an expired certificate", () => {
    expect(expiredCredentialBlocksVerification("external_aha_bls", past, now)).toBe(true);
    expect(expiredCredentialBlocksVerification("paeds_resus_acls_provider", past, now)).toBe(true);
  });
  it("never blocks a current credential or one with no expiry", () => {
    expect(expiredCredentialBlocksVerification("external_aha_bls", future, now)).toBe(false);
    expect(expiredCredentialBlocksVerification("external_aha_bls", null, now)).toBe(false);
  });
});
