import { eq } from "drizzle-orm";
import { codeReadyEnrollments } from "../../drizzle/schema";
import { nextStep, unlockedFeatures, type CodeReadyFeature } from "@shared/code-ready-pricing";

/**
 * What a learner's Code Ready payments have opened. Returns [] for anyone not in Code Ready, and also when the
 * Code Ready tables cannot be read, so no other course route is ever affected.
 */
export async function codeReadyOpened(db: any, userId: number): Promise<{ features: CodeReadyFeature[]; paidKes: number }> {
  try {
    const [row] = await db
      .select({ paidKes: codeReadyEnrollments.paidKes, openedStage: codeReadyEnrollments.openedStage })
      .from(codeReadyEnrollments)
      .where(eq(codeReadyEnrollments.userId, userId))
      .limit(1);
    if (!row || typeof row.paidKes !== "number") return { features: [], paidKes: 0 };
    // Booking a hands-on day is a payment rule here; the team's readiness is shown on the team page.
    return { features: unlockedFeatures(row.paidKes, { alreadyOpenedStage: row.openedStage ?? 0, cohortHandsOnReady: true }), paidKes: row.paidKes };
  } catch (error) {
    console.warn("[CodeReady] access lookup skipped:", error instanceof Error ? error.message : error);
    return { features: [], paidKes: 0 };
  }
}

/** Names only the next step and its price, never the total. */
export function codeReadyLockedMessage(paidKes: number): string {
  return nextStep(paidKes)?.wording ?? "This opens with your next Code Ready step.";
}
