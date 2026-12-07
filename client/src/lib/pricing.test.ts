import { describe, expect, it } from "vitest";
import {
  formatAhaRecommendedDuration,
  formatAhaRecommendedDurationLabel,
} from "@/const/aha-course-metadata";
import { INDEPENDENT_AHA_PRICES_KES } from "@shared/aha-pathways";
import { getIndividualCoursePrice, individualCourses } from "@/const/pricing";

describe("individual course pricing (KES)", () => {
  it("matches CEO source-of-truth amounts for AHA tracks", () => {
    expect(getIndividualCoursePrice("bls")).toBe(7500);
    expect(getIndividualCoursePrice("acls")).toBe(17500);
    expect(getIndividualCoursePrice("pals")).toBe(18000);
    expect(getIndividualCoursePrice("heartsaver")).toBe(5000);
    expect(getIndividualCoursePrice("nrp")).toBe(10000);
  });

  it("shows the same standard prices the checkout and admin price list start from", () => {
    for (const id of ["bls", "acls", "pals", "nrp"] as const) {
      expect(individualCourses.find((c) => c.id === id)?.price).toBe(INDEPENDENT_AHA_PRICES_KES[id]);
    }
  });

  it("stores CEO-standard recommended total hours on AHA catalog rows", () => {
    expect(individualCourses.find((c) => c.id === "pals")?.duration).toBe("16 hours");
    expect(formatAhaRecommendedDurationLabel("pals")).toBe(
      "Total time (AHA recommendation): 16 hours"
    );
    expect(formatAhaRecommendedDuration("bls")).toBe("1 hour");
  });
});
