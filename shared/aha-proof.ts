/**
 * What a reviewer needs before verifying a learner's AHA eLearning proof (ACLS/PALS/NRP):
 * the video prework certificate, the passed precourse self-assessment certificate, a screenshot of the score, and the score itself.
 * Submissions made before the screenshot and score were asked for (the requirement arrived on 26 Oct 2026) are grandfathered:
 * both certificates are enough for them, so nobody is penalised for following the rules as they stood.
 */
export const AHA_SCORE_EVIDENCE_REQUIRED_FROM = new Date("2026-10-26T00:00:00Z");

export interface AhaProofFields {
  cognitiveModulesComplete?: boolean | null;
  videoPreworkCertificateUrl?: string | null;
  precourseAssessmentCertificateUrl?: string | null;
  precourseAssessmentScreenshotUrl?: string | null;
  precourseAssessmentScore?: number | string | null;
  precourseAssessmentPassed?: boolean | null;
  submittedAt?: Date | string | null;
}

export function isGrandfatheredAhaProof(submittedAt: Date | string | null | undefined): boolean {
  if (!submittedAt) return false;
  return new Date(submittedAt).getTime() < AHA_SCORE_EVIDENCE_REQUIRED_FROM.getTime();
}

/** Plain-language list of what is still missing; empty means the reviewer may verify. */
export function ahaProofMissing(row: AhaProofFields): string[] {
  const legacy = isGrandfatheredAhaProof(row.submittedAt);
  const missing: string[] = [];
  if (!row.cognitiveModulesComplete) missing.push("cognitive modules not finished");
  if (!row.videoPreworkCertificateUrl) missing.push("video prework certificate");
  if (!row.precourseAssessmentCertificateUrl) missing.push("precourse assessment certificate");
  if (!legacy) {
    if (!row.precourseAssessmentScreenshotUrl) missing.push("score screenshot");
    if (row.precourseAssessmentScore == null) missing.push("score not recorded");
    else if (row.precourseAssessmentPassed !== true) missing.push("score is below the pass mark");
  } else if (row.precourseAssessmentScore != null && row.precourseAssessmentPassed === false) {
    missing.push("score is below the pass mark");
  }
  return missing;
}
