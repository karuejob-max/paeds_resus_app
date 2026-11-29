import { describe, expect, it } from "vitest";
import { LIFE_SUPPORT_COURSES, addMonthsToDate, courseCodeFor, courseLabel, findCourse, suggestedExpiry } from "./life-support-courses";

describe("life support courses", () => {
  it("has unique codes", () => {
    expect(new Set(LIFE_SUPPORT_COURSES.map(c => c.code)).size).toBe(LIFE_SUPPORT_COURSES.length);
  });
  it("adds months and clamps short months", () => {
    expect(addMonthsToDate("2026-03-15", 24)).toBe("2028-03-15");
    expect(addMonthsToDate("2026-02-28", 24)).toBe("2028-02-28");
    expect(addMonthsToDate("2024-02-29", 12)).toBe("2025-02-28");
    expect(addMonthsToDate("2026-01-31", 1)).toBe("2026-02-28");
  });
  it("suggests an expiry only where the validity is standard", () => {
    expect(suggestedExpiry(findCourse("BLS"), "2026-05-10")).toBe("2028-05-10");
    expect(suggestedExpiry(findCourse("ATLS"), "2026-05-10")).toBe("2030-05-10");
    expect(suggestedExpiry(findCourse("ETAT"), "2026-05-10")).toBeNull();
    expect(suggestedExpiry(findCourse("BLS"), "bad")).toBeNull();
  });
  it("reads old rows that have no course code", () => {
    expect(courseCodeFor("external_aha_acls", null)).toBe("ACLS");
    expect(courseCodeFor("external_aha_other", null)).toBeNull();
    expect(courseCodeFor("external_aha_other", "ATLS")).toBe("ATLS");
    expect(courseLabel("external_aha_pals")).toBe("PALS");
    expect(courseLabel("external_aha_other", "OTHER", "ENPC")).toBe("ENPC");
    expect(courseLabel("external_aha_other", "ETAT")).toBe("ETAT");
  });
});
