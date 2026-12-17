import { describe, expect, it } from "vitest";
import { canChooseCard, legacyOpenedStage, movedPayment, planMove, type LegacyLearner } from "./code-ready-move";

const learner = (over: Partial<LegacyLearner> = {}): LegacyLearner => ({
  userId: 1,
  programme: "nerp",
  payments: [{ reference: "nerp-pay:10", amountKes: 2500 }],
  recordedPaidKes: 2500,
  feeKes: 15_000,
  recordReference: "nerp-record:5",
  ...over,
});

describe("moving a NERP or IERP learner", () => {
  it("carries each payment as its own entry and owes 15,000 with the card or 7,000 without", () => {
    const plan = planMove(learner());
    expect(plan.entries).toEqual([{ reference: "nerp-pay:10", amountKes: 2500 }]);
    expect(plan.paidKes).toBe(2500);
    expect(plan.owedKeepingCardKes).toBe(15_000);
    expect(plan.owedDroppingCardKes).toBe(7000);
    expect(plan.blocked).toBe(false);
  });

  it("carries money the old record shows but no payment explains, keyed to the total", () => {
    const plan = planMove(learner({ recordedPaidKes: 4000 }));
    expect(plan.entries).toContainEqual({ reference: "nerp-record:5:to4000", amountKes: 1500 });
    expect(plan.paidKes).toBe(4000);
  });

  it("flags the learner who paid in full to have the card checked, without blocking", () => {
    const plan = planMove(learner({ programme: "ierp", payments: [{ reference: "ierp-pay:1", amountKes: 15_000 }], recordedPaidKes: 15_000 }));
    expect(plan.openedStage).toBe(4);
    expect(plan.flags).toEqual(["paid_over_7000_check_card_bought"]);
    expect(plan.blocked).toBe(false);
  });

  it("blocks sponsored fees, a record below its payments, and people in both programmes", () => {
    expect(planMove(learner({ feeKes: 0 })).blocked).toBe(true);
    expect(planMove(learner({ recordedPaidKes: 1000 })).flags).toContain("record_below_payments_review");
    expect(planMove(learner(), { inBothProgrammes: true }).blocked).toBe(true);
  });

  it("keeps what was open: any payment opened simulations, full payment the hands-on day", () => {
    expect(legacyOpenedStage(0, 15_000)).toBe(0);
    expect(legacyOpenedStage(2500, 15_000)).toBe(3);
    expect(legacyOpenedStage(15_000, 15_000)).toBe(4);
  });

  it("offers the card choice only to moved learners whose card is not bought", () => {
    expect(canChooseCard({ movedFromLegacy: false, cardBought: false })).toEqual({ ok: false, block: "not_moved" });
    expect(canChooseCard({ movedFromLegacy: true, cardBought: true })).toEqual({ ok: false, block: "card_already_bought" });
    expect(canChooseCard({ movedFromLegacy: true, cardBought: false })).toEqual({ ok: true });
  });
});

describe("paying after the switch", () => {
  it("accepts any amount from KES 1,000 up to the learner's own total", () => {
    expect(movedPayment({ paidKes: 2500, keepsAclsCard: true, openedStage: 3 })).toMatchObject({ balanceKes: 12500, minKes: 1000, suggestedKes: 4500 });
    expect(movedPayment({ paidKes: 7500, keepsAclsCard: true, openedStage: 3 })).toMatchObject({ balanceKes: 7500, suggestedKes: 2500 });
    expect(movedPayment({ paidKes: 6500, keepsAclsCard: false, openedStage: 3 })).toMatchObject({ balanceKes: 500, minKes: 500, suggestedKes: 500 });
    expect(movedPayment({ paidKes: 7000, keepsAclsCard: false, openedStage: 4 })).toBeNull();
  });

  it("does not let the card be dropped once more than KES 7,000 is paid", () => {
    expect(canChooseCard({ movedFromLegacy: true, cardBought: false, dropping: true, paidKes: 7500 })).toEqual({ ok: false, block: "check_card_first" });
    expect(canChooseCard({ movedFromLegacy: true, cardBought: false, dropping: false, paidKes: 7500 })).toEqual({ ok: true });
  });
});
