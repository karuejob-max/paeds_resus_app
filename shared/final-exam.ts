/** Final AHA online exam, taken per life support course after Phase 3 hands-on training. */
export const FINAL_EXAM_COURSES = ["acls", "pals", "nrp"] as const;
export type FinalExamCourse = (typeof FINAL_EXAM_COURSES)[number];

/** AHA provider-course written exams are passed at 84% or higher. */
export const FINAL_EXAM_PASS_MARK = 84;

export function finalExamPassed(score: number): boolean {
  return Number.isFinite(score) && score >= FINAL_EXAM_PASS_MARK;
}

/** Where learners take the AHA final online exam. */
export const AHA_FINAL_EXAM_URL = "https://elearning.heart.org/mycourse";
