import { describe, expect, it } from "vitest";
import { referralBlockReason } from "./complete-four";
import { referralCodeForUser, referralsNeeded, userIdFromReferralCode } from "./complete-four-referrals";

describe("Complete Four referral ladder", () => {
  it("codes round-trip and reject tampering", () => {
    for (const id of [1, 42, 9999, 123456]) {
      expect(userIdFromReferralCode(referralCodeForUser(id))).toBe(id);
    }
    const code = referralCodeForUser(500);
    const tampered = code.slice(0, -1) + (code.endsWith("a") ? "b" : "a");
    expect(userIdFromReferralCode(tampered)).toBeNull();
    expect(userIdFromReferralCode("!!")).toBeNull();
  });
  it("needs 2 for PALS and 5 for NRP", () => {
    expect(referralsNeeded("pals")).toBe(2);
    expect(referralsNeeded("nrp")).toBe(5);
    expect(referralBlockReason("pals", 1)).toContain("1 of 2");
    expect(referralBlockReason("pals", 2)).toBeNull();
    expect(referralBlockReason("nrp", 4)).toContain("4 of 5");
    expect(referralBlockReason("nrp", 5)).toBeNull();
  });
});
