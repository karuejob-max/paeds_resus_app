import { describe, expect, it } from "vitest";
import { sharerIsOnCodeReady } from "./challenge-sharer";
import { encodeReferralCode } from "./referral-code";

const dbReturning = (rows: unknown[]) => ({ select: () => ({ from: () => ({ where: () => ({ limit: async () => rows }) }) }) });
const dbThrowing = { select: () => { throw new Error("db down"); } };

describe("sharerIsOnCodeReady", () => {
  const ref = encodeReferralCode(42);
  it("is true when the inviter has paid into Code Ready", async () => { expect(await sharerIsOnCodeReady(dbReturning([{ id: 1 }]), ref)).toBe(true); });
  it("is false when they are not on Code Ready", async () => { expect(await sharerIsOnCodeReady(dbReturning([]), ref)).toBe(false); });
  it("is false for a missing, malformed or unknown code, without touching the database", async () => {
    expect(await sharerIsOnCodeReady(dbThrowing, undefined)).toBe(false);
    expect(await sharerIsOnCodeReady(dbThrowing, "!!!")).toBe(false);
    expect(await sharerIsOnCodeReady(null, ref)).toBe(false);
  });
  it("is false, not an error, when the lookup fails", async () => { expect(await sharerIsOnCodeReady(dbThrowing, ref)).toBe(false); });
});
