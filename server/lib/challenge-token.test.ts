import { describe, expect, it } from "vitest";
import { createChallengeToken, parseChallengeToken, challengePath } from "./challenge-token";

describe("challenge token", () => {
  const claim = { scenarioId: "vf-pulseless-vt", score: 100, seconds: 252 };
  it("round-trips a real run", () => {
    expect(parseChallengeToken(createChallengeToken(claim))).toEqual(claim);
  });
  it("rejects a forged score", () => {
    const t = createChallengeToken({ ...claim, score: 60 });
    expect(parseChallengeToken(t.replace(".60.", ".100."))).toBeNull();
  });
  it("rejects unknown cases, bad numbers and junk", () => {
    expect(parseChallengeToken(createChallengeToken({ ...claim, scenarioId: "nope" }))).toBeNull();
    expect(parseChallengeToken(createChallengeToken({ ...claim, score: 140 }))).toBeNull();
    expect(parseChallengeToken("x.y.z")).toBeNull();
    expect(parseChallengeToken("")).toBeNull();
  });
  it("carries an invite code but no user id in the token", () => {
    const p = challengePath(claim, 42);
    expect(p).toMatch(/^\/challenge\/c1\.vf-pulseless-vt\.100\.252\.[\w-]+\?ref=[0-9A-Z]+$/);
    expect(p.split("?")[0]).not.toContain("42");
  });
});
