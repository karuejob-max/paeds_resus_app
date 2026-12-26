import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "./db";
import { assertAuthoritativeMapping, getCommunityCalendarProvider } from "./community-calendar-worker";

const rowsOf = (result: unknown): any[] => Array.isArray(result) && Array.isArray(result[0]) ? result[0] as any[] : [];
const leaseMs = 10 * 60 * 1000;
const reconciliationMs = 15 * 60 * 1000;

export async function runCommunityCalendarInvitationWorker(): Promise<{ claimed: number; completed: number; blocked: number }> {
  if (process.env.COMMUNITY_CALENDAR_ENABLED !== "1") return { claimed: 0, completed: 0, blocked: 0 };
  const db = await getDb();
  if (!db) return { claimed: 0, completed: 0, blocked: 0 };
  const owner = `community-worker:${randomUUID()}`;
  const now = new Date();
  const expiry = new Date(now.getTime() + leaseMs);
  const candidates = rowsOf(await db.execute(sql`
    SELECT i.id, i.registrationId, i.sessionId, i.deliveryGeneration, i.emailIdentityId,
           i.calendarId, i.calendarEventId, i.mappingId, i.status,
           ei.normalizedEmail, m.expectedMeetCode, m.expectedStartsAt,
           m.verificationStatus, r.status AS registrationStatus,
           r.emailVerificationStatus, r.calendarDeliveryGeneration
    FROM codeReadyCommunityCalendarInvitations i
    JOIN codeReadyCommunityEmailIdentities ei ON ei.id = i.emailIdentityId
    JOIN codeReadyCommunityCalendarMappings m ON m.id = i.mappingId
    JOIN codeReadyCommunityRegistrations r ON r.id = i.registrationId
    WHERE (i.status IN ('pending','failed_retryable') AND (i.nextAttemptAt IS NULL OR i.nextAttemptAt <= NOW()))
       OR (i.status = 'processing' AND i.leaseExpiresAt < NOW())
    ORDER BY i.id ASC LIMIT 20
  `));
  let completed = 0;
  let blocked = 0;
  for (const row of candidates) {
    const claimed = await db.execute(sql`
      UPDATE codeReadyCommunityCalendarInvitations
      SET status = 'processing', leaseOwner = ${owner}, leaseExpiresAt = ${expiry}, lastHeartbeatAt = ${now},
          attemptCount = attemptCount + 1, firstAttemptAt = COALESCE(firstAttemptAt, ${now}), lastAttemptAt = ${now},
          providerMutationOutcome = 'not_submitted'
      WHERE id = ${Number(row.id)} AND (
        (status IN ('pending','failed_retryable') AND (nextAttemptAt IS NULL OR nextAttemptAt <= NOW()))
        OR (status = 'processing' AND leaseExpiresAt < NOW())
      )
    `);
    if (Number((claimed as any)?.[0]?.affectedRows ?? (claimed as any)?.affectedRows ?? 0) !== 1) continue;
    const eligible = row.registrationStatus === "registered" && row.emailVerificationStatus === "verified" && Number(row.calendarDeliveryGeneration) === Number(row.deliveryGeneration) && row.verificationStatus === "verified";
    if (!eligible) {
      await db.execute(sql`UPDATE codeReadyCommunityCalendarInvitations SET status = 'superseded', completionDisposition = 'late_external_failure', leaseOwner = NULL, leaseExpiresAt = NULL WHERE id = ${Number(row.id)} AND leaseOwner = ${owner}`);
      completed++;
      continue;
    }
    const provider = getCommunityCalendarProvider();
    try {
      const event = await provider.readEvent({ calendarId: String(row.calendarId), eventId: String(row.calendarEventId) });
      assertAuthoritativeMapping({ calendarId: String(row.calendarId), calendarEventId: String(row.calendarEventId), expectedMeetCode: String(row.expectedMeetCode), expectedStartsAt: new Date(row.expectedStartsAt) }, event);
      const finalCheck = rowsOf(await db.execute(sql`SELECT r.status AS registrationStatus, r.emailVerificationStatus, r.calendarDeliveryGeneration, i.status, i.leaseOwner FROM codeReadyCommunityCalendarInvitations i JOIN codeReadyCommunityRegistrations r ON r.id = i.registrationId WHERE i.id = ${Number(row.id)} LIMIT 1`))[0];
      if (!finalCheck || finalCheck.leaseOwner !== owner || finalCheck.status !== "processing" || finalCheck.registrationStatus !== "registered" || finalCheck.emailVerificationStatus !== "verified" || Number(finalCheck.calendarDeliveryGeneration) !== Number(row.deliveryGeneration)) {
        await db.execute(sql`UPDATE codeReadyCommunityCalendarInvitations SET status = 'superseded', completionDisposition = 'late_external_failure', leaseOwner = NULL, leaseExpiresAt = NULL WHERE id = ${Number(row.id)} AND leaseOwner = ${owner}`);
        continue;
      }
      const providerResult = await provider.addAttendee({ calendarId: String(row.calendarId), eventId: String(row.calendarEventId), attendeeEmail: String(row.normalizedEmail), sendUpdates: "all", idempotencyKey: `community:${row.id}:${row.deliveryGeneration}` });
      const outcome = providerResult.outcome;
      await db.execute(sql`INSERT INTO codeReadyCommunityProviderSideEffects (deliveryId, registrationId, sessionId, deliveryGeneration, emailIdentityId, mappingId, leaseOwnerAtSubmission, operationKey, providerRequestId, submittedAt, completedAt, outcome, reconciliationDeadlineAt) VALUES (${Number(row.id)}, ${Number(row.registrationId)}, ${Number(row.sessionId)}, ${Number(row.deliveryGeneration)}, ${Number(row.emailIdentityId)}, ${Number(row.mappingId)}, ${owner}, ${`community:${row.id}:${row.deliveryGeneration}`}, ${providerResult.requestId ?? null}, NOW(), NOW(), ${outcome}, ${outcome === "unknown" ? new Date(Date.now() + reconciliationMs) : null}) ON DUPLICATE KEY UPDATE outcome = VALUES(outcome), completedAt = VALUES(completedAt)`);
      const status = outcome === "succeeded" ? "invited" : outcome === "unknown" ? "blocked_manual_review" : "failed_retryable";
      await db.execute(sql`UPDATE codeReadyCommunityCalendarInvitations SET status = ${status}, providerMutationOutcome = ${outcome}, lastProviderRequestId = ${providerResult.requestId ?? null}, lastErrorCode = IF(${outcome} = 'succeeded', NULL, 'provider_attendee_update_failed'), lastErrorMessageRedacted = ${providerResult.errorMessageRedacted ?? null}, invitedAt = IF(${outcome} = 'succeeded', NOW(), invitedAt), providerMutationCompletedAt = NOW(), completionDisposition = IF(${outcome} = 'unknown', 'ambiguous_readback', 'normal'), leaseOwner = NULL, leaseExpiresAt = NULL, nextAttemptAt = IF(${status} = 'failed_retryable', DATE_ADD(NOW(), INTERVAL 15 MINUTE), NULL) WHERE id = ${Number(row.id)} AND leaseOwner = ${owner} AND deliveryGeneration = ${Number(row.deliveryGeneration)}`);
      if (status === "blocked_manual_review") blocked++;
      else completed++;
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : "provider error";
      await db.execute(sql`UPDATE codeReadyCommunityCalendarInvitations SET status = 'blocked_manual_review', providerMutationOutcome = 'unknown', completionDisposition = 'ambiguous_readback', lastErrorCode = 'provider_or_mapping_error', lastErrorMessageRedacted = ${message}, leaseOwner = NULL, leaseExpiresAt = NULL WHERE id = ${Number(row.id)} AND leaseOwner = ${owner}`);
      blocked++;
    }
  }
  return { claimed: candidates.length, completed, blocked };
}
