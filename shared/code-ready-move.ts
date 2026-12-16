import { moveLegacyLearner } from "./code-ready-pricing";

/**
 * Stage 3: moving a NERP or IERP learner into Code Ready. Pure rules.
 *
 * The promise to the learner: what they paid counts, nothing already opened closes, and they keep the ACLS card
 * unless they choose to drop it. Each old payment is carried as its own ledger entry with a stable reference, so
 * running the move again only picks up payments made since the last run and never counts one twice.
 */

export type LegacyProgramme = "nerp" | "ierp";

export type LegacyPayment = { reference: string; amountKes: number };

export type LegacyLearner = {
  userId: number;
  programme: LegacyProgramme;
  /** Completed payments on the old ledger, each with a reference that never changes. */
  payments: LegacyPayment[];
  /** What the old record says they have paid. It can exceed the payments (admin adjustments, cash). */
  recordedPaidKes: number;
  /** What the old programme charges this learner. Below 15,000 means a sponsorship or discount. */
  feeKes: number;
  /** Cancelled or withdrawn on the old programme. */
  closed?: boolean;
  /** A reference for the old record itself, used for any amount not explained by the payments. */
  recordReference: string;
};

export const LEGACY_STANDARD_FEE_KES = 15_000;

export type MoveFlag =
  | "paid_over_7000_check_card_bought"
  | "sponsored_or_discounted_fee_review"
  | "record_below_payments_review"
  | "in_both_programmes_review"
  | "withdrawn_with_money_review";

export const MOVE_FLAG_TEXT: Record<MoveFlag, string> = {
  paid_over_7000_check_card_bought: "Paid more than 7,000: check whether their ACLS card and eBook are already bought.",
  sponsored_or_discounted_fee_review: "Their fee is below 15,000 (sponsored or discounted): agree their deal before moving them.",
  record_below_payments_review: "The old record shows less than the payments add up to: check before moving.",
  withdrawn_with_money_review: "Cancelled or withdrawn but has paid: decide with them before moving.",
  in_both_programmes_review: "In both NERP and IERP: check the payments are not the same money.",
};

/** Flags that stop a learner being moved until someone looks. The card check does not block: they keep the card. */
export const BLOCKING_FLAGS: readonly MoveFlag[] = ["sponsored_or_discounted_fee_review", "record_below_payments_review", "in_both_programmes_review", "withdrawn_with_money_review"];

export type MovePlan = {
  userId: number;
  programme: LegacyProgramme;
  /** Ledger entries to add (ones already carried are ignored by their reference). */
  entries: LegacyPayment[];
  paidKes: number;
  /** The furthest ladder stage to keep open (0 to 4). */
  openedStage: 0 | 1 | 2 | 3 | 4;
  owedKeepingCardKes: number;
  owedDroppingCardKes: number;
  flags: MoveFlag[];
  blocked: boolean;
};

/**
 * What the old programmes opened: any confirmed payment opened BLS and ACLS coursework and online simulation
 * booking (stage 3); the hands-on day (stage 4) needed payment in full.
 */
export function legacyOpenedStage(paidKes: number, feeKes: number): 0 | 3 | 4 {
  if (paidKes <= 0) return 0;
  return paidKes >= feeKes ? 4 : 3;
}

export function planMove(learner: LegacyLearner, options: { inBothProgrammes?: boolean; kesPerUsd?: number } = {}): MovePlan {
  const payments = learner.payments.filter((p) => p.amountKes > 0).map((p) => ({ reference: p.reference, amountKes: Math.round(p.amountKes) }));
  const fromPayments = payments.reduce((sum, p) => sum + p.amountKes, 0);
  const recorded = Math.max(0, Math.round(learner.recordedPaidKes));
  const entries = [...payments];
  const gap = recorded - fromPayments;
  // The reference includes the target total, so a later correction adds only the new difference.
  if (gap > 0) entries.push({ reference: `${learner.recordReference}:to${recorded}`, amountKes: gap });
  const paidKes = Math.max(recorded, fromPayments);
  const openedStage = legacyOpenedStage(paidKes, learner.feeKes);
  const flags: MoveFlag[] = [];
  if (paidKes > 7_000) flags.push("paid_over_7000_check_card_bought");
  if (learner.feeKes < LEGACY_STANDARD_FEE_KES) flags.push("sponsored_or_discounted_fee_review");
  if (recorded > 0 && recorded < fromPayments) flags.push("record_below_payments_review");
  if (options.inBothProgrammes) flags.push("in_both_programmes_review");
  if (learner.closed && paidKes > 0) flags.push("withdrawn_with_money_review");
  const keep = moveLegacyLearner({ paidKes, keepsAclsCard: true, alreadyOpenedStage: openedStage, kesPerUsd: options.kesPerUsd });
  const drop = moveLegacyLearner({ paidKes, keepsAclsCard: false, alreadyOpenedStage: openedStage, kesPerUsd: options.kesPerUsd });
  return {
    userId: learner.userId,
    programme: learner.programme,
    entries,
    paidKes,
    openedStage,
    owedKeepingCardKes: keep.owedKes,
    owedDroppingCardKes: drop.owedKes,
    flags,
    blocked: flags.some((f) => BLOCKING_FLAGS.includes(f)),
  };
}

export type CardChoiceBlock = "not_moved" | "card_already_bought";
export const CARD_CHOICE_MESSAGES: Record<CardChoiceBlock, string> = {
  not_moved: "The card choice is for learners who joined from NERP or IERP.",
  card_already_bought: "Your AHA card is already bought, so it stays with you.",
};
export function canChooseCard(input: { movedFromLegacy: boolean; cardBought: boolean }): { ok: true } | { ok: false; block: CardChoiceBlock } {
  if (!input.movedFromLegacy) return { ok: false, block: "not_moved" };
  if (input.cardBought) return { ok: false, block: "card_already_bought" };
  return { ok: true };
}
