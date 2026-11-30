import { describe, expect, it } from "vitest";
import { ALWAYS_OPEN_PATHS, evaluateCredentialCheck } from "./credential-check";

const base = { licence: "none" as const, declaredLicenceNotCurrent: false, lifeSupport: { bls: false, acls: false, pending: false }, declaredLifeSupportNotCurrent: false };

describe("evaluateCredentialCheck", () => {
  it("is not done while anything is silent", () => {
    expect(evaluateCredentialCheck(base).done).toBe(false);
    expect(evaluateCredentialCheck({ ...base, licence: "verified" }).done).toBe(false);
  });
  it("is done with records on file or honest declarations", () => {
    expect(evaluateCredentialCheck({ ...base, licence: "verified", lifeSupport: { bls: true, acls: false, pending: false } }).done).toBe(true);
    expect(evaluateCredentialCheck({ ...base, licence: "pending", lifeSupport: { bls: false, acls: false, pending: true } }).done).toBe(true);
    expect(evaluateCredentialCheck({ ...base, declaredLicenceNotCurrent: true, declaredLifeSupportNotCurrent: true })).toMatchObject({ done: true, licenceDisplay: "declared_not_current", lifeSupportState: "declared_not_current" });
  });
  it("an expired or rejected licence needs a new upload or a declaration", () => {
    expect(evaluateCredentialCheck({ ...base, licence: "expired", lifeSupport: { bls: true, acls: false, pending: false } }).done).toBe(false);
    expect(evaluateCredentialCheck({ ...base, licence: "rejected", declaredLicenceNotCurrent: true, lifeSupport: { bls: false, acls: true, pending: false } }).done).toBe(true);
  });
  it("a current record outranks a declaration", () => {
    expect(evaluateCredentialCheck({ ...base, declaredLifeSupportNotCurrent: true, lifeSupport: { bls: true, acls: false, pending: false } }).lifeSupportState).toBe("current");
  });
});

describe("ALWAYS_OPEN_PATHS", () => {
  it("keeps emergency tools, sign-in and the credentials page open", () => {
    for (const p of ["/resus", "/resus?x=1", "/join-cpr/ABC", "/cpr-monitoring", "/provider-profile", "/login", "/legal/clinical-use"]) expect(ALWAYS_OPEN_PATHS.test(p)).toBe(true);
    for (const p of ["/home", "/institution", "/learning", "/resusgps-something-else-not"]) expect(ALWAYS_OPEN_PATHS.test(p)).toBe(false);
  });
});
