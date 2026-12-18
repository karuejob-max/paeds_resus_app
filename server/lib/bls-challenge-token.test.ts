import { describe, expect, it } from "vitest";
import { blsChallengePath, createBlsChallengeToken, createChallengeToken, parseBlsChallengeToken, parseChallengeToken } from "./challenge-token";

describe("BLS challenge token", () => {
  it("round-trips a situation and score, with nothing personal in it", () => {
    const token = createBlsChallengeToken({ scenarioId: "adult-choking", score: 92 });
    expect(parseBlsChallengeToken(token)).toEqual({ scenarioId: "adult-choking", score: 92 });
    expect(token).not.toMatch(/user|name|@/i);
  });

  it("rejects a changed score, a changed situation, a forged signature and junk", () => {
    const token = createBlsChallengeToken({ scenarioId: "adult-choking", score: 70 });
    expect(parseBlsChallengeToken(token.replace(".70.", ".100."))).toBeNull();
    expect(parseBlsChallengeToken(token.replace("adult-choking", "infant-choking"))).toBeNull();
    expect(parseBlsChallengeToken(token.slice(0, -2) + "xx")).toBeNull();
    expect(parseBlsChallengeToken("nonsense")).toBeNull();
    expect(parseBlsChallengeToken("")).toBeNull();
  });

  it("rejects an unknown situation and an out-of-range score even when well formed", () => {
    expect(parseBlsChallengeToken(createBlsChallengeToken({ scenarioId: "not-a-case", score: 80 }))).toBeNull();
    expect(parseBlsChallengeToken(createBlsChallengeToken({ scenarioId: "adult-choking", score: 140 }))).toBeNull();
  });

  it("is not accepted as an ACLS challenge, and an ACLS token is not accepted as BLS", () => {
    expect(parseChallengeToken(createBlsChallengeToken({ scenarioId: "adult-choking", score: 80 }))).toBeNull();
    expect(parseBlsChallengeToken(createChallengeToken({ scenarioId: "vf-pulseless-vt", score: 80, seconds: 100 }))).toBeNull();
  });

  it("builds a path on the BLS challenge route with the sharer's invite code", () => {
    expect(blsChallengePath({ scenarioId: "adult-choking", score: 80 }, 9)).toMatch(/^\/bls-challenge\/b1\.[^?]+\?ref=.+/);
  });
});
