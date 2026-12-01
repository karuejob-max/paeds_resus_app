import { describe, expect, it } from "vitest";
import { ahaProofMissing, isGrandfatheredAhaProof } from "./aha-proof";

const full = { cognitiveModulesComplete: true, videoPreworkCertificateUrl: "a", precourseAssessmentCertificateUrl: "b", precourseAssessmentScreenshotUrl: "c", precourseAssessmentScore: 92, precourseAssessmentPassed: true, submittedAt: "2026-11-20T00:00:00Z" };

describe("ahaProofMissing", () => {
  it("is complete with both certificates, screenshot and a passing score", () => expect(ahaProofMissing(full)).toEqual([]));
  it("asks for the screenshot and score on new submissions", () => {
    expect(ahaProofMissing({ ...full, precourseAssessmentScreenshotUrl: null, precourseAssessmentScore: null })).toEqual(["score screenshot", "score not recorded"]);
  });
  it("grandfathers submissions made before the requirement", () => {
    const old = { ...full, precourseAssessmentScreenshotUrl: null, precourseAssessmentScore: null, precourseAssessmentPassed: null, submittedAt: "2026-10-10T00:00:00Z" };
    expect(isGrandfatheredAhaProof(old.submittedAt)).toBe(true);
    expect(ahaProofMissing(old)).toEqual([]);
  });
  it("still needs both certificates for old submissions", () => {
    expect(ahaProofMissing({ ...full, videoPreworkCertificateUrl: null, submittedAt: "2026-10-10T00:00:00Z" })).toEqual(["video prework certificate"]);
  });
  it("a recorded failing score still blocks", () => {
    expect(ahaProofMissing({ ...full, precourseAssessmentPassed: false })).toEqual(["score is below the pass mark"]);
  });
});
