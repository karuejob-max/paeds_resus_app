import { describe, expect, it } from "vitest";
import {
  CODE_READY_LADDER,
  BLS_ONLY_INSTALLMENT_KES,
  BLS_ONLY_LADDER,
  BLS_ONLY_TOTAL_KES,
  blsOnlyStage,
  blsOnlyUnlockedFeatures,
  nextBlsOnlyStep,
  CODE_READY_LEGACY_TOTAL_WITH_CARD_KES,
  CODE_READY_PUBLIC_WORDING,
  canBookHandsOn,
  CODE_READY_CARD_USD,
  cardAddOnKes,
  cardMarginKes,
  codeReadyMarginKes,
  codeReadyPriceList,
  colleagueCounts,
  ilspBothCardsAddOnKes,
  moveLegacyLearner,
  nextStep,
  paidStage,
  stalledReminder,
  unlockedFeatures,
} from "./code-ready-pricing";

describe("card add-ons priced in dollars", () => {
  it("is USD 27 BLS, 62 ACLS and 73 PALS", () => {
    expect(CODE_READY_CARD_USD).toEqual({ bls: 27, acls: 62, pals: 73 });
    expect(cardAddOnKes("bls")).toBe(3_510);
    expect(cardAddOnKes("acls")).toBe(8_060);
    expect(cardAddOnKes("pals")).toBe(9_490);
  });

  it("keeps the dollar price and moves only the shillings", () => {
    expect(cardAddOnKes("acls", 150)).toBe(9_300);
    expect(cardAddOnKes("bls", 129.45)).toBe(3_495);
  });

  it("keeps a positive margin on every card, at the reference rate and above it", () => {
    expect(cardMarginKes("bls")).toBe(3_510 - 2_483);
    expect(cardMarginKes("acls")).toBe(8_060 - 5_948);
    expect(cardMarginKes("pals")).toBe(9_490 - 7_293);
    expect(cardMarginKes("acls", 150)).toBeGreaterThan(2_000);
  });

  it("refuses a nonsense rate", () => {
    expect(() => cardAddOnKes("bls", 0)).toThrow();
    expect(() => cardAddOnKes("bls", Number.NaN)).toThrow();
  });
});

describe("price list", () => {
  const list = Object.fromEntries(codeReadyPriceList().map((line) => [line.key, line.priceKes]));

  it("matches the approved list", () => {
    expect(list.bls_alone).toBe(3_000);
    expect(list.bls_with_card).toBe(6_510);
    expect(list.bls_only).toBe(7_500);
    expect(list.code_ready).toBe(7_000);
    expect(list.add_on_bls).toBe(3_510);
    expect(list.add_on_acls).toBe(8_060);
    expect(list.code_ready_acls_card).toBe(15_060);
    expect(list.code_ready_both_cards).toBe(18_570);
  });

  it("lists the PALS card only while an issuing site is available", () => {
    expect(list.add_on_pals).toBeUndefined();
    expect(codeReadyPriceList(130, { palsIssuingSiteAvailable: true }).find((line) => line.key === "add_on_pals")?.priceKes).toBe(9_490);
  });

  it("equals today's NERP and IERP price when the ACLS card is kept, whatever the rate", () => {
    expect(CODE_READY_LEGACY_TOTAL_WITH_CARD_KES).toBe(15_000);
  });

  it("matches ILSP's both-cards add-on to 11,500 so an institution never pays more than its own staff", () => {
    expect(ilspBothCardsAddOnKes()).toBe(11_570);
  });

  it("keeps about 5,500 of 7,000 after the instructor", () => {
    expect(codeReadyMarginKes()).toEqual({ totalKes: 7_000, instructorKes: 1_500, keptKes: 5_500 });
  });
});

describe("payment ladder", () => {
  it("defines BLS-only as three KES 2,500 payments capped at KES 7,500", () => {
    expect(BLS_ONLY_INSTALLMENT_KES).toBe(2_500);
    expect(BLS_ONLY_TOTAL_KES).toBe(7_500);
    expect(BLS_ONLY_LADDER.map((step) => step.cumulativeKes)).toEqual([2_500, 5_000, 7_500]);
    expect(nextBlsOnlyStep(0)?.amountKes).toBe(2_500);
    expect(nextBlsOnlyStep(2_500)?.amountKes).toBe(2_500);
    expect(nextBlsOnlyStep(7_500)).toBeNull();
    expect(blsOnlyStage(7_499)).toBe(2);
    expect(blsOnlyStage(7_500)).toBe(3);
    expect(blsOnlyUnlockedFeatures(2_500)).toEqual(["bls_coursework"]);
    expect(blsOnlyUnlockedFeatures(5_000)).toEqual(["bls_coursework", "bls_simulations"]);
    expect(blsOnlyUnlockedFeatures(7_500)).toContain("hands_on_booking");
  });

  it("adds up to 7,000 in four steps of 1,000, 2,000, 2,000 and 2,000", () => {
    expect(CODE_READY_LADDER.map((step) => step.paymentKes)).toEqual([1_000, 2_000, 2_000, 2_000]);
    expect(CODE_READY_LADDER.map((step) => step.cumulativeKes)).toEqual([1_000, 3_000, 5_000, 7_000]);
  });

  it("opens each stage only when its total is paid", () => {
    expect(paidStage(0)).toBe(0);
    expect(paidStage(999)).toBe(0);
    expect(paidStage(1_000)).toBe(1);
    expect(paidStage(2_999)).toBe(1);
    expect(paidStage(3_000)).toBe(2);
    expect(paidStage(5_000)).toBe(3);
    expect(paidStage(6_999)).toBe(3);
    expect(paidStage(7_000)).toBe(4);
    expect(paidStage(15_000)).toBe(4);
  });

  it("opens nothing before the first payment", () => {
    expect(unlockedFeatures(0)).toEqual([]);
  });

  it("keeps ACLS closed after stage 1 and simulation practice closed after stage 2", () => {
    expect(unlockedFeatures(1_000)).toEqual(["join_cohort", "bls_coursework", "bls_simulations"]);
    expect(unlockedFeatures(3_000)).toContain("acls_prework");
    expect(unlockedFeatures(3_000)).not.toContain("acls_team_simulations");
    expect(unlockedFeatures(5_000)).toContain("acls_team_simulations");
  });

  it("opens everything except the hands-on day when 7,000 is paid up front, until the cohort books it", () => {
    const features = unlockedFeatures(7_000);
    expect(features).toContain("final_exam");
    expect(features).toContain("resuspass");
    expect(features).not.toContain("hands_on_booking");
    expect(canBookHandsOn(7_000, false)).toBe(false);
    expect(canBookHandsOn(7_000, true)).toBe(true);
    expect(canBookHandsOn(5_000, true)).toBe(false);
  });

  it("never closes a stage that was already opened", () => {
    expect(unlockedFeatures(2_500, { alreadyOpenedStage: 3 })).toContain("acls_team_simulations");
    expect(unlockedFeatures(0, { alreadyOpenedStage: 2 })).toContain("acls_coursework");
  });

  it("clamps a bad already-opened stage", () => {
    expect(unlockedFeatures(0, { alreadyOpenedStage: 99 }).length).toBeGreaterThan(0);
    expect(unlockedFeatures(0, { alreadyOpenedStage: -3 })).toEqual([]);
  });
});

describe("wording of the next step", () => {
  it("says only the next step and its price, never the total first", () => {
    expect(nextStep(0)?.wording).toBe("KES 1,000 starts your BLS and puts you in your team.");
    expect(nextStep(1_000)?.wording).toBe("Next: KES 2,000 opens ACLS with your team.");
    expect(nextStep(3_000)?.wording).toBe("Next: KES 2,000 opens ACLS simulation practice, including self-paced scenarios and team sessions.");
    expect(nextStep(5_000)?.wording).toBe("Next: KES 2,000 opens your hands-on day, the final exam and your ResusPass.");
    for (let paid = 0; paid < 7_000; paid += 500) expect(nextStep(paid)?.wording).not.toContain("7,000");
  });

  it("names the remaining amount after a part payment", () => {
    expect(nextStep(2_000)).toMatchObject({ stage: 2, amountKes: 1_000, wording: "Next: KES 1,000 opens ACLS with your team." });
  });

  it("has no next step once paid in full", () => {
    expect(nextStep(7_000)).toBeNull();
    expect(stalledReminder(7_000)).toBeNull();
  });

  it("uses the public line and the team reminder from the design", () => {
    expect(CODE_READY_PUBLIC_WORDING).toBe("Get your team Code Ready, starting with KES 1,000. KES 7,000 in total, paid as you go.");
    expect(stalledReminder(3_000)).toBe("Your team is at the simulations. KES 2,000 lets you join them.");
    expect(stalledReminder(1_000)).toBe("Your next step: KES 2,000 opens ACLS with your team.");
  });
});

describe("moving NERP and IERP learners", () => {
  it("keeps the ACLS card by default: owes 15,000 and keeps what is already opened", () => {
    expect(moveLegacyLearner({ paidKes: 2_500, keepsAclsCard: true, alreadyOpenedStage: 3 })).toEqual({
      owedKes: 15_000, paidKes: 2_500, balanceKes: 12_500, creditKes: 0, openStage: 3,
    });
  });

  it("owes 7,000 if the card is dropped", () => {
    expect(moveLegacyLearner({ paidKes: 2_500, keepsAclsCard: false })).toMatchObject({ owedKes: 7_000, balanceKes: 4_500, creditKes: 0, openStage: 1 });
  });

  it("turns anything paid above 7,000 into credit when the card is dropped, never cash back", () => {
    expect(moveLegacyLearner({ paidKes: 10_000, keepsAclsCard: false })).toMatchObject({ balanceKes: 0, creditKes: 3_000, openStage: 4 });
    expect(moveLegacyLearner({ paidKes: 10_000, keepsAclsCard: true })).toMatchObject({ balanceKes: 5_000, creditKes: 0 });
  });
});

describe("colleague bonus", () => {
  it("counts a colleague only after the second step, not a first 1,000", () => {
    expect(colleagueCounts(1_000)).toBe(false);
    expect(colleagueCounts(2_999)).toBe(false);
    expect(colleagueCounts(3_000)).toBe(true);
  });
});
