import { CODE_READY_LADDER, CODE_READY_TOTAL_KES, moveLegacyLearner } from "./code-ready-pricing";

/**
 * Stage 3: moving a NERP or IERP learner into Code Ready. Pure rules.
 *
 * The promise to the learner: what they paid counts, nothing already opened closes, and they keep the ACLS card
 * unless they choose to drop it. Each old payment is carried as its own ledger entry with a stable reference, so
 * running the move again only picks up payments made since the last run and never counts one twice.
 */

export type LegacyProgramme = "nerp" | "ierp";

export type LegacyPayment = { reference: string; amountKes: number; /** When it was really paid on the old programme. */ paidAt?: Date | null };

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
  /** When the old record was opened: the date used for money recorded by hand with no payment row. */
  recordedAt?: Date | null;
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
  /** The learner's own first payment on the old programme (earliest payment, or the record date for hand-recorded money). */
  firstPaidAt: Date | null;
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

export function planMove(learner: LegacyLearner, options: { inBothProgrammes?: boolean } = {}): MovePlan {
  const payments = learner.payments.filter((p) => p.amountKes > 0).map((p) => ({ reference: p.reference, amountKes: Math.round(p.amountKes), ...(p.paidAt ? { paidAt: p.paidAt } : {}) }));
  const fromPayments = payments.reduce((sum, p) => sum + p.amountKes, 0);
  const recorded = Math.max(0, Math.round(learner.recordedPaidKes));
  const entries = [...payments];
  const gap = recorded - fromPayments;
  // The reference includes the target total, so a later correction adds only the new difference.
  if (gap > 0) entries.push({ reference: `${learner.recordReference}:to${recorded}`, amountKes: gap, ...(learner.recordedAt ? { paidAt: learner.recordedAt } : {}) });
  const paidKes = Math.max(recorded, fromPayments);
  const openedStage = legacyOpenedStage(paidKes, learner.feeKes);
  const flags: MoveFlag[] = [];
  if (paidKes > 7_000) flags.push("paid_over_7000_check_card_bought");
  if (learner.feeKes < LEGACY_STANDARD_FEE_KES) flags.push("sponsored_or_discounted_fee_review");
  if (recorded > 0 && recorded < fromPayments) flags.push("record_below_payments_review");
  if (options.inBothProgrammes) flags.push("in_both_programmes_review");
  if (learner.closed && paidKes > 0) flags.push("withdrawn_with_money_review");
  const dates = entries.map((e) => e.paidAt).filter((d): d is Date => d instanceof Date && !Number.isNaN(d.getTime()));
  const firstPaidAt = dates.length ? new Date(Math.min(...dates.map((d) => d.getTime()))) : null;
  const keep = moveLegacyLearner({ paidKes, keepsAclsCard: true, alreadyOpenedStage: openedStage });
  const drop = moveLegacyLearner({ paidKes, keepsAclsCard: false, alreadyOpenedStage: openedStage });
  return {
    userId: learner.userId,
    programme: learner.programme,
    entries,
    paidKes,
    openedStage,
    owedKeepingCardKes: keep.owedKes,
    owedDroppingCardKes: drop.owedKes,
    firstPaidAt,
    flags,
    blocked: flags.some((f) => BLOCKING_FLAGS.includes(f)),
  };
}

/**
 * Paying after the switch: a moved learner keeps the old programmes' freedom to pay any amount towards their own
 * total. The smallest payment is KES 1,000, or the balance when less is left.
 */
export type MovedPayment = { balanceKes: number; minKes: number; suggestedKes: number; wording: string };

export function movedPayment(input: { paidKes: number; keepsAclsCard: boolean; openedStage: number }): MovedPayment | null {
  const { balanceKes, paidKes } = moveLegacyLearner({ paidKes: input.paidKes, keepsAclsCard: input.keepsAclsCard });
  if (balanceKes <= 0) return null;
  const money = (n: number) => `KES ${n.toLocaleString("en-US")}`;
  const minKes = Math.min(1_000, balanceKes);
  const next = CODE_READY_LADDER.find((s) => s.cumulativeKes > paidKes && s.stage > input.openedStage);
  const suggestedKes = next ? next.cumulativeKes - paidKes : Math.min(2_500, balanceKes);
  const wording = next
    ? `${money(suggestedKes)} more opens: ${next.title}.`
    : `${money(balanceKes)} left to pay. Pay any amount from ${money(minKes)}.`;
  return { balanceKes, minKes, suggestedKes, wording };
}

export type CardChoiceBlock = "not_moved" | "card_already_bought" | "check_card_first";
export const CARD_CHOICE_MESSAGES: Record<CardChoiceBlock, string> = {
  not_moved: "The card choice is for learners who joined from NERP or IERP.",
  card_already_bought: "Your AHA card is already bought, so it stays with you.",
  check_card_first: `You have paid more than KES ${CODE_READY_TOTAL_KES.toLocaleString("en-US")}, so your AHA card may already be bought. Contact us if you want to drop it.`,
};
export function canChooseCard(input: { movedFromLegacy: boolean; cardBought: boolean; dropping?: boolean; paidKes?: number }): { ok: true } | { ok: false; block: CardChoiceBlock } {
  if (!input.movedFromLegacy) return { ok: false, block: "not_moved" };
  if (input.cardBought) return { ok: false, block: "card_already_bought" };
  if (input.dropping && (input.paidKes ?? 0) > CODE_READY_TOTAL_KES) return { ok: false, block: "check_card_first" };
  return { ok: true };
}
