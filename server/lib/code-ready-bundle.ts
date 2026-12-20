import { and, eq } from "drizzle-orm";
import { codeReadyCardOrders, codeReadyEnrollments, codeReadyEvents, codeReadyPaymentEntries, platformSettings } from "../../drizzle/schema";
import {
  bundleCardKes, bundleCardUsd, bundleKeyOf, cardPaidByDate, cardReadiness, legacyDealOf, legacyEnrolled, quoteBundle, blsOnlyNextStep,
  type BundleChoice, type BundleQuote, type CardReadiness, type CodeReadyTrack, type LegacyDeal, type PaidEntry,
} from "@shared/code-ready-bundles";
import { canChooseCard, CARD_CHOICE_MESSAGES } from "@shared/code-ready-move";
import { nextStep } from "@shared/code-ready-pricing";
import { planMove } from "@shared/code-ready-move";
import { getCardRate } from "./code-ready-rate";
import { gatherLegacyLearners } from "./code-ready-move";
import { CodeReadyError, ensureEnrollment } from "./code-ready-teams";

/**
 * The database side of the Code Ready bundles. One ledger (codeReadyPaymentEntries) holds every shilling a learner
 * pays; what they owe is worked out from their choice, the date and that ledger (see shared/code-ready-bundles.ts).
 */
type Db = any;

const LIVE_KEY = "code_ready_bundles_live_at";

/**
 * The moment bundles went live. Stamped the first time it is asked for after deploy. A NERP or IERP learner counts as
 * enrolled only when their first payment is before it. CODE_READY_BUNDLES_LIVE_AT overrides it (staging, tests).
 * Returns null when it cannot be read: a learner with an old payment is then treated as enrolled, which errs towards
 * the learner rather than quietly taking their deal away.
 */
export async function bundlesLiveAt(db: Db): Promise<Date | null> {
  const fromEnv = process.env.CODE_READY_BUNDLES_LIVE_AT;
  if (fromEnv && !Number.isNaN(new Date(fromEnv).getTime())) return new Date(fromEnv);
  try {
    const read = async () => (await db.select({ v: platformSettings.settingValue }).from(platformSettings).where(eq(platformSettings.settingKey, LIVE_KEY)).limit(1))[0]?.v as string | undefined;
    let value = await read();
    if (!value) {
      const settingValue = new Date().toISOString();
      await db.insert(platformSettings).values({ settingKey: LIVE_KEY, settingValue }).onDuplicateKeyUpdate({ set: { settingKey: LIVE_KEY } });
      value = (await read()) ?? settingValue;
    }
    const at = new Date(value);
    return Number.isNaN(at.getTime()) ? null : at;
  } catch (error) {
    console.warn("[CodeReady] bundle go-live lookup skipped:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** The learner's own NERP or IERP deal, or null when they have none or their first payment came after go-live. */
export async function legacyDealFor(db: Db, userId: number): Promise<LegacyDeal | null> {
  try {
    const learners = await gatherLegacyLearners(db, userId);
    const dates = learners.map((l) => planMove(l).firstPaidAt).filter((d): d is Date => d instanceof Date);
    if (!dates.length) return null;
    const first = new Date(Math.min(...dates.map((d) => d.getTime())));
    const liveAt = (await bundlesLiveAt(db)) ?? new Date(8.64e15);
    return legacyEnrolled(first, liveAt) ? legacyDealOf(first) : null;
  } catch (error) {
    console.warn("[CodeReady] legacy deal lookup skipped:", error instanceof Error ? error.message : error);
    return null;
  }
}

async function ownedLegacyCards(db: Db, userId: number): Promise<{ bls: boolean; acls: boolean }> {
  try {
    const rows = await db.select({ card: codeReadyCardOrders.card, receipt: codeReadyCardOrders.mpesaReceiptNumber }).from(codeReadyCardOrders)
      .where(and(eq(codeReadyCardOrders.userId, userId), eq(codeReadyCardOrders.status, "completed")));
    const own = rows.filter((r: any) => r.receipt !== "bundle");
    return { bls: own.some((r: any) => r.card === "bls"), acls: own.some((r: any) => r.card === "acls") };
  } catch {
    return { bls: false, acls: false };
  }
}

async function ledgerEntries(db: Db, userId: number): Promise<PaidEntry[]> {
  const rows = await db.select({ amountKes: codeReadyPaymentEntries.amountKes, createdAt: codeReadyPaymentEntries.createdAt, paidAt: codeReadyPaymentEntries.paidAt })
    .from(codeReadyPaymentEntries).where(eq(codeReadyPaymentEntries.userId, userId));
  return rows.map((r: any) => ({ amountKes: Number(r.amountKes), at: new Date(r.paidAt ?? r.createdAt) }));
}

export type BundleState = {
  track: CodeReadyTrack;
  moved: boolean;
  choice: BundleChoice;
  paidKes: number;
  openedStage: number;
  kesPerUsd: number;
  legacy: LegacyDeal | null;
  entries: PaidEntry[];
  quote: BundleQuote;
};

/** Where a learner stands on their bundle. A learner with no Code Ready record yet is on Code Ready with no cards. */
export async function bundleState(db: Db, userId: number, options: { now?: Date; legacy?: LegacyDeal | null } = {}): Promise<BundleState> {
  const now = options.now ?? new Date();
  const [e] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  const moved = !!e?.movedAt;
  const track: CodeReadyTrack = e?.track === "bls_only" && !moved ? "bls_only" : "code_ready";
  const choice: BundleChoice = moved
    ? { track: "code_ready", blsCard: !!e?.wantsBlsCard, aclsCard: e?.keepsAclsCard ?? true }
    : { track, blsCard: !!e?.wantsBlsCard, aclsCard: track === "code_ready" && !!e?.wantsAclsCard };
  const entries = e ? await ledgerEntries(db, userId) : [];
  const legacy = options.legacy !== undefined ? options.legacy : e && (moved || (e.source && e.source !== "direct")) ? await legacyDealFor(db, userId) : null;
  const kesPerUsd = (await getCardRate(db)).kesPerUsd;
  const owned = await ownedLegacyCards(db, userId);
  const quote = quoteBundle({ choice, kesPerUsd, now, entries, legacy, ownedCards: owned });
  return { track, moved, choice: quote.choice, paidKes: e?.paidKes ?? 0, openedStage: e?.openedStage ?? 0, kesPerUsd, legacy, entries, quote };
}

/** What a learner may pay now: the next step, or any amount up to the balance once the training steps are done. */
export function paymentRangeOf(s: BundleState): { minKes: number; suggestedKes: number; balanceKes: number } | null {
  const balance = s.quote.balanceKes;
  if (balance <= 0) return null;
  if (s.moved) {
    const toCap = Math.min(1_000, balance);
    const step = nextStep(s.paidKes);
    const suggested = step && step.stage > s.openedStage ? Math.min(step.amountKes, balance) : Math.min(2_500, balance);
    return { minKes: toCap, suggestedKes: Math.max(toCap, suggested), balanceKes: balance };
  }
  const step = s.track === "bls_only" ? blsOnlyNextStep(s.paidKes) : nextStep(s.paidKes);
  if (step) {
    const amount = Math.min(step.amountKes, balance);
    return { minKes: amount, suggestedKes: amount, balanceKes: balance };
  }
  // The training steps are paid; what is left is the AHA card part.
  return { minKes: Math.min(1_000, balance), suggestedKes: balance, balanceKes: balance };
}

const kesText = (n: number) => `KES ${n.toLocaleString("en-US")}`;

/** One plain sentence about the next payment, or null once the whole bundle is paid. */
export function nextPaymentWording(s: BundleState): string | null {
  const balance = s.quote.balanceKes;
  if (balance <= 0) return null;
  if (!s.moved) {
    const step = s.track === "bls_only" ? blsOnlyNextStep(s.paidKes) : nextStep(s.paidKes);
    if (step) return step.wording;
  }
  const cards = [s.quote.choice.blsCard && "AHA BLS card", s.quote.choice.aclsCard && "AHA ACLS card"].filter(Boolean).join(" and ");
  return cards
    ? `${kesText(balance)} is left on your bundle. The full amount, paid at least 3 weeks before your hands-on day, is what lets us order your ${cards}.`
    : `${kesText(balance)} is left to pay.`;
}

/**
 * When the whole fee of a bundle with a card is in, record the card as paid so an administrator can issue it. The AHA
 * card itself is only issued after the learner passes the AHA skills test. Safe to repeat.
 */
export async function syncBundleCardOrders(db: Db, userId: number): Promise<void> {
  try {
    const s = await bundleState(db, userId);
    if (s.quote.balanceKes > 0 || s.paidKes <= 0) return;
    const owned = await ownedLegacyCards(db, userId);
    const wanted = [s.quote.choice.blsCard && !owned.bls && "bls", s.quote.choice.aclsCard && !owned.acls && "acls"].filter(Boolean) as ("bls" | "acls")[];
    for (const card of wanted) {
      const [existing] = await db.select({ id: codeReadyCardOrders.id }).from(codeReadyCardOrders)
        .where(and(eq(codeReadyCardOrders.userId, userId), eq(codeReadyCardOrders.card, card), eq(codeReadyCardOrders.status, "completed"))).limit(1);
      if (existing) continue;
      await db.insert(codeReadyCardOrders).values({ userId, card, usd: Math.round(bundleCardUsd(card)), amountKes: bundleCardKes(card, s.kesPerUsd), status: "completed", mpesaReceiptNumber: "bundle" });
      await db.insert(codeReadyEvents).values({ teamId: null, userId, kind: "card_paid_in_bundle", detail: card });
    }
  } catch (error) {
    console.warn("[CodeReady] card sync skipped:", error instanceof Error ? error.message : error);
  }
}

export type BundleView = {
  key: ReturnType<typeof bundleKeyOf>;
  track: CodeReadyTrack;
  choice: BundleChoice;
  basis: BundleQuote["basis"];
  owedKes: number;
  balanceKes: number;
  standardKes: number;
  trainingKes: number;
  cardsKes: number;
  openOffer: { kind: string; priceKes: number; endsAt: string } | null;
  offerEnded: boolean;
  legacyDeadline: string | null;
  hasCard: boolean;
  cardReadiness: CardReadiness;
  /** With a hands-on day set: the last date the full fee can be paid for a card to be ordered. */
  cardPaidBy: string | null;
};

export function bundleView(s: BundleState, day?: { scheduledFor: Date | null } | null): BundleView {
  const q = s.quote;
  const hasCard = q.choice.blsCard || q.choice.aclsCard;
  const dayAt = day?.scheduledFor ? new Date(day.scheduledFor) : null;
  return {
    key: q.key,
    track: q.choice.track,
    choice: q.choice,
    basis: q.basis,
    owedKes: q.owedKes,
    balanceKes: q.balanceKes,
    standardKes: q.standardKes,
    trainingKes: q.trainingKes,
    cardsKes: q.cardsKes,
    openOffer: q.openOffer ? { kind: q.openOffer.kind, priceKes: q.openOffer.priceKes, endsAt: q.openOffer.endsAt.toISOString() } : null,
    offerEnded: q.offerEnded,
    legacyDeadline: s.legacy ? s.legacy.deadlineAt.toISOString() : null,
    hasCard,
    cardReadiness: cardReadiness({ hasCard, owedKes: q.owedKes, entries: s.entries, dayAt }),
    cardPaidBy: hasCard && dayAt ? cardPaidByDate(dayAt).toISOString() : null,
  };
}

/** A learner picking or changing their bundle. Only moves in directions that never leave money stranded. */
export async function setBundle(db: Db, userId: number, input: BundleChoice) {
  await ensureEnrollment(db, userId, "direct");
  const before = await bundleState(db, userId);
  const [e] = await db.select().from(codeReadyEnrollments).where(eq(codeReadyEnrollments.userId, userId)).limit(1);
  const wants: BundleChoice = input.track === "bls_only" ? { track: "bls_only", blsCard: input.blsCard, aclsCard: false } : input;

  if (before.moved && wants.track === "bls_only") throw new CodeReadyError("bad_request", "You joined from NERP or IERP, so your bundle is Code Ready.");

  const next = quoteBundle({
    choice: wants, kesPerUsd: before.kesPerUsd, now: new Date(), entries: before.entries, legacy: before.legacy, ownedCards: await ownedLegacyCards(db, userId),
  });
  const removing = (before.quote.choice.blsCard && !wants.blsCard) || (before.quote.choice.aclsCard && !wants.aclsCard) || (before.quote.choice.track === "code_ready" && wants.track === "bls_only");
  if (removing) {
    // Money already paid beyond the smaller bundle may already be on order with AHA, and fees are not refunded then.
    if (before.paidKes > next.owedKes) throw new CodeReadyError("bad_request", "You have paid more than this bundle costs, so an AHA card may already be on order. Contact us if you want to change it.");
    const ordered = await db.select({ id: codeReadyCardOrders.id, card: codeReadyCardOrders.card }).from(codeReadyCardOrders).where(and(eq(codeReadyCardOrders.userId, userId), eq(codeReadyCardOrders.status, "completed")));
    if (ordered.some((o: any) => (o.card === "bls" && !wants.blsCard) || (o.card === "acls" && !wants.aclsCard))) {
      throw new CodeReadyError("bad_request", "That AHA card has already been ordered, so it cannot be taken out of your bundle.");
    }
  }

  const set: Record<string, unknown> = { wantsBlsCard: wants.blsCard, bundleChosenAt: new Date() };
  if (before.moved) {
    // A learner who joined from NERP or IERP keeps or drops the ACLS card through the same rule as before.
    if (wants.aclsCard !== before.quote.choice.aclsCard) {
      const can = canChooseCard({ movedFromLegacy: true, cardBought: !!e?.aclsCardBoughtAt, dropping: !wants.aclsCard, paidKes: e?.paidKes ?? 0 });
      if (!can.ok) throw new CodeReadyError("bad_request", CARD_CHOICE_MESSAGES[can.block]);
      set.keepsAclsCard = wants.aclsCard;
    }
  } else {
    set.track = wants.track;
    set.wantsAclsCard = wants.aclsCard;
  }
  await db.update(codeReadyEnrollments).set(set).where(eq(codeReadyEnrollments.userId, userId));
  await db.insert(codeReadyEvents).values({ teamId: null, userId, kind: "bundle_chosen", detail: bundleKeyOf(wants) });
  await syncBundleCardOrders(db, userId);
  return bundleView(await bundleState(db, userId));
}
