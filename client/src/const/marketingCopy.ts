import {
  PAEDS_RESUS_ILS_BASE_PRICE_KES,
  PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES,
} from "@shared/institutional-life-support";

export const COHORT_THRESHOLD = 7;
export const COHORT_LABEL = "cohorts of 7 or more";

// Owner-confirmed standard prices (5 Dec 2026). The old cohort rate now equals the standard price.
export const BLS_PRICE = 7_500;
export const BLS_COHORT_PRICE = 7_500;
export const ACLS_PRICE = 17_500;
export const ACLS_COHORT_PRICE = 17_500;
export const PALS_PRICE = 18_000;
export const BLS_CURRENT_SELF_PAY_PRICE = 7_500;
export const ACLS_CURRENT_SELF_PAY_PRICE = 17_500;
// Owner-confirmed Black November offer, extended to the end of 2026. Checkout reads the live offer set on the admin Pricing page.
export const BLS_BLACK_NOVEMBER_PRICE = 5_500;
export const ACLS_BLACK_NOVEMBER_PRICE = 15_000;
export const BLACK_NOVEMBER_OFFER_ENDS = "31 December 2026";
export const IERP_FULL_PRICE = 15_000;
// Owner-confirmed campaign cutoff; this is not a payment deadline or price change.
export const IERP_ENROLLMENT_CUTOFF = "30 November 2026";
export const NERP_TOTAL_PRICE = 15_000;
export const NERP_INSTALLMENT = 2_500;
export const NERP_INSTALLMENT_COUNT = 6;
export const ILSP_PRICE_PER_STAFF = PAEDS_RESUS_ILS_INSTITUTIONAL_PRICE_KES;
export const ILSP_LIST_PRICE_PER_STAFF = PAEDS_RESUS_ILS_BASE_PRICE_KES;

export const INSTITUTIONAL_GEOGRAPHY_COPY =
  "Paeds Resus is based in Kenya, with our current institutional focus in Central Kenya. ILSP, IERS, and ICPD are built to scale to any facility in Kenya as we grow — East African Community expansion is planned, not yet active. Contact us to discuss your facility.";

export const INSTITUTIONAL_RESPONSE_PROMISE =
  "We will review your facility needs and respond with the right next step for your scope.";

export function formatKes(amount: number): string {
  return `KES ${amount.toLocaleString("en-KE")}`;
}

export function formatCohortLine(base: number, cohort: number): string {
  if (base === cohort) return `${formatKes(base)} per person`;
  return `${formatKes(base)} per person; ${formatKes(cohort)} per person for ${COHORT_LABEL}`;
}

const IERP_CUTOFF_END = new Date("2026-11-30T23:59:59+03:00");

/** Shows the campaign cutoff only until it passes; afterwards it states the standing terms so no expired date is displayed. */
export function formatIerpValueLine(now: Date = new Date()): string {
  const base = `Standard fee: ${formatKes(IERP_FULL_PRICE)}. Includes AHA ACLS certification plus Paeds Resus BLS certification.`;
  return now.getTime() <= IERP_CUTOFF_END.getTime()
    ? `${base} Enrolment cutoff: ${IERP_ENROLLMENT_CUTOFF} (not a payment deadline).`
    : `Start with ${formatKes(NERP_INSTALLMENT)}, then pay the rest of the ${formatKes(IERP_FULL_PRICE)} in instalments. Includes AHA ACLS certification plus Paeds Resus BLS certification.`;
}

export function formatNerpValueLine(): string {
  return `Start with ${formatKes(NERP_INSTALLMENT)}, then pay the rest of the ${formatKes(NERP_TOTAL_PRICE)} in instalments. BLS coursework opens after your first payment`;
}

export const ILSP_TRIAL_LINE =
  "Every enrolled institution also gets 6 months of the Institutional Emergency Readiness System (IERS) and the Institutional CPD Portal (ICPD) free, starting when the ILSP payment is confirmed. After that, IERS is billed per year by facility level and ICPD per year by total staff count.";

export function formatIlspPriceLine(): string {
  return `${formatKes(ILSP_LIST_PRICE_PER_STAFF)} list price; ${formatKes(ILSP_PRICE_PER_STAFF)} per provider for institution-paid cohorts`;
}
