/**
 * BLS + ACLS combo for AHA Direct. Paid once, up front, as one payment. ACLS still waits for the BLS
 * cognitive modules (that rule is unchanged); the combo only changes how the two are paid for.
 * A combo exists only while an admin-created combo offer is running (no standing combo price).
 */
export const BLS_ACLS_BUNDLE_CODE = "bls_acls" as const;
/** servicePrices.programType used for combo offers. Never an AHA course, so resolvePrice ignores it. */
export const BLS_ACLS_BUNDLE_PRICE_KEY = "bundle_bls_acls" as const;

/**
 * What an AHA enrolment had to pay when some of its payments belong to a combo: the combo payments as
 * paid. Returns null when no combo payment is involved, so the normal rule applies.
 */
export function bundleRequiredKes(payments: Array<{ amount?: number | null; bundleCode?: string | null; status?: string | null }>): number | null {
  const bundled = payments.filter(p => p.bundleCode === BLS_ACLS_BUNDLE_CODE && (p.status == null || p.status === "completed"));
  if (bundled.length === 0) return null;
  return bundled.reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
}
