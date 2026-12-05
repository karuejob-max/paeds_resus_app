/**
 * ILSP -> 6-month Institutional Emergency Readiness System (IERS) + Institutional
 * CPD Portal (ICPD) trial. Pure rules, no I/O, so they can be tested exhaustively.
 *
 * Product rules (CEO brief):
 *  - The trial starts when the ILSP payment is confirmed (not at sign-up).
 *  - It lasts six calendar months.
 *  - Institutions must be told up front that continuing after the trial is paid:
 *    IERS by facility level, ICPD by total staff count (non-clinical staff included).
 *  - It is granted once per institution and never overwrites a real subscription.
 */
import { type FacilityLevel, calculateInstitutionalPrice, CustomQuoteRequiredError, pricedFacilityLevelFor } from "./institutional-pricing";

export const ILSP_TRIAL_MONTHS = 6;
/** Safety margin after the trial so an emergency-readiness programme is never cut off mid-incident. */
export const ILSP_TRIAL_GRACE_DAYS = 14;
export const ILSP_TRIAL_REFERENCE_PREFIX = "ilsp-trial:";
export const ILSP_TRIAL_PRODUCTS = ["iers", "cpd_portal"] as const;
export type IlspTrialProduct = (typeof ILSP_TRIAL_PRODUCTS)[number];

export function ilspTrialReference(orderId: number): string {
  return `${ILSP_TRIAL_REFERENCE_PREFIX}${orderId}`;
}

export function isIlspTrialReference(ref: string | null | undefined): boolean {
  return Boolean(ref && ref.startsWith(ILSP_TRIAL_REFERENCE_PREFIX));
}

/** Calendar-month add in UTC, clamping to the last day (31 Aug + 6 months = 28/29 Feb, never 3 Mar). */
export function addMonthsUtc(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const targetYear = y + Math.floor(m / 12);
  const targetMonth = ((m % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      targetYear,
      targetMonth,
      Math.min(date.getUTCDate(), lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds()
    )
  );
}

export function computeIlspTrialWindow(paidAt: Date) {
  const startsAt = new Date(paidAt);
  const endsAt = addMonthsUtc(startsAt, ILSP_TRIAL_MONTHS);
  const graceEndsAt = new Date(endsAt.getTime() + ILSP_TRIAL_GRACE_DAYS * 86_400_000);
  return { startsAt, endsAt, graceEndsAt };
}

export type IlspTrialPhase = "trial" | "grace" | "expired";

export function resolveIlspTrialPhase(now: Date, window: { endsAt: Date; graceEndsAt: Date }): IlspTrialPhase {
  if (now.getTime() < window.endsAt.getTime()) return "trial";
  if (now.getTime() < window.graceEndsAt.getTime()) return "grace";
  return "expired";
}

/**
 * A trial is granted only where it cannot displace anything real: no existing
 * subscription row for that product (the ledger holds one row per institution
 * and product, so this also enforces once-per-institution).
 */
export function canGrantIlspTrial(existingStatus: string | null | undefined): boolean {
  return existingStatus == null || existingStatus === "not_subscribed";
}

/** Plain-language post-trial price estimate shown to the institution before they pay. */
export function ilspPostTrialEstimate(input: { careLevel: string | null | undefined; totalStaffCount: number | null | undefined }) {
  const level: FacilityLevel | null = pricedFacilityLevelFor(input.careLevel);
  const iers = level
    ? calculateInstitutionalPrice({ product: "iers", facilityLevel: level, pricingTier: "standard", dataSharingStatus: "consented" }).amountKes
    : null;
  let icpd: number | null = null;
  const staff = input.totalStaffCount ?? 0;
  if (Number.isInteger(staff) && staff > 0) {
    try {
      icpd = calculateInstitutionalPrice({ product: "cpd_portal", staffCount: staff, pricingTier: "standard", dataSharingStatus: "consented" }).amountKes;
    } catch (e) {
      if (!(e instanceof CustomQuoteRequiredError)) throw e;
    }
  }
  return { iersAnnualKes: iers, icpdAnnualKes: icpd, iersNeedsQuote: iers == null, icpdNeedsQuote: icpd == null };
}

export const ILSP_TRIAL_DISCLOSURE =
  "Your ILSP payment includes a 6-month free trial of the Institutional Emergency Readiness System (IERS) and the Institutional CPD Portal (ICPD), starting the day your payment is confirmed. After 6 months, continuing either service is a paid annual subscription: IERS is priced per year by facility level and ICPD per year by your total staff count (clinical and non-clinical). You will get reminders before the trial ends, and a 14-day grace period after it.";

/** What an institution should see about a trial, from ledger fields only. */
export function describeTrialStatus(
  input: { status: string | null | undefined; expiresAt: Date | string | null | undefined; graceEndsAt: Date | string | null | undefined },
  now: Date = new Date()
): { tone: "info" | "warning" | "critical"; headline: string } | null {
  const toDate = (v: Date | string | null | undefined) => (v ? new Date(v) : null);
  const end = toDate(input.expiresAt);
  const graceEnd = toDate(input.graceEndsAt);
  const day = 86_400_000;
  if (input.status === "trial" && end) {
    const days = Math.max(0, Math.ceil((end.getTime() - now.getTime()) / day));
    return {
      tone: days <= 14 ? "warning" : "info",
      headline: days === 0 ? "Your free trial ends today." : `Free trial: ${days} day${days === 1 ? "" : "s"} left.`,
    };
  }
  if (input.status === "grace") {
    const days = graceEnd ? Math.max(0, Math.ceil((graceEnd.getTime() - now.getTime()) / day)) : 0;
    return { tone: "critical", headline: `Your free trial has ended. ${days} day${days === 1 ? "" : "s"} of grace left before access stops.` };
  }
  return null;
}
