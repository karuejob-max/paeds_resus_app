import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { sendEmail } from "./email-service";
import { decryptVerificationToken } from "./community-option-b";

const rowsOf = (result: unknown): any[] => Array.isArray(result) && Array.isArray(result[0]) ? result[0] as any[] : [];

export async function runCommunityEmailVerificationOutboxWorker(): Promise<{ attempted: number; sent: number }> {
  const db = await getDb();
  if (!db) return { attempted: 0, sent: 0 };
  const owner = `community-email-worker:${randomUUID()}`;
  const expiry = new Date(Date.now() + 10 * 60 * 1000);
  const rows = rowsOf(await db.execute(sql`
    SELECT o.id, o.registrationId, o.challengeId, r.email, r.fullName, o.tokenCiphertext
    FROM codeReadyCommunityEmailVerificationOutbox o
    JOIN codeReadyCommunityRegistrations r ON r.id = o.registrationId
    JOIN codeReadyCommunityEmailVerificationChallenges c ON c.id = o.challengeId
    WHERE (o.status IN ('pending','failed_retryable') AND (o.nextAttemptAt IS NULL OR o.nextAttemptAt <= NOW()))
       OR (o.status = 'processing' AND o.leaseExpiresAt < NOW())
    ORDER BY o.id LIMIT 20
  `));
  let sent = 0;
  for (const row of rows) {
    const claimed = await db.execute(sql`UPDATE codeReadyCommunityEmailVerificationOutbox SET status = 'processing', leaseOwner = ${owner}, leaseExpiresAt = ${expiry}, attemptCount = attemptCount + 1 WHERE id = ${Number(row.id)} AND ((status IN ('pending','failed_retryable') AND (nextAttemptAt IS NULL OR nextAttemptAt <= NOW())) OR (status = 'processing' AND leaseExpiresAt < NOW()))`);
    if (Number((claimed as any)?.[0]?.affectedRows ?? (claimed as any)?.affectedRows ?? 0) !== 1) continue;
    const secret = process.env.COMMUNITY_VERIFICATION_SECRET;
    if (!secret) continue;
    const token = decryptVerificationToken(String(row.tokenCiphertext), secret);
    const verifyUrl = `${process.env.PUBLIC_APP_URL ?? process.env.APP_BASE_URL ?? "http://localhost:3000"}/code-ready-community/verify-email?token=${encodeURIComponent(token)}`;
    const result = await sendEmail(String(row.email), "code-ready-community-email-verification", { fullName: String(row.fullName), confirmationId: String(row.registrationId), verifyUrl, expiryMinutes: "30" });
    await db.execute(sql`UPDATE codeReadyCommunityEmailVerificationOutbox SET status = ${result.success ? "sent" : "failed_retryable"}, providerMessageId = ${result.messageId ?? null}, lastErrorRedacted = ${result.error?.slice(0, 1000) ?? null}, sentAt = IF(${result.success}, NOW(), sentAt), nextAttemptAt = IF(${result.success}, NULL, DATE_ADD(NOW(), INTERVAL 15 MINUTE)), leaseOwner = NULL, leaseExpiresAt = NULL WHERE id = ${Number(row.id)} AND leaseOwner = ${owner}`);
    if (result.success) sent++;
  }
  return { attempted: rows.length, sent };
}
