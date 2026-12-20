/**
 * Code Ready bundles: AHA Direct folded into Code Ready (owner decisions, 20 Dec 2026). Pure rules, no I/O.
 *
 * A learner is on one of two tracks, with optional AHA cards on top:
 *   - BLS only: Code Ready's BLS coursework and simulations, KES 4,000 (Paeds Resus certificate).
 *   - Code Ready: BLS and ACLS, KES 7,000 (Paeds Resus certificates).
 * An AHA card is an add-on whose price is set in dollars: the shilling figure below is its price at the reference
 * rate (KES 130 to the dollar) and moves with the rate an administrator sets. The December offer and the NERP/IERP
 * deal are fixed shilling prices.
 *
 * Everything the learner pays goes into ONE ledger (codeReadyPaymentEntries). What they owe is worked out from
 * their choice, the date, and what the ledger shows was paid by an offer's cutoff, so changing bundle or moving
 * from BLS only to Code Ready only ever asks for the difference.
 */
import { CODE_READY_FIRST_PAYMENT_KES, CODE_READY_REFERENCE_KES_PER_USD, CODE_READY_TOTAL_KES } from "./code-ready-pricing";

export type CodeReadyTrack = "bls_only" | "code_ready";

export type BundleChoice = { track: CodeReadyTrack; blsCard: boolean; aclsCard: boolean };

export const BLS_ONLY_TRAINING_KES = 4_000;
/** Card add-ons at the reference rate. They scale with the dollar rate; training prices do not. */
export const BUNDLE_CARD_REFERENCE_KES = { bls: 3_500, acls: 10_500 } as const;
/** Latest the full fee may be paid, before the hands-on day, for an AHA card to be ordered in time. */
export const CARD_PAID_DAYS_BEFORE_DAY = 21;

/** Last moment of 31 December 2026, East Africa Time. The offer is only for those who have paid in full by then. */
export const DECEMBER_OFFER_ENDS_AT = new Date("2027-01-01T00:00:00+03:00");
export const DECEMBER_OFFER_LAST_DAY_LABEL = "31 December 2026";

/** December offer prices (fixed shillings). Code Ready on its own, and with only the BLS card, have no offer. */
const DECEMBER_OFFER_KES = { bls_card: 5_500, cr_acls_card: 15_000, cr_both_cards: 19_500 } as const;

/** NERP and IERP learners with a payment before go-live keep this price for the ACLS card bundle. */
export const LEGACY_ACLS_BUNDLE_KES = 15_000;
export const LEGACY_DEAL_MONTHS = 6;

export type BundleKey = "bls" | "bls_card" | "code_ready" | "cr_bls_card" | "cr_acls_card" | "cr_both_cards";

export const BUNDLE_KEYS: readonly BundleKey[] = ["bls", "bls_card", "code_ready", "cr_bls_card", "cr_acls_card", "cr_both_cards"];

export const BUNDLE_LABEL: Record<BundleKey, string> = {
  bls: "BLS only, Paeds Resus certificate",
  bls_card: "BLS only, with the AHA BLS card",
  code_ready: "Code Ready (BLS and ACLS), Paeds Resus certificates",
  cr_bls_card: "Code Ready with the AHA BLS card",
  cr_acls_card: "Code Ready with the AHA ACLS card",
  cr_both_cards: "Code Ready with both AHA cards",
};

export function bundleKeyOf(choice: BundleChoice): BundleKey {
  if (choice.track === "bls_only") return choice.blsCard ? "bls_card" : "bls";
  if (choice.blsCard && choice.aclsCard) return "cr_both_cards";
  if (choice.aclsCard) return "cr_acls_card";
  return choice.blsCard ? "cr_bls_card" : "code_ready";
}

export function choiceOfBundle(key: BundleKey): BundleChoice {
  switch (key) {
    case "bls": return { track: "bls_only", blsCard: false, aclsCard: false };
    case "bls_card": return { track: "bls_only", blsCard: true, aclsCard: false };
    case "code_ready": return { track: "code_ready", blsCard: false, aclsCard: false };
    case "cr_bls_card": return { track: "code_ready", blsCard: true, aclsCard: false };
    case "cr_acls_card": return { track: "code_ready", blsCard: false, aclsCard: true };
    case "cr_both_cards": return { track: "code_ready", blsCard: true, aclsCard: true };
  }
}

/** BLS only never carries an ACLS card; anything else is returned as given. */
export function normaliseChoice(choice: BundleChoice): BundleChoice {
  return choice.track === "bls_only" ? { ...choice, aclsCard: false } : choice;
}

/** What the training alone costs: the fee that opens the hands-on day, the final exam and the certificates. */
export const trainingKes = (track: CodeReadyTrack): number => (track === "bls_only" ? BLS_ONLY_TRAINING_KES : CODE_READY_TOTAL_KES);

function assertRate(kesPerUsd: number) {
  if (!Number.isFinite(kesPerUsd) || kesPerUsd <= 0) throw new Error("The shilling-to-dollar rate must be a positive number");
}

/** A card add-on in shillings at the given rate, to the nearest KES 10 so a moving rate never shows odd figures. */
export function bundleCardKes(card: "bls" | "acls", kesPerUsd: number = CODE_READY_REFERENCE_KES_PER_USD): number {
  assertRate(kesPerUsd);
  const exact = (BUNDLE_CARD_REFERENCE_KES[card] * kesPerUsd) / CODE_READY_REFERENCE_KES_PER_USD;
  return Math.round(exact / 10) * 10;
}

/** The same figure in dollars, for "USD 26.92 at KES 130" style lines. */
export const bundleCardUsd = (card: "bls" | "acls"): number => Math.round((BUNDLE_CARD_REFERENCE_KES[card] / CODE_READY_REFERENCE_KES_PER_USD) * 100) / 100;

export function standardBundleKes(choice: BundleChoice, kesPerUsd: number = CODE_READY_REFERENCE_KES_PER_USD): number {
  const c = normaliseChoice(choice);
  return trainingKes(c.track) + (c.blsCard ? bundleCardKes("bls", kesPerUsd) : 0) + (c.aclsCard ? bundleCardKes("acls", kesPerUsd) : 0);
}

/** The December price of this bundle, or null when the offer does not cover it. */
export function decemberOfferKes(choice: BundleChoice): number | null {
  const key = bundleKeyOf(normaliseChoice(choice));
  return key === "bls_card" || key === "cr_acls_card" || key === "cr_both_cards" ? DECEMBER_OFFER_KES[key] : null;
}

export type LegacyDeal = { firstPaidAt: Date; deadlineAt: Date };

/** A NERP or IERP learner's own deadline: six calendar months after their own first payment. */
export function legacyDealOf(firstPaidAt: Date): LegacyDeal {
  const deadline = new Date(firstPaidAt.getTime());
  deadline.setUTCMonth(deadline.getUTCMonth() + LEGACY_DEAL_MONTHS);
  return { firstPaidAt, deadlineAt: deadline };
}

/** Counts as enrolled only when a payment was made before the change went live. */
export function legacyEnrolled(firstPaidAt: Date | null | undefined, liveAt: Date): boolean {
  return !!firstPaidAt && firstPaidAt.getTime() < liveAt.getTime();
}

export type PaidEntry = { amountKes: number; at: Date };

const paidBy = (entries: readonly PaidEntry[], cutoff: Date) =>
  entries.filter((e) => e.at.getTime() < cutoff.getTime()).reduce((sum, e) => sum + Math.max(0, e.amountKes), 0);

export type BundleBasis = "december_offer" | "legacy_deal" | "standard";

export type BundleQuote = {
  key: BundleKey;
  choice: BundleChoice;
  basis: BundleBasis;
  /** What they owe in total for this bundle today. */
  owedKes: number;
  paidKes: number;
  balanceKes: number;
  /** Price without any offer. */
  standardKes: number;
  /** A fixed-price offer that is still open to this learner, and what it costs and until when. */
  openOffer: { kind: "december_offer" | "legacy_deal"; priceKes: number; endsAt: Date } | null;
  /** True once an offer has ended and this learner did not earn it, so screens can say it has ended. */
  offerEnded: boolean;
  trainingKes: number;
  cardsKes: number;
};

export type QuoteInput = {
  choice: BundleChoice;
  kesPerUsd?: number;
  now: Date;
  /** Everything they have paid, each with the date it counts from. */
  entries: readonly PaidEntry[];
  /** Cards already bought on the old card-order page: their price is already paid and is left out of what is owed. */
  ownedCards?: { bls?: boolean; acls?: boolean };
  legacy?: LegacyDeal | null;
};

/**
 * What is owed for this bundle. A fixed-price offer applies while it is open, and stays once earned (the ledger shows
 * the full offer price paid by its cutoff). Once an offer has closed unearned, the standard price applies.
 */
export function quoteBundle(input: QuoteInput): BundleQuote {
  const choice = normaliseChoice(input.choice);
  const rate = input.kesPerUsd ?? CODE_READY_REFERENCE_KES_PER_USD;
  const owned = input.ownedCards ?? {};
  const priced: BundleChoice = { ...choice, blsCard: choice.blsCard && !owned.bls, aclsCard: choice.aclsCard && !owned.acls };
  const standard = standardBundleKes(priced, rate);
  const paid = input.entries.reduce((sum, e) => sum + Math.max(0, e.amountKes), 0);

  type Promo = { kind: "december_offer" | "legacy_deal"; priceKes: number; endsAt: Date; earned: boolean; open: boolean };
  const promos: Promo[] = [];

  const december = decemberOfferKes(priced);
  if (december !== null && !owned.bls && !owned.acls) {
    promos.push({
      kind: "december_offer", priceKes: december, endsAt: DECEMBER_OFFER_ENDS_AT,
      earned: paidBy(input.entries, DECEMBER_OFFER_ENDS_AT) >= december, open: input.now.getTime() < DECEMBER_OFFER_ENDS_AT.getTime(),
    });
  }
  if (input.legacy && priced.track === "code_ready" && priced.aclsCard) {
    const promo = LEGACY_ACLS_BUNDLE_KES + (priced.blsCard ? bundleCardKes("bls", rate) : 0);
    promos.push({
      kind: "legacy_deal", priceKes: promo, endsAt: input.legacy.deadlineAt,
      earned: paidBy(input.entries, input.legacy.deadlineAt) >= LEGACY_ACLS_BUNDLE_KES, open: input.now.getTime() < input.legacy.deadlineAt.getTime(),
    });
  }

  // The cheapest promotion that is open or already earned wins; it is never dearer than the standard price.
  const usable = promos.filter((p) => (p.open || p.earned) && p.priceKes < standard).sort((a, b) => a.priceKes - b.priceKes);
  const best = usable[0] ?? null;
  const owedKes = best ? best.priceKes : standard;
  const basis: BundleBasis = best ? best.kind : "standard";
  const stillOpen = best && !best.earned && best.open ? { kind: best.kind, priceKes: best.priceKes, endsAt: best.endsAt } : null;
  const offerEnded = !best && promos.some((p) => !p.open && !p.earned && p.priceKes < standard);

  return {
    key: bundleKeyOf(choice),
    choice,
    basis,
    owedKes,
    paidKes: paid,
    balanceKes: Math.max(0, owedKes - paid),
    standardKes: standard,
    openOffer: stillOpen,
    offerEnded,
    trainingKes: trainingKes(choice.track),
    cardsKes: Math.max(0, owedKes - trainingKes(choice.track)),
  };
}

/** The date the learner's payments first reached what the bundle costs, or null while a balance is left. */
export function fullyPaidAt(entries: readonly PaidEntry[], owedKes: number): Date | null {
  if (owedKes <= 0) return null;
  let sum = 0;
  for (const e of [...entries].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    sum += Math.max(0, e.amountKes);
    if (sum >= owedKes) return e.at;
  }
  return null;
}

export type CardReadiness = "no_card" | "paid_in_time" | "paid_late" | "balance_due";

/**
 * An AHA card is ordered only when the whole bundle fee is in, at least three weeks before the hands-on day.
 * Without a day yet, a fully paid learner is simply on time.
 */
export function cardReadiness(input: { hasCard: boolean; owedKes: number; entries: readonly PaidEntry[]; dayAt?: Date | null }): CardReadiness {
  if (!input.hasCard) return "no_card";
  const at = fullyPaidAt(input.entries, input.owedKes);
  if (!at) return "balance_due";
  if (!input.dayAt) return "paid_in_time";
  const latest = input.dayAt.getTime() - CARD_PAID_DAYS_BEFORE_DAY * 24 * 3600 * 1000;
  return at.getTime() <= latest ? "paid_in_time" : "paid_late";
}

/** The date by which the full fee must be in for a card, given the hands-on day. */
export const cardPaidByDate = (dayAt: Date): Date => new Date(dayAt.getTime() - CARD_PAID_DAYS_BEFORE_DAY * 24 * 3600 * 1000);

// ---------------------------------------------------------------------------------------------
// What the payments open, by track
// ---------------------------------------------------------------------------------------------

export type BundleFeature =
  | "join_cohort" | "bls_coursework" | "bls_simulations"
  | "acls_coursework" | "acls_prework" | "acls_team_simulations"
  | "hands_on_booking" | "final_exam" | "resuspass";

/** BLS only: the first KES 1,000 opens BLS coursework and simulations; the rest of KES 4,000 opens the day, exam and certificate. */
export const BLS_ONLY_LADDER = [
  { stage: 1, paymentKes: CODE_READY_FIRST_PAYMENT_KES, cumulativeKes: CODE_READY_FIRST_PAYMENT_KES, title: "Join your team and start BLS", wording: `KES ${CODE_READY_FIRST_PAYMENT_KES.toLocaleString("en-US")} starts your BLS and puts you in your team.` },
  { stage: 2, paymentKes: BLS_ONLY_TRAINING_KES - CODE_READY_FIRST_PAYMENT_KES, cumulativeKes: BLS_ONLY_TRAINING_KES, title: "BLS hands-on day, final exam and certificate", wording: `Next: KES ${(BLS_ONLY_TRAINING_KES - CODE_READY_FIRST_PAYMENT_KES).toLocaleString("en-US")} opens your BLS hands-on day, the final exam and your certificate.` },
] as const;

export function blsOnlyFeatures(paidKes: number): BundleFeature[] {
  const paid = Math.max(0, Number(paidKes) || 0);
  const out: BundleFeature[] = [];
  if (paid + 0.005 >= BLS_ONLY_LADDER[0].cumulativeKes) out.push("join_cohort", "bls_coursework", "bls_simulations");
  if (paid + 0.005 >= BLS_ONLY_TRAINING_KES) out.push("hands_on_booking", "final_exam", "resuspass");
  return out;
}

/** The next amount to pay on the BLS only track, or null once the training fee is in. */
export function blsOnlyNextStep(paidKes: number): { stage: number; amountKes: number; title: string; wording: string } | null {
  const paid = Math.max(0, Number(paidKes) || 0);
  const step = BLS_ONLY_LADDER.find((s) => s.cumulativeKes > paid + 0.005);
  if (!step) return null;
  const amountKes = Math.round(step.cumulativeKes - paid);
  const wording = amountKes === step.paymentKes ? step.wording : step.wording.replace(`KES ${step.paymentKes.toLocaleString("en-US")}`, `KES ${amountKes.toLocaleString("en-US")}`);
  return { stage: step.stage, amountKes, title: step.title, wording };
}

/** Whether the learner has paid enough to book a hands-on day: the training fee for their track, nothing about a team. */
export const canBookHandsOnDay = (track: CodeReadyTrack, paidKes: number, openedStage = 0): boolean =>
  (Number(paidKes) || 0) + 0.005 >= trainingKes(track) || (track === "code_ready" && openedStage >= 4);
