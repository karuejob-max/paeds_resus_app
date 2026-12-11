import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { cpdAttendees, cpdEvents, inAppNotifications } from "../../drizzle/schema";
import { nckCodeNotice } from "../../shared/cpd-nck-form";

/** Today in East Africa Time (UTC+3) as YYYY-MM-DD; NCK claim-by dates are Kenyan calendar dates. */
export function todayEat(now = new Date()): string {
  return new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function isoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

/**
 * Tell verified attendees that the NCK code for a session is available.
 * Only attendance_verified attendees with a linked account are notified, never
 * people who only registered. One notice per attendee per session (dedupeKey).
 * Nothing is sent once NCK's claim-by date has passed. Failures never undo the
 * code or attendance write that triggered them.
 */
export async function notifyNckCodeAvailable(
  db: any,
  input: { eventId: number; attendeeIds?: number[]; now?: Date },
): Promise<{ notified: number; skippedReason?: string }> {
  try {
    const [event] = await db
      .select({
        id: cpdEvents.id,
        name: cpdEvents.name,
        institutionalAccountId: cpdEvents.institutionalAccountId,
        cpdCode: cpdEvents.cpdCode,
        nckClaimByDate: cpdEvents.nckClaimByDate,
        lifecycleStatus: cpdEvents.lifecycleStatus,
      })
      .from(cpdEvents)
      .where(eq(cpdEvents.id, input.eventId))
      .limit(1);
    const claimBy = isoDate(event?.nckClaimByDate);
    if (!event?.cpdCode || !claimBy) return { notified: 0, skippedReason: "no_code" };
    if (["cancelled", "voided"].includes(event.lifecycleStatus ?? "")) return { notified: 0, skippedReason: "inactive" };
    if (claimBy < todayEat(input.now)) return { notified: 0, skippedReason: "claim_window_closed" };

    const conditions = [
      eq(cpdAttendees.cpdEventId, event.id),
      eq(cpdAttendees.attendanceStatus, "attendance_verified"),
      isNotNull(cpdAttendees.userId),
    ];
    if (input.attendeeIds) {
      if (input.attendeeIds.length === 0) return { notified: 0 };
      conditions.push(inArray(cpdAttendees.id, input.attendeeIds));
    }
    const attendees: { id: number; userId: number | null }[] = await db
      .select({ id: cpdAttendees.id, userId: cpdAttendees.userId })
      .from(cpdAttendees)
      .where(and(...conditions));
    const candidates = attendees.filter((row): row is { id: number; userId: number } => row.userId != null);
    if (candidates.length === 0) return { notified: 0 };

    const keys = candidates.map(row => `nck_code:${event.id}:${row.id}`);
    const already: { dedupeKey: string | null }[] = await db
      .select({ dedupeKey: inAppNotifications.dedupeKey })
      .from(inAppNotifications)
      .where(inArray(inAppNotifications.dedupeKey, keys));
    const sent = new Set(already.map(row => row.dedupeKey));
    const notice = nckCodeNotice({ sessionName: event.name, claimByDate: claimBy });
    const dueAt = new Date(`${claimBy}T20:59:59.000Z`); // 23:59:59 EAT on the claim-by date
    const rows = candidates
      .filter(row => !sent.has(`nck_code:${event.id}:${row.id}`))
      .map(row => ({
        userId: row.userId,
        type: "cpd_nck_code",
        domain: "cpd",
        severity: "info",
        requiresAction: true,
        institutionId: event.institutionalAccountId,
        dueAt,
        title: notice.title,
        body: notice.body,
        actionUrl: "/my-cpd",
        relatedId: event.id,
        dedupeKey: `nck_code:${event.id}:${row.id}`,
      }));
    if (rows.length > 0) await db.insert(inAppNotifications).values(rows);
    await db.update(cpdEvents).set({ nckCodeNotifiedAt: new Date() }).where(eq(cpdEvents.id, event.id));
    return { notified: rows.length };
  } catch (error) {
    console.error("[cpd-nck-notify] notification failed", error);
    return { notified: 0, skippedReason: "error" };
  }
}
