/**
 * Code Ready programme, stage 1: the price list, the dollar rule for AHA card add-ons, the four-step
 * payment ladder and the wording of the next step. Pure rules, no I/O, so every figure is testable.
 *
 * Source: "Paeds Resus Code Ready Programme: design for decision" (13 Dec 2026) and the settled
 * decisions of 14-15 Dec 2026. NOTHING HERE IS WIRED INTO CHECKOUT YET. Stage 1 is a tested definition
 * plus an admin-only preview (/admin/code-ready). Nothing a learner sees or pays changes until the owner
 * has seen it and said yes.
 *
 * Brand rule: the programme is "Code Ready"; the credential is the "ResusPass". An AHA card is always
 * called an AHA card. PALS and NRP bonus certificates are Paeds Resus certificates, never AHA cards.
 */

/**
 * The shilling-to-dollar rate used until an admin sets today's. The AHA card add-ons are priced in dollars
 * (owner decision, 16 Dec 2026), so the rate changes only what a learner pays in shillings, never the price.
 */
export const CODE_READY_REFERENCE_KES_PER_USD = 130;

export type CodeReadyCard = "bls" | "acls" | "pals";

/** The AHA card add-on prices in US dollars. */
export const CODE_READY_CARD_USD: Record<CodeReadyCard, number> = { bls: 27, acls: 62, pals: 73 };
/**
 * What each card actually costs Paeds Resus per learner at the reference rate (owner figures, 15 Dec 2026),
 * used only to show the real margin in the admin preview. It is not a price.
 */
export const CODE_READY_AHA_ACTUAL_COST_KES_AT_REFERENCE: Record<CodeReadyCard, number> = { bls: 2_483, acls: 5_948, pals: 7_293 };

export const CODE_READY_BLS_ALONE_KES = 3_000;
export const CODE_READY_TOTAL_KES = 7_000;
/** BLS-only is a standalone professional pathway and includes the AHA BLS eCard. */
export const BLS_ONLY_TOTAL_KES = 7_500;
export const BLS_ONLY_INSTALLMENT_KES = 2_500;
/** Paid to the instructor who runs the hands-on day, from the 7,000. */
export const CODE_READY_INSTRUCTOR_PAY_KES = 1_500;

export const CODE_READY_CARD_LABEL: Record<CodeReadyCard, string> = { bls: "AHA BLS card", acls: "AHA ACLS card", pals: "AHA PALS card" };

function assertRate(kesPerUsd: number) {
  if (!Number.isFinite(kesPerUsd) || kesPerUsd <= 0) throw new Error("The shilling-to-dollar rate must be a positive number");
}

/** What the add-on costs in shillings at the given rate: the dollar price converted, to the nearest shilling. */
export function cardAddOnKes(card: CodeReadyCard, kesPerUsd: number = CODE_READY_REFERENCE_KES_PER_USD): number {
  assertRate(kesPerUsd);
  return Math.round(CODE_READY_CARD_USD[card] * kesPerUsd);
}

/** What is left for Paeds Resus on a card after AHA's real cost at the live rate (the cost scales with the rate). */
export function cardMarginKes(card: CodeReadyCard, kesPerUsd: number = CODE_READY_REFERENCE_KES_PER_USD): number {
  assertRate(kesPerUsd);
  const cost = Math.round((CODE_READY_AHA_ACTUAL_COST_KES_AT_REFERENCE[card] * kesPerUsd) / CODE_READY_REFERENCE_KES_PER_USD);
  return cardAddOnKes(card, kesPerUsd) - cost;
}

/** The AHA PALS card is sold only while Job can issue it through a training site where he has secondary alignment. */
export function isPalsCardOffered(config: { palsIssuingSiteAvailable: boolean }): boolean {
  return config.palsIssuingSiteAvailable === true;
}

export type CodeReadyPriceLine = { key: string; label: string; priceKes: number };

/** The whole price list at a rate. PALS is listed only when the owner has a site that can issue it. */
export function codeReadyPriceList(
  kesPerUsd: number = CODE_READY_REFERENCE_KES_PER_USD,
  options: { palsIssuingSiteAvailable?: boolean } = {},
): CodeReadyPriceLine[] {
  const bls = cardAddOnKes("bls", kesPerUsd);
  const acls = cardAddOnKes("acls", kesPerUsd);
  const lines: CodeReadyPriceLine[] = [
    { key: "bls_alone", label: "Paeds Resus BLS alone", priceKes: CODE_READY_BLS_ALONE_KES },
    { key: "bls_with_card", label: "Paeds Resus BLS with the AHA BLS card", priceKes: CODE_READY_BLS_ALONE_KES + bls },
    { key: "bls_only", label: "BLS-only pathway with AHA BLS eCard processing", priceKes: BLS_ONLY_TOTAL_KES },
    { key: "code_ready", label: "Code Ready (BLS and ACLS)", priceKes: CODE_READY_TOTAL_KES },
    { key: "add_on_bls", label: "AHA BLS card add-on", priceKes: bls },
    { key: "add_on_acls", label: "AHA ACLS card add-on", priceKes: acls },
    { key: "code_ready_acls_card", label: "Code Ready with the AHA ACLS card (new learners)", priceKes: CODE_READY_TOTAL_KES + acls },
    { key: "code_ready_both_cards", label: "Code Ready with both AHA cards", priceKes: CODE_READY_TOTAL_KES + bls + acls },
  ];
  if (isPalsCardOffered({ palsIssuingSiteAvailable: options.palsIssuingSiteAvailable === true })) {
    lines.push({ key: "add_on_pals", label: "AHA PALS card add-on", priceKes: cardAddOnKes("pals", kesPerUsd) });
  }
  return lines;
}

/**
 * ILSP's "both cards" add-on, matched to Code Ready so an institution never pays more than its own staff
 * would. Today's live figure is 18,000; changing it is a later, separate decision (existing agreements).
 */
export function ilspBothCardsAddOnKes(kesPerUsd: number = CODE_READY_REFERENCE_KES_PER_USD): number {
  return cardAddOnKes("bls", kesPerUsd) + cardAddOnKes("acls", kesPerUsd);
}

// ---------------------------------------------------------------------------------------------
// The payment ladder: each online stage opens only when its payment has arrived.
// ---------------------------------------------------------------------------------------------

export const CODE_READY_FIRST_PAYMENT_KES = 1_000;

export const CODE_READY_FEATURES = [
  "join_cohort",
  "bls_coursework",
  "bls_simulations",
  "acls_coursework",
  "acls_prework",
  "acls_team_simulations",
  "hands_on_booking",
  "final_exam",
  "resuspass",
] as const;
export type CodeReadyFeature = (typeof CODE_READY_FEATURES)[number];

export type CodeReadyStage = {
  /** 1 to 4. */
  stage: 1 | 2 | 3 | 4;
  /** What the learner pays at this step. */
  paymentKes: number;
  /** Total paid once this step is paid. */
  cumulativeKes: number;
  title: string;
  opens: readonly CodeReadyFeature[];
  /** What the learner reads about this step before paying it: only the step and its price, never the total first. */
  nextStepWording: string;
};

export const CODE_READY_LADDER: readonly CodeReadyStage[] = [
  {
    stage: 1, paymentKes: 1_000, cumulativeKes: 1_000, title: "Join your team and start BLS",
    opens: ["join_cohort", "bls_coursework", "bls_simulations"],
    nextStepWording: "KES 1,000 starts your BLS and puts you in your team.",
  },
  {
    stage: 2, paymentKes: 2_000, cumulativeKes: 3_000, title: "ACLS coursework",
    opens: ["acls_coursework", "acls_prework"],
    nextStepWording: "Next: KES 2,000 opens ACLS with your team.",
  },
  {
    stage: 3, paymentKes: 2_000, cumulativeKes: 5_000, title: "ACLS simulation practice",
    opens: ["acls_team_simulations"],
    nextStepWording: "Next: KES 2,000 opens ACLS simulation practice, including self-paced scenarios and team sessions.",
  },
  {
    stage: 4, paymentKes: 2_000, cumulativeKes: 7_000, title: "Hands-on day, final exam and ResusPass",
    opens: ["hands_on_booking", "final_exam", "resuspass"],
    nextStepWording: "Next: KES 2,000 opens your hands-on day, the final exam and your ResusPass.",
  },
];

export const BLS_ONLY_LADDER = [
  { stage: 1, paymentKes: BLS_ONLY_INSTALLMENT_KES, cumulativeKes: 2_500, title: "BLS coursework", opens: ["bls_coursework"] as const, nextStepWording: "KES 2,500 starts your BLS coursework." },
  { stage: 2, paymentKes: BLS_ONLY_INSTALLMENT_KES, cumulativeKes: 5_000, title: "BLS simulation practice", opens: ["bls_simulations"] as const, nextStepWording: "Next: KES 2,500 opens BLS simulation practice." },
  { stage: 3, paymentKes: BLS_ONLY_INSTALLMENT_KES, cumulativeKes: 7_500, title: "BLS hands-on training and AHA eCard", opens: ["hands_on_booking", "final_exam", "resuspass"] as const, nextStepWording: "Next: KES 2,500 confirms hands-on training and AHA BLS eCard processing." },
] as const;

export function blsOnlyStage(totalPaidKes: number): 0 | 1 | 2 | 3 {
  const paid = Math.max(0, Number(totalPaidKes) || 0);
  let reached: 0 | 1 | 2 | 3 = 0;
  for (const step of BLS_ONLY_LADDER) if (paid + 0.005 >= step.cumulativeKes) reached = step.stage as 1 | 2 | 3;
  return reached;
}

export function nextBlsOnlyStep(totalPaidKes: number) {
  const paid = Math.max(0, Number(totalPaidKes) || 0);
  const step = BLS_ONLY_LADDER.find(candidate => candidate.cumulativeKes > paid + 0.005);
  if (!step) return null;
  const amountKes = Math.round(step.cumulativeKes - paid);
  return { stage: step.stage, amountKes, title: step.title, wording: amountKes === step.paymentKes ? step.nextStepWording : step.nextStepWording.replace(`KES ${step.paymentKes.toLocaleString("en-US")}`, `KES ${amountKes.toLocaleString("en-US")}`) };
}

export function blsOnlyUnlockedFeatures(totalPaidKes: number): CodeReadyFeature[] {
  const paid = Math.max(0, Number(totalPaidKes) || 0);
  return BLS_ONLY_LADDER.filter(step => paid + 0.005 >= step.cumulativeKes).flatMap(step => [...step.opens]);
}

export const CODE_READY_PUBLIC_WORDING = "Get your team Code Ready, starting with KES 1,000. KES 7,000 in total, paid as you go.";
export const CODE_READY_SHARE_PROMPT = "Bring a colleague into your team";
export const CODE_READY_TEAM_REMINDER = "Your team is at the simulations. KES 2,000 lets you join them.";

const money = (kes: number) => `KES ${kes.toLocaleString("en-US")}`;

/** The highest step whose total has been paid (0 = nothing opened yet). Payments beyond 7,000 change nothing. */
export function paidStage(totalPaidKes: number): 0 | 1 | 2 | 3 | 4 {
  const paid = Math.max(0, Number(totalPaidKes) || 0);
  let reached = 0;
  for (const step of CODE_READY_LADDER) if (paid + 0.005 >= step.cumulativeKes) reached = step.stage;
  return reached as 0 | 1 | 2 | 3 | 4;
}

/**
 * What a learner may open. `alreadyOpenedStage` is the furthest stage they were already given (for example by
 * NERP or IERP): nothing already opened ever closes. The hands-on day also waits for the cohort's booking, so
 * paying 7,000 at once opens everything except that.
 */
export function unlockedFeatures(
  totalPaidKes: number,
  options: { alreadyOpenedStage?: number; cohortHandsOnReady?: boolean } = {},
): CodeReadyFeature[] {
  const stage = Math.max(paidStage(totalPaidKes), Math.min(4, Math.max(0, Math.floor(options.alreadyOpenedStage ?? 0))));
  const features = CODE_READY_LADDER.filter((step) => step.stage <= stage).flatMap((step) => [...step.opens]);
  return options.cohortHandsOnReady === true ? features : features.filter((feature) => feature !== "hands_on_booking");
}

export function canBookHandsOn(totalPaidKes: number, cohortHandsOnReady: boolean, alreadyOpenedStage = 0): boolean {
  return unlockedFeatures(totalPaidKes, { alreadyOpenedStage, cohortHandsOnReady }).includes("hands_on_booking");
}

export type CodeReadyNextStep = {
  stage: 1 | 2 | 3 | 4;
  /** What is still to pay to open this step (smaller than the step's price after a part payment). */
  amountKes: number;
  title: string;
  wording: string;
};

/** The next thing to pay for, or null once the full fee is in. */
export function nextStep(totalPaidKes: number): CodeReadyNextStep | null {
  const paid = Math.max(0, Number(totalPaidKes) || 0);
  const step = CODE_READY_LADDER.find((candidate) => candidate.cumulativeKes > paid + 0.005);
  if (!step) return null;
  const amountKes = Math.round(step.cumulativeKes - paid);
  if (paid <= 0) return { stage: step.stage, amountKes, title: step.title, wording: step.nextStepWording };
  const wording = amountKes === step.paymentKes
    ? step.nextStepWording
    : step.nextStepWording.replace(money(step.paymentKes), money(amountKes));
  return { stage: step.stage, amountKes, title: step.title, wording };
}

/** A reminder for someone who has stopped paying. It names only the next step and its price. */
export function stalledReminder(totalPaidKes: number): string | null {
  const next = nextStep(totalPaidKes);
  if (!next) return null;
  if (next.stage === 3) return CODE_READY_TEAM_REMINDER.replace(money(2_000), money(next.amountKes));
  return `${next.wording.replace(/^Next: /, "Your next step: ")}`;
}

// ---------------------------------------------------------------------------------------------
// Moving existing NERP and IERP learners. Their deal stays intact; nothing already opened closes.
// ---------------------------------------------------------------------------------------------

/** The NERP and IERP price with the AHA ACLS card. Their deal is fixed in shillings and does not follow the rate. */
export const CODE_READY_LEGACY_TOTAL_WITH_CARD_KES = 15_000;

export type LegacyMove = {
  /** What the learner owes in total on the new list. */
  owedKes: number;
  paidKes: number;
  balanceKes: number;
  /**
   * Paid beyond what they now owe (only after dropping the card). Fees stay non-refundable, so this is credit
   * towards PALS, NRP or the yearly Code Ready check, never cash back.
   */
  creditKes: number;
  /** The furthest stage they keep, whichever is higher: what they have paid, or what they were already given. */
  openStage: 0 | 1 | 2 | 3 | 4;
};

export function moveLegacyLearner(input: {
  paidKes: number;
  keepsAclsCard: boolean;
  /** The furthest ladder stage already opened for them under NERP or IERP (0 to 4). */
  alreadyOpenedStage?: number;
}): LegacyMove {
  const paidKes = Math.max(0, Number(input.paidKes) || 0);
  const owedKes = input.keepsAclsCard ? CODE_READY_LEGACY_TOTAL_WITH_CARD_KES : CODE_READY_TOTAL_KES;
  const opened = Math.min(4, Math.max(0, Math.floor(input.alreadyOpenedStage ?? 0)));
  return {
    owedKes,
    paidKes,
    balanceKes: Math.max(0, owedKes - paidKes),
    creditKes: Math.max(0, paidKes - owedKes),
    openStage: Math.max(paidStage(paidKes), opened) as 0 | 1 | 2 | 3 | 4,
  };
}

// ---------------------------------------------------------------------------------------------
// The colleague bonus and the margin per learner.
// ---------------------------------------------------------------------------------------------

/** A colleague counts towards the PALS and NRP bonus only once they have paid through the second step. */
export const CODE_READY_COLLEAGUE_MIN_PAID_KES = 3_000;

export function colleagueCounts(colleagueTotalPaidKes: number): boolean {
  return Math.max(0, Number(colleagueTotalPaidKes) || 0) + 0.005 >= CODE_READY_COLLEAGUE_MIN_PAID_KES;
}

/** What Paeds Resus keeps per learner without a card: the 7,000 less the instructor's share (platform costs not counted). */
export function codeReadyMarginKes(): { totalKes: number; instructorKes: number; keptKes: number } {
  return { totalKes: CODE_READY_TOTAL_KES, instructorKes: CODE_READY_INSTRUCTOR_PAY_KES, keptKes: CODE_READY_TOTAL_KES - CODE_READY_INSTRUCTOR_PAY_KES };
}
