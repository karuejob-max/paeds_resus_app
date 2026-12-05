/** AHA eCards are valid for two years from the issue date. The expiry (and every reminder) is derived from the issue date, never typed. */
export const AHA_ECARD_VALID_YEARS = 2;

const AHA_TWO_YEAR_TYPES = ["external_aha_bls", "external_aha_acls", "external_aha_pals", "external_aha_nrp"];

/** The four AHA courses whose eCards last two years. Other courses (ATLS, HBB, and so on) keep their own validity. */
export function isAhaCredentialType(type: string | null | undefined): boolean {
  return typeof type === "string" && AHA_TWO_YEAR_TYPES.includes(type);
}

/** Issue date (YYYY-MM-DD) plus two years; 29 February rolls to 28 February. */
export function ahaExpiryFromIssue(issued: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(issued);
  if (!m) throw new Error("Invalid issue date");
  const y = Number(m[1]) + AHA_ECARD_VALID_YEARS, mo = Number(m[2]), d = Number(m[3]);
  const lastDay = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return `${y}-${String(mo).padStart(2, "0")}-${String(Math.min(d, lastDay)).padStart(2, "0")}`;
}

/** True when a stored expiry is not issue + 2 years (compared by calendar date). */
export function ahaDatesMismatch(issued: Date | string | null | undefined, expires: Date | string | null | undefined): boolean {
  if (!issued || !expires) return true;
  const day = (v: Date | string) => (typeof v === "string" ? v : v.toISOString()).slice(0, 10);
  try { return ahaExpiryFromIssue(day(issued)) !== day(expires); } catch { return true; }
}
