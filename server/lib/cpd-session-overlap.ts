import { and, eq, ne, notInArray, or, sql } from "drizzle-orm";
import { cpdAttendees, cpdEvents } from "../../drizzle/schema";

/**
 * Several CPD sessions can run at the same time (e.g. a facility CNE and a
 * departmental CPD), but one person can only be in one of them. A session's
 * window is its date plus start/end time. Sessions without a date or times
 * cannot be compared and never block registration.
 */
export type SessionWindow = {
  eventDateAt: string | Date | null | undefined;
  scheduledStartTime: string | null | undefined;
  scheduledEndTime: string | null | undefined;
};

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

function dateKey(value: SessionWindow["eventDateAt"]): string | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(value));
  return match ? match[1] : null;
}

function minutes(value: string | null | undefined): number | null {
  const match = value ? TIME.exec(value.trim()) : null;
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** True when both sessions are on the same day and their time windows overlap (touching ends do not overlap). */
export function sessionsOverlap(a: SessionWindow, b: SessionWindow): boolean {
  const dayA = dateKey(a.eventDateAt);
  const dayB = dateKey(b.eventDateAt);
  if (!dayA || !dayB || dayA !== dayB) return false;
  const startA = minutes(a.scheduledStartTime);
  const endA = minutes(a.scheduledEndTime);
  const startB = minutes(b.scheduledStartTime);
  const endB = minutes(b.scheduledEndTime);
  if (startA == null || endA == null || startB == null || endB == null) return false;
  if (endA <= startA || endB <= startB) return false;
  return startA < endB && startB < endA;
}

/**
 * Find another live registration for the same person whose session overlaps this one.
 * Cancelled or excused registrations, and cancelled or voided sessions, do not count.
 */
export async function findOverlappingRegistration(
  db: any,
  input: { eventId: number; userId: number; email: string },
): Promise<{ eventId: number; name: string } | null> {
  const [target] = await db
    .select({
      eventDateAt: cpdEvents.eventDateAt,
      scheduledStartTime: cpdEvents.scheduledStartTime,
      scheduledEndTime: cpdEvents.scheduledEndTime,
    })
    .from(cpdEvents)
    .where(eq(cpdEvents.id, input.eventId))
    .limit(1);
  if (!target || !dateKey(target.eventDateAt) || minutes(target.scheduledStartTime) == null) return null;
  const email = input.email.trim().toLowerCase();
  const rows: Array<SessionWindow & { eventId: number; name: string }> = await db
    .select({
      eventId: cpdEvents.id,
      name: cpdEvents.name,
      eventDateAt: cpdEvents.eventDateAt,
      scheduledStartTime: cpdEvents.scheduledStartTime,
      scheduledEndTime: cpdEvents.scheduledEndTime,
    })
    .from(cpdAttendees)
    .innerJoin(cpdEvents, eq(cpdEvents.id, cpdAttendees.cpdEventId))
    .where(and(
      ne(cpdAttendees.cpdEventId, input.eventId),
      eq(cpdEvents.eventDateAt, target.eventDateAt),
      notInArray(cpdAttendees.attendanceStatus, ["cancelled", "excused"]),
      notInArray(cpdEvents.lifecycleStatus, ["cancelled", "voided"]),
      email
        ? or(eq(cpdAttendees.userId, input.userId), sql`LOWER(TRIM(${cpdAttendees.email})) = ${email}`)
        : eq(cpdAttendees.userId, input.userId),
    ));
  return rows.find(row => sessionsOverlap(target, row)) ?? null;
}

