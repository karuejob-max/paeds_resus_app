import { describe, expect, it } from "vitest";
import { LIFE_SUPPORT_COURSES, certificateReviewFlags, addMonthsToDate, courseCodeFor, courseLabel, findCourse, suggestedExpiry } from "./life-support-courses";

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

describe("certificateReviewFlags", () => {
  const today = "2026-11-29";
  it("is quiet for a normal AHA card", () => {
    expect(certificateReviewFlags({ credentialType: "external_aha_bls", issuedAt: "2026-05-10", expiresAt: "2028-05-31" }, today)).toEqual([]);
  });
  it("flags a validity that does not match the course", () => {
    expect(certificateReviewFlags({ credentialType: "external_aha_acls", issuedAt: "2026-01-01", expiresAt: "2031-01-01" }, today)[0]).toContain("normally 24");
    expect(certificateReviewFlags({ credentialType: "external_aha_acls", issuedAt: "2026-01-01", expiresAt: "2026-12-31" }, today)[0]).toContain("only about");
  });
  it("flags expired and nearly expired certificates", () => {
    expect(certificateReviewFlags({ credentialType: "external_aha_bls", issuedAt: "2024-01-01", expiresAt: "2026-01-01" }, today)).toContain("This certificate has already expired.");
    expect(certificateReviewFlags({ credentialType: "external_aha_bls", issuedAt: "2024-12-15", expiresAt: "2026-12-15" }, today)).toContain("Expires within a month.");
  });
  it("only questions very long validity for courses with no standard period", () => {
    expect(certificateReviewFlags({ credentialType: "external_aha_other", courseCode: "ETAT", issuedAt: "2026-01-01", expiresAt: "2029-01-01" }, today)).toEqual([]);
    expect(certificateReviewFlags({ credentialType: "external_aha_other", courseCode: "ETAT", issuedAt: "2026-01-01", expiresAt: "2036-01-01" }, today)[0]).toContain("unusually long");
  });
});
