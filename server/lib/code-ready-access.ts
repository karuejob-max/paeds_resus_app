import { eq } from "drizzle-orm";
import { codeReadyEnrollments } from "../../drizzle/schema";
import { nextStep, unlockedFeatures, type CodeReadyFeature, CODE_READY_TOTAL_KES } from "@shared/code-ready-pricing";
import { readCodeReadySponsorships } from "./code-ready-sponsorship";

/**
 * What a learner's Code Ready payments have opened. Returns [] for anyone not in Code Ready, and also when the
 * Code Ready tables cannot be read, so no other course route is ever affected.
 */
export async function codeReadyOpened(db: any, userId: number): Promise<{ features: CodeReadyFeature[]; paidKes: number; sponsoredKes: number; effectivePaidKes: number }> {
  try {
    const [row] = await db
      .select({ paidKes: codeReadyEnrollments.paidKes, openedStage: codeReadyEnrollments.openedStage })
      .from(codeReadyEnrollments)
      .where(eq(codeReadyEnrollments.userId, userId))
      .limit(1);
    if (!row || typeof row.paidKes !== "number") return { features: [], paidKes: 0, sponsoredKes: 0, effectivePaidKes: 0 };
    const sponsorship = await readCodeReadySponsorships(db, userId);
    const effectivePaidKes = Math.min(CODE_READY_TOTAL_KES, row.paidKes + sponsorship.sponsoredKes);
    // Sponsorship opens commercial stages only; clinical prerequisites remain enforced by their own gates.
    return { features: unlockedFeatures(effectivePaidKes, { alreadyOpenedStage: row.openedStage ?? 0, cohortHandsOnReady: true }), paidKes: row.paidKes, sponsoredKes: sponsorship.sponsoredKes, effectivePaidKes };
  } catch (error) {
    console.warn("[CodeReady] access lookup skipped:", error instanceof Error ? error.message : error);
    return { features: [], paidKes: 0, sponsoredKes: 0, effectivePaidKes: 0 };
  }
}

/** Names only the next step and its price, never the total. */
export function codeReadyLockedMessage(paidKes: number): string {
  return nextStep(paidKes)?.wording ?? "This opens with your next Code Ready step.";
}
