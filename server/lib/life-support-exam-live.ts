import { eq } from "drizzle-orm";
import { platformSettings } from "../../drizzle/schema";
import { EXAM_BANK_VERSION, EXAM_COURSES, type ExamCourse } from "./life-support-exam-bank";

/** platformSettings key holding the question-bank version an admin marked clinically reviewed (BLS and ACLS). */
export const EXAM_LIVE_KEY = "life_support_exam_reviewed_version";

/** BLS and ACLS keep the original key; each other course has its own, so one review never opens another bank. */
export const examLiveKey = (course: ExamCourse) => (course === "bls" || course === "acls" ? EXAM_LIVE_KEY : `${EXAM_LIVE_KEY}:${course}`);

/** A course's exam is open to learners only for the bank version that was reviewed; changing the bank closes it again. */
export async function isExamLive(db: any, course: ExamCourse = "bls"): Promise<boolean> {
  try {
    const [row] = await db.select({ v: platformSettings.settingValue }).from(platformSettings).where(eq(platformSettings.settingKey, examLiveKey(course))).limit(1);
    return row?.v === EXAM_BANK_VERSION[course];
  } catch {
    return false;
  }
}

export async function examLiveByCourse(db: any): Promise<Record<ExamCourse, boolean>> {
  const out = {} as Record<ExamCourse, boolean>;
  for (const c of EXAM_COURSES) out[c] = await isExamLive(db, c);
  return out;
}
