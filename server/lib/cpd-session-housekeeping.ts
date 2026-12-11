import { and, eq, inArray, lt } from "drizzle-orm";
import { cpdAttendees, cpdEventAuditEvents, cpdEvents } from "../../drizzle/schema";
import { todayEat } from "./cpd-nck-notify";

/**
 * Daily CPD session housekeeping (owner audit 2026-12-11).
 *
 * Sessions were left open for weeks and sat in "attendance review" forever even when every
 * attendee was verified, so the session list showed September sessions as "open" and the
 * registration QR pointed at old sessions. Each morning:
 *  - a session still open REGISTRATION_GRACE_DAYS after its date stops taking registrations
 *    (attendance_review if anyone is unverified, otherwise closed); a coordinator can reopen it;
 *  - a session in attendance review with nobody left to verify becomes closed.
 * Audit rows use actorUserId 0 (system) and say so in the reason.
 */
export const REGISTRATION_GRACE_DAYS = 2;
export const SYSTEM_ACTOR_USER_ID = 0;

const RESOLVED = ["attendance_verified", "excused", "cancelled"];

export function closeCutoffDate(today: string, graceDays = REGISTRATION_GRACE_DAYS): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - graceDays);
  return d.toISOString().slice(0, 10);
}

/** Pure decision for one session. Null = leave it alone. */
export function housekeepingAction(input: {
  eventDate: string | null;
  lifecycleStatus: string | null;
  isOpen: boolean | null;
  unresolvedAttendees: number;
  today: string;
}): { nextStatus: "attendance_review" | "closed"; reason: string } | null {
  if (!input.eventDate) return null;
  const status = input.lifecycleStatus ?? (input.isOpen ? "open" : "closed");
  if (["closed", "certificates_issued", "archived", "cancelled", "voided", "draft"].includes(status)) return null;
  const cutoff = closeCutoffDate(input.today);
  if (input.isOpen || status === "open" || status === "scheduled") {
    if (input.eventDate >= cutoff) return null;
    return input.unresolvedAttendees > 0
      ? { nextStatus: "attendance_review", reason: `[System] Registration closed ${REGISTRATION_GRACE_DAYS} days after the session; attendance still to verify` }
      : { nextStatus: "closed", reason: `[System] Registration closed ${REGISTRATION_GRACE_DAYS} days after the session; all attendance resolved` };
  }
  if (status === "attendance_review" && input.unresolvedAttendees === 0 && input.eventDate < input.today) {
    return { nextStatus: "closed", reason: "[System] Closed: every attendee's attendance is resolved" };
  }
  return null;
}

export async function runCpdSessionHousekeeping(db: any, now: Date = new Date()): Promise<{ checked: number; changed: number }> {
  const today = todayEat(now);
  const events: Array<{ id: number; institutionalAccountId: number; eventDateAt: Date | string | null; lifecycleStatus: string | null; isOpen: boolean | null }> = await db
    .select({
      id: cpdEvents.id,
      institutionalAccountId: cpdEvents.institutionalAccountId,
      eventDateAt: cpdEvents.eventDateAt,
      lifecycleStatus: cpdEvents.lifecycleStatus,
      isOpen: cpdEvents.isOpen,
    })
    .from(cpdEvents)
    .where(and(lt(cpdEvents.eventDateAt, new Date(`${today}T00:00:00.000Z`)), inArray(cpdEvents.lifecycleStatus, ["open", "scheduled", "attendance_review"])));
  let changed = 0;
  for (const event of events) {
    const eventDate = event.eventDateAt instanceof Date ? event.eventDateAt.toISOString().slice(0, 10) : event.eventDateAt ? String(event.eventDateAt).slice(0, 10) : null;
    const attendees: Array<{ attendanceStatus: string }> = await db
      .select({ attendanceStatus: cpdAttendees.attendanceStatus })
      .from(cpdAttendees)
      .where(eq(cpdAttendees.cpdEventId, event.id));
    const unresolved = attendees.filter(row => !RESOLVED.includes(row.attendanceStatus)).length;
    const action = housekeepingAction({ eventDate, lifecycleStatus: event.lifecycleStatus, isOpen: event.isOpen, unresolvedAttendees: unresolved, today });
    if (!action) continue;
    await db.update(cpdEvents).set({ isOpen: false, lifecycleStatus: action.nextStatus, closedAt: new Date() }).where(eq(cpdEvents.id, event.id));
    await db.insert(cpdEventAuditEvents).values({
      institutionalAccountId: event.institutionalAccountId,
      cpdEventId: event.id,
      action: action.nextStatus,
      previousStatus: event.lifecycleStatus,
      nextStatus: action.nextStatus,
      reason: action.reason,
      actorUserId: SYSTEM_ACTOR_USER_ID,
    });
    changed++;
  }
  return { checked: events.length, changed };
}
