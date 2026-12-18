import { and, eq, gt } from "drizzle-orm";
import { codeReadyEnrollments } from "../../drizzle/schema";
import { decodeReferralCode } from "./referral-code";

/**
 * Whether the person who shared a challenge link is a Code Ready learner, read from the invite code in the link. It returns only
 * a yes or no: no name, no id, nothing about their progress. Read-only; any failure answers false so the page just loses its team wording.
 */
export async function sharerIsOnCodeReady(db: any, ref: string | null | undefined): Promise<boolean> {
  const userId = decodeReferralCode(ref);
  if (!userId || !db) return false;
  try {
    const rows = await db.select({ id: codeReadyEnrollments.id }).from(codeReadyEnrollments)
      .where(and(eq(codeReadyEnrollments.userId, userId), gt(codeReadyEnrollments.paidKes, 0))).limit(1);
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}
