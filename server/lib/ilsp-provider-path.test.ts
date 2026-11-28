import { describe, expect, it } from "vitest";
import { deriveIlsCompletionFromProviderPath, syncIlsEnrollmentFromProviderPath } from "./ilsp-provider-path";

const done = { cognitiveModulesComplete: true, practicalSkillsSignedOff: true };
const cog = { cognitiveModulesComplete: true, practicalSkillsSignedOff: false };
const none = { cognitiveModulesComplete: false, practicalSkillsSignedOff: false };

describe("deriveIlsCompletionFromProviderPath", () => {
  it("is complete only when BLS and ACLS are both cognitively complete and signed off", () => {
    expect(deriveIlsCompletionFromProviderPath({ bls: done, acls: done })).toEqual({ cognitiveModulesComplete: true, practicalSkillsSignedOff: true });
  });
  it("is not practical-complete when ACLS is missing or only cognitive", () => {
    expect(deriveIlsCompletionFromProviderPath({ bls: done, acls: cog }).practicalSkillsSignedOff).toBe(false);
    expect(deriveIlsCompletionFromProviderPath({ bls: done, acls: null }).cognitiveModulesComplete).toBe(false);
    expect(deriveIlsCompletionFromProviderPath({ bls: none, acls: none })).toEqual({ cognitiveModulesComplete: false, practicalSkillsSignedOff: false });
  });
  it("never reports practical sign-off without the online phase", () => {
    expect(deriveIlsCompletionFromProviderPath({ bls: { cognitiveModulesComplete: false, practicalSkillsSignedOff: true }, acls: done }).practicalSkillsSignedOff).toBe(false);
  });
});

describe("syncIlsEnrollmentFromProviderPath", () => {
  it("never throws and never downgrades when the database fails", async () => {
    const db = { select: () => { throw new Error("db down"); } };
    const spy = (await import("vitest")).vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(syncIlsEnrollmentFromProviderPath(db, 1)).resolves.toEqual({ updated: false, complete: false });
    spy.mockRestore();
  });
});
