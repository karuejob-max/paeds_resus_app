/**
 * AHA eLearning prework (Phase 1 evidence) for ACLS and PALS. One definition used by every pathway
 * (self-pay, NERP, ILSP, IERP) so the steps, the 70% pass mark and the wording never drift apart.
 */
export const AHA_PREWORK_PASS_MARK = 70;
export const AHA_ELEARNING_URL = "https://elearning.heart.org";

export type AhaPreworkProgram = "acls" | "pals" | "nrp";

/** The AHA course the learner must search for on elearning.heart.org. */
export function ahaPreworkCourseTitle(program: AhaPreworkProgram): string {
  if (program === "pals") return "PALS Precourse Self-Assessment and Video Prework";
  if (program === "acls") return "ACLS Precourse Self-Assessment and Video Prework";
  return "NRP Online Exam";
}

/** The 70% pass mark applies to the ACLS and PALS Precourse Self-Assessment. */
export function hasPassMark(program: AhaPreworkProgram): boolean {
  return program === "acls" || program === "pals";
}

export function preworkScorePasses(program: AhaPreworkProgram, score: number): boolean {
  return !hasPassMark(program) || score >= AHA_PREWORK_PASS_MARK;
}

export const AHA_PREWORK_RETAKE_MESSAGE = `The Precourse Self-Assessment needs ${AHA_PREWORK_PASS_MARK}% or more. Retake it on elearning.heart.org, then enter your new score here. Phase 1 is not complete until you pass.`;

export function ahaPreworkSteps(program: AhaPreworkProgram): string[] {
  const title = ahaPreworkCourseTitle(program);
  if (program === "nrp") {
    return [
      `Open ${AHA_ELEARNING_URL} and sign in with the same email you used to register on paedsresus.com (create the account first if you do not have one).`,
      `Search for "${title}" and complete it.`,
      "Download or screenshot your result and your completion certificate.",
    ];
  }
  return [
    `Open ${AHA_ELEARNING_URL}. Tap the three dashes at the top left of the screen, then choose Sign in | Sign up. Use the same email you used to register on paedsresus.com.`,
    `Search for "${title}" and complete the Video Prework and the Precourse Self-Assessment. The pass mark is ${AHA_PREWORK_PASS_MARK}%.`,
    "Straight after the self-assessment, take a screenshot or download a PDF of your score. It is only shown at that moment.",
    `After the survey, download the "${title}" Completion Certificate.`,
    "Come back here, enter your score and upload those two files.",
  ];
}
