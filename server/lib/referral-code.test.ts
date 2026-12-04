import { describe, expect, it } from "vitest";
import { decodeReferralCode, encodeReferralCode, referralLink } from "./referral-code";

describe("referral codes", () => {
  it("round-trips a user id", () => {
    for (const id of [1, 7, 1234, 98765]) expect(decodeReferralCode(encodeReferralCode(id))).toBe(id);
  });
  it("accepts lower case and surrounding spaces", () => {
    expect(decodeReferralCode(` ${encodeReferralCode(42).toLowerCase()} `)).toBe(42);
  });
  it("rejects a guessed id, a tampered checksum and junk", () => {
    expect(decodeReferralCode("2A")).toBeNull();
    const good = encodeReferralCode(42);
    expect(decodeReferralCode(good.slice(0, -1) + (good.endsWith("A") ? "B" : "A"))).toBeNull();
    expect(decodeReferralCode("")).toBeNull();
    expect(decodeReferralCode(null)).toBeNull();
    expect(decodeReferralCode("../etc")).toBeNull();
  });
  it("builds a register link carrying the code", () => {
    expect(referralLink(42)).toContain(`/register?ref=${encodeReferralCode(42)}`);
  });
});
