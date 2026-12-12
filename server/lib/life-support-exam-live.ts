import { eq } from "drizzle-orm";
import { platformSettings } from "../../drizzle/schema";
import { LIFE_SUPPORT_EXAM_BANK_VERSION } from "./life-support-exam-bank";

/** platformSettings key holding the question-bank version an admin marked clinically reviewed. */
export const EXAM_LIVE_KEY = "life_support_exam_reviewed_version";

/** The exam is open to learners only for the bank version that was reviewed; changing the bank closes it again. */
export async function isExamLive(db: any): Promise<boolean> {
  try {
    const [row] = await db.select({ v: platformSettings.settingValue }).from(platformSettings).where(eq(platformSettings.settingKey, EXAM_LIVE_KEY)).limit(1);
    return row?.v === LIFE_SUPPORT_EXAM_BANK_VERSION;
  } catch {
    return false;
  }
}
