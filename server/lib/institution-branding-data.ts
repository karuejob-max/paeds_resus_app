import { eq } from "drizzle-orm";
import { institutionBranding, institutionalAccounts } from "../../drizzle/schema";
import type { getDb } from "../db";
import { accentOrDefault, decodeLogoDataUrl, inspectLogoPng } from "../../shared/institution-branding";
import { isMissingTableError } from "./is-missing-db-table";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export interface InstitutionBrand {
  name: string;
  accent: string;
  verified: boolean;
  /** Only present for verified institutions, so nobody can dress a report up as another hospital. */
  logoDataUrl: string | null;
  logoPng: Buffer | null;
  /** A logo is saved but waiting for verification before it is shown. */
  logoWaitingForVerification: boolean;
}

export async function loadInstitutionBrand(db: Db, institutionId: number): Promise<InstitutionBrand> {
  const [account] = await db.select({ name: institutionalAccounts.companyName, verification: institutionalAccounts.verificationStatus }).from(institutionalAccounts).where(eq(institutionalAccounts.id, institutionId)).limit(1);
  let row: { logoDataUrl: string | null; accentColor: string | null } | undefined;
  try {
    [row] = await db.select({ logoDataUrl: institutionBranding.logoDataUrl, accentColor: institutionBranding.accentColor }).from(institutionBranding).where(eq(institutionBranding.institutionId, institutionId)).limit(1);
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
  }
  const verified = account?.verification === "verified";
  let logoPng: Buffer | null = null;
  let logoDataUrl: string | null = null;
  if (row?.logoDataUrl && verified) {
    const bytes = decodeLogoDataUrl(row.logoDataUrl);
    // Re-check on the way out: a stored value that no longer passes is never drawn.
    if (bytes && inspectLogoPng(bytes).ok) { logoPng = Buffer.from(bytes); logoDataUrl = row.logoDataUrl; }
  }
  return { name: account?.name ?? "", accent: accentOrDefault(row?.accentColor), verified, logoDataUrl, logoPng, logoWaitingForVerification: Boolean(row?.logoDataUrl) && !verified };
}
