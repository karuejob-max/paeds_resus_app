import { createHmac, timingSafeEqual } from "node:crypto";
import { ENV } from "../_core/env";

/**
 * A person's invite code is their user id in base 36 plus a 3-character keyed checksum, e.g. "1X9K3F".
 * No database column is needed, and ids cannot be guessed into valid codes without the server secret.
 */
const secret = () => ENV.cookieSecret || "paeds-resus-referral-dev";
const check = (idPart: string) => createHmac("sha256", secret()).update(`referral:${idPart}`).digest("hex").slice(0, 3).toUpperCase();

export function encodeReferralCode(userId: number): string {
  const idPart = Math.floor(userId).toString(36).toUpperCase();
  return `${idPart}${check(idPart)}`;
}

/** Returns the referrer's user id, or null if the code is malformed or the checksum does not match. */
export function decodeReferralCode(raw: string | null | undefined): number | null {
  const code = String(raw ?? "").trim().toUpperCase();
  if (!/^[0-9A-Z]{4,12}$/.test(code)) return null;
  const idPart = code.slice(0, -3);
  const given = Buffer.from(code.slice(-3));
  const expected = Buffer.from(check(idPart));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const id = parseInt(idPart, 36);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function referralLink(userId: number): string {
  const base = (process.env.APP_BASE_URL?.trim() || "https://www.paedsresus.com").replace(/\/$/, "");
  return `${base}/register?ref=${encodeReferralCode(userId)}`;
}
