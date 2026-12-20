import { CODE_READY_TOTAL_KES } from "@shared/code-ready-pricing";
import { seatCreditKes, sponsorReference } from "@shared/code-ready-sponsor";
import { creditPayment, getPaidKes } from "./code-ready-teams";

/**
 * An institution's paid ILSP order gives each assigned provider a Code Ready seat: the amount the institution
 * paid for that provider goes on the provider's own Code Ready ledger, labelled with the institution. Safe to run
 * twice (the reference is per order and provider). It never throws, so a Code Ready problem can never undo or
 * hold up the ILSP payment itself. Returns the amount added.
 */
export async function grantCodeReadySeat(
  db: any,
  input: { userId: number; institutionId: number; orderId: number; institutionPaidKes: number },
): Promise<number> {
  try {
    const amountKes = seatCreditKes({ institutionPaidKes: input.institutionPaidKes, learnerPaidKes: await getPaidKes(db, input.userId), totalKes: CODE_READY_TOTAL_KES });
    if (amountKes <= 0) return 0;
    const { credited } = await creditPayment(db, {
      userId: input.userId,
      amountKes,
      kind: "admin_credit",
      reference: sponsorReference(input.institutionId, `order${input.orderId}-user${input.userId}`),
      note: `Institution seat, ILSP order ${input.orderId}`,
    });
    return credited ? amountKes : 0;
  } catch (e) {
    console.error("[code-ready-seats] could not grant seat", { orderId: input.orderId, userId: input.userId, error: e instanceof Error ? e.message : String(e) });
    return 0;
  }
}
