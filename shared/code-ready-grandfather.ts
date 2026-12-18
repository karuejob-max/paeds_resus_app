/**
 * Learners who finished a Paeds Resus course with us before Code Ready are counted as having paid for it.
 * A final certificate (Phase 3 done) for BLS counts as the first step; for ACLS it counts as the whole KES 7,000.
 * Nothing is guessed from payments, because some paid outside the platform.
 */
import { CODE_READY_FIRST_PAYMENT_KES, CODE_READY_TOTAL_KES } from "./code-ready-pricing";

export type FinishedCourses = { bls: boolean; acls: boolean };

export const GRANDFATHER_BLS_KES = CODE_READY_FIRST_PAYMENT_KES;

/** What the finished courses are worth in Code Ready, or 0 when neither is finished. */
export function grandfatherTargetKes(done: FinishedCourses): number {
  if (done.acls) return CODE_READY_TOTAL_KES;
  if (done.bls) return GRANDFATHER_BLS_KES;
  return 0;
}

/** The credit to add: only the part not already on their Code Ready ledger, never a negative amount. */
export function grandfatherCreditKes(done: FinishedCourses, alreadyPaidKes: number): number {
  return Math.max(0, grandfatherTargetKes(done) - Math.max(0, alreadyPaidKes));
}
