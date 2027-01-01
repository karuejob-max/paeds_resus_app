import { and, desc, eq, gt, ne } from "drizzle-orm";
import {
  codeReadyEnrollments,
  codeReadySponsorships,
  globalEntitlementRedemptions,
  globalEntitlements,
} from "../../drizzle/schema";
import { CODE_READY_TOTAL_KES } from "@shared/code-ready-pricing";
import { calculateEntitlementPrice } from "./global-entitlements";

type Db = any;

export type CodeReadySponsorshipSummary = {
  sponsoredKes: number;
  effectivePaidKes: number;
  sponsorships: Array<{
    id: number;
    grantReference: string;
    benefitType: "free" | "percentage_discount";
    discountPercent: number | null;
    sponsoredKes: number;
    reason: string;
    expiresAt: Date;
  }>;
};

export function emptyCodeReadySponsorshipSummary(): CodeReadySponsorshipSummary {
  return { sponsoredKes: 0, effectivePaidKes: 0, sponsorships: [] };
}

/**
 * Sponsorship is deliberately read separately from the cash ledger. `paidKes`
 * remains the running total of actual learner payment entries.
 */
export async function readCodeReadySponsorships(db: Db, userId: number): Promise<CodeReadySponsorshipSummary> {
  try {
    const rows = await db
      .select({
        id: codeReadySponsorships.id,
        sponsoredKes: codeReadySponsorships.sponsoredKes,
        grantReference: globalEntitlements.grantReference,
        benefitType: globalEntitlements.benefitType,
        discountPercent: globalEntitlements.discountPercent,
        reason: globalEntitlements.reason,
        expiresAt: globalEntitlements.expiresAt,
      })
      .from(codeReadySponsorships)
      .innerJoin(globalEntitlements, eq(globalEntitlements.id, codeReadySponsorships.entitlementId))
      .where(and(
        eq(codeReadySponsorships.userId, userId),
        ne(globalEntitlements.status, "revoked"),
        gt(globalEntitlements.expiresAt, new Date()),
      ))
      .orderBy(desc(codeReadySponsorships.createdAt));
    const sponsorships = rows.map((row: any) => ({
      ...row,
      sponsoredKes: Number(row.sponsoredKes || 0),
    }));
    return {
      sponsoredKes: Math.min(CODE_READY_TOTAL_KES, sponsorships.reduce((sum: number, row: any) => sum + row.sponsoredKes, 0)),
      effectivePaidKes: 0,
      sponsorships,
    };
  } catch (error) {
    // Safe during a rolling deploy before migration 0243 is applied.
    console.warn("[CodeReady] sponsorship lookup skipped:", error instanceof Error ? error.message : error);
    return emptyCodeReadySponsorshipSummary();
  }
}

/** Apply one named Code Ready grant to the learner's commercial access, never to paidKes. */
export async function applyCodeReadyEntitlementInTransaction(
  tx: Db,
  input: { entitlementId: number; userId: number; redeemedByUserId: number },
) {
  const [entitlement] = await tx
    .select()
    .from(globalEntitlements)
    .where(eq(globalEntitlements.id, input.entitlementId))
    .limit(1);
  if (!entitlement || entitlement.programType !== "code_ready") return null;

  const [existing] = await tx
    .select()
    .from(codeReadyEnrollments)
    .where(eq(codeReadyEnrollments.userId, input.userId))
    .limit(1);
  let enrollmentId = existing?.id;
  if (!enrollmentId) {
    const inserted = await tx.insert(codeReadyEnrollments).values({
      userId: input.userId,
      paidKes: 0,
      source: "admin",
      pathway: "code_ready",
    }).$returningId();
    enrollmentId = Number(inserted[0]?.id ?? 0);
  }
  if (!enrollmentId) throw new Error("Code Ready enrollment could not be created for the sponsored learner.");

  const price = calculateEntitlementPrice(CODE_READY_TOTAL_KES, entitlement.benefitType, entitlement.discountPercent);
  const claim = await tx.update(globalEntitlements).set({
    redemptionCount: 1,
    status: "exhausted",
    updatedAt: new Date(),
  }).where(and(eq(globalEntitlements.id, entitlement.id), eq(globalEntitlements.status, "active")));
  const affectedRows = Number((claim as any)?.[0]?.affectedRows ?? (claim as any)?.affectedRows ?? 0);
  if (affectedRows !== 1) return null;

  const resourceReference = `code-ready-enrollment-${enrollmentId}`;
  await tx.insert(globalEntitlementRedemptions).values({
    entitlementId: entitlement.id,
    targetUserId: input.userId,
    targetInstitutionalAccountId: null,
    programType: "code_ready",
    resourceReference,
    originalAmountKes: price.originalAmountKes,
    discountAmountKes: price.discountAmountKes,
    effectiveAmountKes: price.effectiveAmountKes,
    redeemedByUserId: input.redeemedByUserId,
  });
  await tx.insert(codeReadySponsorships).values({
    entitlementId: entitlement.id,
    enrollmentId,
    userId: input.userId,
    originalAmountKes: price.originalAmountKes,
    sponsoredKes: price.discountAmountKes,
  });
  return { enrollmentId, ...price, grantReference: entitlement.grantReference };
}
