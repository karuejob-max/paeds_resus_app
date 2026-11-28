import { and, eq, inArray, like } from "drizzle-orm";
import {
  ilsOperationalCases,
  institutionProductEntitlements,
  institutionProductSubscriptions,
  institutionSubscriptionEvents,
  institutionalProductCapabilities,
  institutionalProducts,
} from "../../drizzle/schema";
import {
  ILSP_TRIAL_PRODUCTS,
  ILSP_TRIAL_REFERENCE_PREFIX,
  canGrantIlspTrial,
  computeIlspTrialWindow,
  ilspTrialReference,
  resolveIlspTrialPhase,
} from "@shared/ilsp-trial";

type Order = { id: number; institutionalAccountId: number; paymentConfirmedAt?: Date | null };

/**
 * Grant the 6-month IERS + ICPD trial for a paid ILSP order.
 * Idempotent, never overwrites an existing subscription, and NEVER throws:
 * a trial problem must not roll back or fail a confirmed training payment.
 * Failures open an operational case so a human repairs it.
 */
export async function grantIlspTrialForOrder(
  db: any,
  order: Order,
  now = new Date()
): Promise<{ granted: string[]; skipped: string[]; failed: string[] }> {
  const result = { granted: [] as string[], skipped: [] as string[], failed: [] as string[] };
  const window = computeIlspTrialWindow(order.paymentConfirmedAt ?? now);
  const reference = ilspTrialReference(order.id);

  for (const productKey of ILSP_TRIAL_PRODUCTS) {
    try {
      const [product] = await db
        .select({ id: institutionalProducts.id })
        .from(institutionalProducts)
        .where(eq(institutionalProducts.productKey, productKey))
        .limit(1);
      if (!product) throw new Error(`Product ${productKey} is not registered.`);

      const [existing] = await db
        .select({ id: institutionProductSubscriptions.id, status: institutionProductSubscriptions.subscriptionStatus, ref: institutionProductSubscriptions.externalReference })
        .from(institutionProductSubscriptions)
        .where(and(eq(institutionProductSubscriptions.institutionalAccountId, order.institutionalAccountId), eq(institutionProductSubscriptions.productId, product.id)))
        .limit(1);
      if (existing?.ref === reference) {
        result.skipped.push(productKey); // already granted for this order (retry/replay)
        continue;
      }
      if (!canGrantIlspTrial(existing?.status)) {
        result.skipped.push(productKey);
        continue;
      }

      const phase = resolveIlspTrialPhase(now, window);
      const status = phase === "trial" ? "trial" : phase;
      const values = {
        subscriptionStatus: status as "trial" | "grace" | "expired",
        startsAt: window.startsAt,
        renewsAt: window.endsAt,
        expiresAt: window.endsAt,
        graceEndsAt: window.graceEndsAt,
        source: "pilot" as const,
        externalReference: reference,
        notes: "6-month trial included with the Institutional Life Support Program (ILSP).",
      };
      if (existing) {
        await db.update(institutionProductSubscriptions).set({ ...values, cancelledAt: null }).where(eq(institutionProductSubscriptions.id, existing.id));
      } else {
        await db.insert(institutionProductSubscriptions).values({ institutionalAccountId: order.institutionalAccountId, productId: product.id, ...values });
      }
      const [sub] = await db
        .select({ id: institutionProductSubscriptions.id })
        .from(institutionProductSubscriptions)
        .where(and(eq(institutionProductSubscriptions.institutionalAccountId, order.institutionalAccountId), eq(institutionProductSubscriptions.productId, product.id)))
        .limit(1);

      const capabilities = await db
        .select({ capabilityKey: institutionalProductCapabilities.capabilityKey })
        .from(institutionalProductCapabilities)
        .where(and(eq(institutionalProductCapabilities.productId, product.id), eq(institutionalProductCapabilities.status, "active")));
      for (const cap of capabilities) {
        await db
          .insert(institutionProductEntitlements)
          .values({ institutionalAccountId: order.institutionalAccountId, productId: product.id, subscriptionId: sub?.id ?? null, capabilityKey: cap.capabilityKey, entitlementStatus: "active", startsAt: window.startsAt, endsAt: window.graceEndsAt })
          .onDuplicateKeyUpdate({ set: { subscriptionId: sub?.id ?? null, entitlementStatus: "active", startsAt: window.startsAt, endsAt: window.graceEndsAt, updatedAt: now } });
      }
      await db.insert(institutionSubscriptionEvents).values({
        institutionalAccountId: order.institutionalAccountId,
        productId: product.id,
        subscriptionId: sub?.id ?? null,
        eventType: "created",
        previousStatus: existing?.status ?? null,
        currentStatus: status,
        reason: "ILSP payment confirmed: 6-month trial granted.",
        reference,
      });
      result.granted.push(productKey);
    } catch (error) {
      result.failed.push(productKey);
      console.error(`[ILSP trial] grant failed for order ${order.id} (${productKey}):`, error);
    }
  }

  if (result.failed.length) {
    try {
      await db.insert(ilsOperationalCases).values({
        institutionalAccountId: order.institutionalAccountId,
        orderId: order.id,
        category: "payment",
        priority: "high",
        summary: "ILSP trial could not be granted automatically",
        details: `Payment is confirmed but the 6-month trial failed for: ${result.failed.join(", ")}. Grant it manually (Institution products > set subscription status, reference ${reference}).`,
        slaDueAt: new Date(now.getTime() + 24 * 3600_000),
      });
    } catch (error) {
      console.error("[ILSP trial] could not open repair case:", error);
    }
  }
  return result;
}

/** Daily: trial -> grace -> expired for ILSP-trial rows only. Paid subscriptions are never touched. */
export async function sweepIlspTrials(db: any, now = new Date()): Promise<{ toGrace: number; toExpired: number }> {
  const rows = await db
    .select({
      id: institutionProductSubscriptions.id,
      institutionalAccountId: institutionProductSubscriptions.institutionalAccountId,
      productId: institutionProductSubscriptions.productId,
      status: institutionProductSubscriptions.subscriptionStatus,
      expiresAt: institutionProductSubscriptions.expiresAt,
      graceEndsAt: institutionProductSubscriptions.graceEndsAt,
      ref: institutionProductSubscriptions.externalReference,
    })
    .from(institutionProductSubscriptions)
    .where(and(like(institutionProductSubscriptions.externalReference, `${ILSP_TRIAL_REFERENCE_PREFIX}%`), inArray(institutionProductSubscriptions.subscriptionStatus, ["trial", "grace"])));

  let toGrace = 0;
  let toExpired = 0;
  for (const row of rows) {
    if (!row.expiresAt || !row.graceEndsAt) continue;
    const phase = resolveIlspTrialPhase(now, { endsAt: row.expiresAt, graceEndsAt: row.graceEndsAt });
    if (phase === "trial" || phase === row.status) continue;
    try {
      await db.update(institutionProductSubscriptions).set({ subscriptionStatus: phase }).where(eq(institutionProductSubscriptions.id, row.id));
      if (phase === "grace") {
        await db.update(institutionProductEntitlements).set({ entitlementStatus: "grace" }).where(eq(institutionProductEntitlements.subscriptionId, row.id));
        toGrace++;
      } else {
        toExpired++;
      }
      await db.insert(institutionSubscriptionEvents).values({
        institutionalAccountId: row.institutionalAccountId,
        productId: row.productId,
        subscriptionId: row.id,
        eventType: phase === "grace" ? "grace_started" : "expired",
        previousStatus: row.status,
        currentStatus: phase,
        reason: phase === "grace" ? "ILSP trial ended; 14-day grace started." : "ILSP trial and grace ended; subscription required to continue.",
        reference: row.ref,
      });
    } catch (error) {
      console.error(`[ILSP trial] sweep failed for subscription ${row.id}:`, error);
    }
  }
  return { toGrace, toExpired };
}
