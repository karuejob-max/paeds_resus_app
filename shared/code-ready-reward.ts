import { CODE_READY_COLLEAGUE_MIN_PAID_KES, CODE_READY_TOTAL_KES } from "./code-ready-pricing";

/**
 * Colleague credit (owner idea, 18 Dec 2026): when a colleague who joined through your link has paid KES 3,000 of
 * their own money, KES 500 comes off your own balance, up to KES 3,500 in all. Credit is not cash and never
 * exceeds what you still owe. The amount can be changed, or switched off with 0, by CODE_READY_REFERRAL_CREDIT_KES.
 */
export const REFERRAL_CREDIT_DEFAULT_KES = 500;
export const REFERRAL_CREDIT_CAP_KES = 3_500;
export const REFERRAL_QUALIFYING_KES = CODE_READY_COLLEAGUE_MIN_PAID_KES;

/** The per-colleague amount in force: the default, or the value set by the owner, or 0 when switched off. */
export function referralCreditPerColleagueKes(envValue: string | undefined): number {
  if (envValue === undefined || envValue.trim() === "") return REFERRAL_CREDIT_DEFAULT_KES;
  const n = Number(envValue);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : REFERRAL_CREDIT_DEFAULT_KES;
}

/**
 * Does this colleague count? Only their own money counts (M-Pesa, bank, cash): not credit, an admin adjustment, or
 * money carried over from NERP or IERP, which was ours already.
 */
export function colleagueQualifies(entries: readonly { kind: string; amountKes: number }[]): boolean {
  if (entries.some((e) => e.kind === "carried_over")) return false;
  const own = entries.filter((e) => e.kind === "mpesa" || e.kind === "bank" || e.kind === "cash").reduce((s, e) => s + e.amountKes, 0);
  return own >= REFERRAL_QUALIFYING_KES;
}

/** How much to credit now: the per-colleague amount, held to the cap and to what the founder still owes. */
export function creditToGrant(input: { perColleagueKes: number; alreadyCreditedKes: number; founderPaidKes: number }): number {
  const room = Math.min(REFERRAL_CREDIT_CAP_KES - input.alreadyCreditedKes, CODE_READY_TOTAL_KES - input.founderPaidKes);
  return Math.max(0, Math.min(input.perColleagueKes, room));
}
