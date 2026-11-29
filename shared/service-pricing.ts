import { BLS_ACLS_BUNDLE_CODE, BLS_ACLS_BUNDLE_PRICE_KEY, bundleRequiredKes } from "./aha-bundle";
import { INDEPENDENT_AHA_PRICES_KES, isAhaProgramType, type AhaProgramType } from "./aha-pathways";

/** One row of the admin-managed price list. Dates are plain Date values (UTC instants). */
export type ServicePriceRow = {
  id?: number;
  programType: string;
  kind: "standard" | "offer";
  priceKes: number;
  label: string | null;
  startsAt: Date;
  endsAt: Date | null;
};

export type ResolvedPrice = {
  programType: string;
  priceKes: number;
  /** The normal price, shown struck through while an offer is running. */
  standardKes: number;
  offer: { label: string | null; endsAt: Date | null } | null;
};

const covers = (row: ServicePriceRow, at: Date) =>
  row.startsAt.getTime() <= at.getTime() && (row.endsAt == null || row.endsAt.getTime() > at.getTime());

/**
 * The price a learner pays for a programme at a given moment.
 * A running offer wins (the most recently started one if several overlap); otherwise the latest
 * standard price set on or before that moment; otherwise the built-in default list price.
 */
export function resolvePrice(programType: string, rows: ServicePriceRow[], at: Date = new Date()): ResolvedPrice | null {
  if (!isAhaProgramType(programType)) return null;
  const mine = rows.filter((row) => row.programType === programType);
  const latest = (list: ServicePriceRow[]) => [...list].sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];
  const standardRow = latest(mine.filter((row) => row.kind === "standard" && row.startsAt.getTime() <= at.getTime()));
  const standardKes = standardRow?.priceKes ?? INDEPENDENT_AHA_PRICES_KES[programType as AhaProgramType];
  const offerRow = latest(mine.filter((row) => row.kind === "offer" && covers(row, at)));
  if (offerRow) {
    return { programType, priceKes: offerRow.priceKes, standardKes, offer: { label: offerRow.label, endsAt: offerRow.endsAt } };
  }
  return { programType, priceKes: standardKes, standardKes, offer: null };
}

/**
 * What an enrolment had to pay: the price in force when the learner first paid. A learner who paid the
 * offer price during the offer keeps their access after the offer ends. With no payment yet, today's price.
 */
export function requiredKesForPayments(
  programType: string,
  rows: ServicePriceRow[],
  completedPayments: Array<{ createdAt?: Date | null; amount?: number | null; bundleCode?: string | null; status?: string | null }>,
  now: Date = new Date(),
): number | null {
  // A combo payment (BLS + ACLS) is owed exactly as paid; it never leaves a balance on either course.
  const bundled = bundleRequiredKes(completedPayments);
  if (bundled !== null) return bundled;
  const times = completedPayments.map((p) => p.createdAt?.getTime()).filter((t): t is number => typeof t === "number");
  const at = times.length ? new Date(Math.min(...times)) : now;
  return resolvePrice(programType, rows, at)?.priceKes ?? null;
}

export const MAX_PRICE_KES = 1_000_000;

export type BundleOffer = { code: typeof BLS_ACLS_BUNDLE_CODE; priceKes: number; separatePriceKes: number; label: string | null; endsAt: Date | null };

/** The running BLS + ACLS combo offer, if any. */
export function resolveBlsAclsBundle(rows: ServicePriceRow[], at: Date = new Date()): BundleOffer | null {
  const running = rows
    .filter(r => r.programType === BLS_ACLS_BUNDLE_PRICE_KEY && r.kind === "offer" && r.startsAt.getTime() <= at.getTime() && (r.endsAt == null || r.endsAt.getTime() > at.getTime()))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];
  if (!running) return null;
  const bls = resolvePrice("bls", rows, at);
  const acls = resolvePrice("acls", rows, at);
  if (!bls || !acls) return null;
  return { code: BLS_ACLS_BUNDLE_CODE, priceKes: running.priceKes, separatePriceKes: bls.priceKes + acls.priceKes, label: running.label, endsAt: running.endsAt };
}

