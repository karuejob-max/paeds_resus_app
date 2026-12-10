import { describe, expect, it } from "vitest";
import { formatMinSec, speedChallengeLine } from "./acls-speed";

describe("speed challenge", () => {
  it("formats minutes and seconds", () => { expect(formatMinSec(192)).toBe("3:12"); expect(formatMinSec(59.6)).toBe("1:00"); });
  it("says nothing when the patient died or the run did not pass", () => {
    expect(speedChallengeLine({ phase: "failed", score: 90, seconds: 100, previousBest: null })).toBeNull();
    expect(speedChallengeLine({ phase: "ended", score: 60, seconds: 100, previousBest: null })).toBeNull();
  });
  it("sets a time to beat, then compares with the learner's own best only", () => {
    expect(speedChallengeLine({ phase: "ended", score: 100, seconds: 192, previousBest: null })).toContain("time to beat");
    expect(speedChallengeLine({ phase: "ended", score: 100, seconds: 170, previousBest: 192 })).toContain("new personal best, 0:22 faster");
    expect(speedChallengeLine({ phase: "ended", score: 100, seconds: 200, previousBest: 192 })).toContain("0:08 to beat");
    expect(speedChallengeLine({ phase: "ended", score: 100, seconds: 192, previousBest: 192 })).toContain("level");
  });
});
