import { eq } from "drizzle-orm";
import { codeReadyEnrollments } from "../../drizzle/schema";
import { nextStep, unlockedFeatures, type CodeReadyFeature } from "@shared/code-ready-pricing";
import { blsOnlyFeatures, blsOnlyNextStep } from "@shared/code-ready-bundles";

/**
 * What a learner's Code Ready payments have opened. Returns [] for anyone not in Code Ready, and also when the
 * Code Ready tables cannot be read, so no other course route is ever affected.
 */
export async function codeReadyOpened(db: any, userId: number): Promise<{ features: CodeReadyFeature[]; paidKes: number; track: "code_ready" | "bls_only" }> {
  try {
    const [row] = await db
      .select({ paidKes: codeReadyEnrollments.paidKes, openedStage: codeReadyEnrollments.openedStage, track: codeReadyEnrollments.track, movedAt: codeReadyEnrollments.movedAt })
      .from(codeReadyEnrollments)
      .where(eq(codeReadyEnrollments.userId, userId))
      .limit(1);
    if (!row || typeof row.paidKes !== "number") return { features: [], paidKes: 0, track: "code_ready" };
    // BLS only opens BLS coursework and simulations, then its own day, exam and certificate. Never ACLS.
    if (row.track === "bls_only" && !row.movedAt) return { features: blsOnlyFeatures(row.paidKes) as CodeReadyFeature[], paidKes: row.paidKes, track: "bls_only" };
    // Booking a hands-on day is a payment rule here; the team's readiness is shown on the team page.
    return { features: unlockedFeatures(row.paidKes, { alreadyOpenedStage: row.openedStage ?? 0, cohortHandsOnReady: true }), paidKes: row.paidKes, track: "code_ready" };
  } catch (error) {
    console.warn("[CodeReady] access lookup skipped:", error instanceof Error ? error.message : error);
    return { features: [], paidKes: 0, track: "code_ready" };
  }
}

/** Names only the next step and its price, never the total. */
export function codeReadyLockedMessage(paidKes: number, track: "code_ready" | "bls_only" = "code_ready"): string {
  if (track === "bls_only") return blsOnlyNextStep(paidKes)?.wording ?? "ACLS is part of Code Ready. Add it to your bundle on your Code Ready page.";
  return nextStep(paidKes)?.wording ?? "This opens with your next Code Ready step.";
}
