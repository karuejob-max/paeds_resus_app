import { describe, expect, it } from "vitest";
import { isAhaTrainingSiteRecognitionCurrent } from "./aha-training-site";

describe("AHA Training Site recognition window", () => {
  it("is current inside the window and through the whole last day (EAT)", () => {
    expect(isAhaTrainingSiteRecognitionCurrent(new Date("2025-06-01T10:00:00+03:00"))).toBe(true);
    expect(isAhaTrainingSiteRecognitionCurrent(new Date("2026-12-29T23:30:00+03:00"))).toBe(true);
  });
  it("is not current before it started or after it lapsed", () => {
    expect(isAhaTrainingSiteRecognitionCurrent(new Date("2024-12-28T10:00:00+03:00"))).toBe(false);
    expect(isAhaTrainingSiteRecognitionCurrent(new Date("2026-12-30T00:30:00+03:00"))).toBe(false);
  });
});
