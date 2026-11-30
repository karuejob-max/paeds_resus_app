import { describe, expect, it } from "vitest";
import { DECLINE_CATEGORIES, declineCategory } from "./ert-role-decline";

describe("ert role decline reasons", () => {
  it("accepts only a physical limitation without review", () => {
    expect(DECLINE_CATEGORIES.filter(c => c.acceptedWithoutReview).map(c => c.key)).toEqual(["physical_limitation"]);
  });
  it("opens a skill follow-up for a competency gap only", () => {
    expect(DECLINE_CATEGORIES.filter(c => c.needsSkillFollowup).map(c => c.key)).toEqual(["competency_gap"]);
    expect(declineCategory("nope")).toBeNull();
  });
});
