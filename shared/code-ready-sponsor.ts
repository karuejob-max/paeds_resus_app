/**
 * Sponsored seats. An institution that pays for a provider's Code Ready seat records it on the learner's own
 * Code Ready ledger as an `admin_credit` whose reference is `ilsp-seat:<institutionId>:<seatKey>`. The learner
 * then looks like any other Code Ready learner, with a "Sponsored by" label. No new ledger kind is needed, so
 * no schema change. See docs/code-ready/ILSP_AS_CODE_READY_SEATS.md.
 */
export const SPONSOR_REFERENCE_PREFIX = "ilsp-seat:";

export function sponsorReference(institutionId: number, seatKey: string): string {
  return `${SPONSOR_REFERENCE_PREFIX}${institutionId}:${seatKey}`;
}

/** The institution id behind a sponsored-seat reference, or null when the reference is anything else. */
export function sponsorInstitutionId(reference: string): number | null {
  if (!reference.startsWith(SPONSOR_REFERENCE_PREFIX)) return null;
  const id = Number(reference.slice(SPONSOR_REFERENCE_PREFIX.length).split(":")[0]);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function sponsoredByLabel(institutionName: string | null | undefined): string | null {
  const name = institutionName?.trim();
  return name ? `Sponsored by ${name}` : null;
}

/**
 * What an institution's seat adds to a learner's Code Ready ledger: what the institution paid for the provider,
 * never more than the learner still needs to reach the full ladder, so a provider who already paid something
 * is not over-credited. Zero means nothing to add.
 */
export function seatCreditKes(input: { institutionPaidKes: number; learnerPaidKes: number; totalKes: number }): number {
  const paid = Math.max(0, Math.floor(input.institutionPaidKes));
  const remaining = Math.max(0, input.totalKes - Math.max(0, input.learnerPaidKes));
  return Math.min(paid, remaining);
}
