import { describe, expect, it } from "vitest";
import { ahaPreworkCourseTitle, ahaPreworkSteps, preworkScorePasses } from "./aha-prework";

describe("aha prework", () => {
  it("applies the 70% pass mark to ACLS and PALS only", () => {
    expect(preworkScorePasses("acls", 69)).toBe(false);
    expect(preworkScorePasses("acls", 70)).toBe(true);
    expect(preworkScorePasses("pals", 55)).toBe(false);
    expect(preworkScorePasses("nrp", 10)).toBe(true);
  });
  it("names the right AHA course", () => {
    expect(ahaPreworkCourseTitle("pals")).toContain("PALS");
    expect(ahaPreworkCourseTitle("acls")).toContain("ACLS");
  });
  it("tells the learner where to sign in and what to upload", () => {
    const steps = ahaPreworkSteps("acls").join(" ");
    expect(steps).toContain("three dashes");
    expect(steps).toContain("Completion Certificate");
    expect(steps).toContain("70%");
  });
});
