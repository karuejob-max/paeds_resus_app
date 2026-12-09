import { describe, expect, it } from "vitest";
import { challengeCard, formatRunTime } from "./challenge-card";
import { compareToChallenge } from "../pages/Challenge";

describe("challenge card", () => {
  it("formats time", () => { expect(formatRunTime(252)).toBe("4m 12s"); expect(formatRunTime(65)).toBe("1m 05s"); });
  it("uses only the real score and time and never names the diagnosis", () => {
    const c = challengeCard({ scenarioId: "vf-pulseless-vt", score: 97, seconds: 130 });
    const text = JSON.stringify(c);
    expect(c.stat).toEqual({ value: "97%", label: "in 2m 10s" });
    
    expect(text.toLowerCase()).not.toMatch(/fibrillation|vf|ventricular|asystole|pea\b/);
    expect(c.headline).toMatch(/No pulse/);
  });
  it("compares honestly", () => {
    expect(compareToChallenge(100, 90)).toMatch(/beat/);
    expect(compareToChallenge(90, 90)).toMatch(/matched/);
    expect(compareToChallenge(70, 90)).toMatch(/90%.*70%/);
  });
});
