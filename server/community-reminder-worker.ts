import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { sendEmail } from "./email-service";
import { reminderJoinUrl, reminderLabel } from "./community-programme-enrollment";

const leaseMs = 10 * 60 * 1000;
const rowsOf = (result: unknown): any[] => Array.isArray(result) && Array.isArray(result[0]) ? result[0] as any[] : [];

export async function runCommunityReminderWorker(): Promise<{ claimed: number; sent: number; failed: number; cancelled: number }> {
  if (process.env.COMMUNITY_REMINDERS_ENABLED !== "1") return { claimed: 0, sent: 0, failed: 0, cancelled: 0 };
  const db = await getDb();
  if (!db) return { claimed: 0, sent: 0, failed: 0, cancelled: 0 };
  const owner = `community-reminder:${randomUUID()}`;
  const now = new Date();
  const expiry = new Date(now.getTime() + leaseMs);
  const candidates = rowsOf(await db.execute(sql`
    SELECT d.id, d.registrationId, d.sessionId, d.reminderType, r.fullName, r.email, r.status AS registrationStatus,
           r.emailVerificationStatus, r.programmeEnrollmentId, s.topic, s.startsAt, s.meetUrl,
           e.status AS enrollmentStatus
    FROM codeReadyCommunityReminderDeliveries d
    JOIN codeReadyCommunityRegistrations r ON r.id = d.registrationId
    JOIN codeReadyCommunitySessions s ON s.id = d.sessionId
    LEFT JOIN codeReadyCommunityProgrammeEnrollments e ON e.id = r.programmeEnrollmentId
    WHERE ((d.status IN ('pending','failed_retryable') AND d.scheduledAt <= NOW())
       OR (d.status = 'processing' AND d.leaseExpiresAt < NOW()))
    ORDER BY d.scheduledAt ASC, d.id ASC LIMIT 50
  `));
  let sent = 0;
  let failed = 0;
  let cancelled = 0;
  for (const row of candidates) {
    const claimed = await db.execute(sql`
      UPDATE codeReadyCommunityReminderDeliveries
      SET status = 'processing', leaseOwner = ${owner}, leaseExpiresAt = ${expiry}, attemptCount = attemptCount + 1
      WHERE id = ${Number(row.id)} AND ((status IN ('pending','failed_retryable') AND scheduledAt <= NOW()) OR (status = 'processing' AND leaseExpiresAt < NOW()))
    `);
    if (Number((claimed as any)?.[0]?.affectedRows ?? (claimed as any)?.affectedRows ?? 0) !== 1) continue;
    const eligible = row.registrationStatus === "registered" && row.emailVerificationStatus === "verified" && row.enrollmentStatus === "active" && row.email;
    if (!eligible) {
      await db.execute(sql`UPDATE codeReadyCommunityReminderDeliveries SET status = 'cancelled', leaseOwner = NULL, leaseExpiresAt = NULL, lastErrorRedacted = 'Registration or verified delivery eligibility ended' WHERE id = ${Number(row.id)} AND leaseOwner = ${owner}`);
      cancelled++;
      continue;
    }
    const joinUrl = reminderJoinUrl(Number(row.sessionId), row.meetUrl ? String(row.meetUrl) : null);
    const manageUrl = `${process.env.PUBLIC_APP_URL || "https://www.paedsresus.com"}/code-ready-community?sessionId=${Number(row.sessionId)}`;
    const emailResult = await sendEmail(String(row.email), "code-ready-community-session-reminder", {
      fullName: String(row.fullName || "there"),
      reminderLabel: reminderLabel(String(row.reminderType)),
      sessionTitle: String(row.topic || "Code Ready Community readiness session"),
      startsAt: new Intl.DateTimeFormat("en-KE", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(row.startsAt)),
      meetUrl: joinUrl,
      manageUrl,
      sessionId: String(row.sessionId),
    });
    await db.execute(sql`
      UPDATE codeReadyCommunityReminderDeliveries
      SET status = ${emailResult.success ? "sent" : "failed_retryable"}, providerMessageId = ${emailResult.messageId ?? null},
          lastErrorRedacted = ${emailResult.error?.slice(0, 1000) ?? null}, sentAt = ${emailResult.success ? new Date() : null},
          leaseOwner = NULL, leaseExpiresAt = NULL
      WHERE id = ${Number(row.id)} AND leaseOwner = ${owner}
    `);
    if (emailResult.success) sent++; else failed++;
  }
  return { claimed: candidates.length, sent, failed, cancelled };
}
