import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { cpdAttendees, cpdEvents, facilityDepartments, institutionalAccounts, institutionalStaffMembers, institutionMemberships } from "../../drizzle/schema";
import { todayEat } from "./cpd-nck-notify";

/**
 * Staff-facing list of their hospital's upcoming CPD sessions (owner audit 2026-12-11).
 * Until now a nurse could only find a session through a shared link or the QR on the day;
 * nothing in their own Learn page said what was coming. Institutions = active staff
 * roster or membership rows, plus any hospital where they have attended before.
 */
export const UPCOMING_WINDOW_DAYS = 14;

export function addDaysIso(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function listMyUpcomingCpdSessions(db: any, user: { id: number; email?: string | null }, now: Date = new Date(), institutionId?: number) {
  const email = (user.email ?? "").trim().toLowerCase();
  const ids = new Set<number>();
  const staff: Array<{ id: number | null }> = await db
    .select({ id: institutionalStaffMembers.institutionalAccountId })
    .from(institutionalStaffMembers)
    .where(and(isNull(institutionalStaffMembers.removedAt), or(eq(institutionalStaffMembers.userId, user.id), email ? sql`LOWER(TRIM(${institutionalStaffMembers.staffEmail})) = ${email}` : sql`false`)));
  staff.forEach(row => row.id != null && (institutionId == null || row.id === institutionId) && ids.add(row.id));
  const members: Array<{ id: number }> = await db
    .select({ id: institutionMemberships.institutionalAccountId })
    .from(institutionMemberships)
    .where(and(eq(institutionMemberships.userId, user.id), eq(institutionMemberships.membershipStatus, "active")));
  members.forEach(row => (institutionId == null || row.id === institutionId) && ids.add(row.id));
  const attended: Array<{ id: number }> = await db
    .select({ id: cpdAttendees.institutionalAccountId })
    .from(cpdAttendees)
    .where(eq(cpdAttendees.userId, user.id));
  attended.forEach(row => (institutionId == null || row.id === institutionId) && ids.add(row.id));
  if (ids.size === 0) return { today: todayEat(now), sessions: [] as any[] };

  const today = todayEat(now);
  const until = addDaysIso(today, UPCOMING_WINDOW_DAYS);
  const rows: any[] = await db
    .select({
      id: cpdEvents.id,
      name: cpdEvents.name,
      eventType: cpdEvents.eventType,
      eventDateAt: cpdEvents.eventDateAt,
      scheduledStartTime: cpdEvents.scheduledStartTime,
      scheduledEndTime: cpdEvents.scheduledEndTime,
      venue: cpdEvents.venue,
      presenterName: cpdEvents.presenterName,
      cpdPoints: cpdEvents.cpdPoints,
      isOpen: cpdEvents.isOpen,
      lifecycleStatus: cpdEvents.lifecycleStatus,
      institutionId: cpdEvents.institutionalAccountId,
      institutionName: institutionalAccounts.companyName,
      departmentName: facilityDepartments.departmentName,
    })
    .from(cpdEvents)
    .innerJoin(institutionalAccounts, eq(institutionalAccounts.id, cpdEvents.institutionalAccountId))
    .leftJoin(facilityDepartments, eq(facilityDepartments.id, cpdEvents.facilityDepartmentId))
    .where(and(
      inArray(cpdEvents.institutionalAccountId, [...ids]),
      gte(cpdEvents.eventDateAt, new Date(`${today}T00:00:00.000Z`)),
      lte(cpdEvents.eventDateAt, new Date(`${until}T00:00:00.000Z`)),
      inArray(cpdEvents.lifecycleStatus, ["scheduled", "open", "attendance_review"]),
    ))
    .orderBy(asc(cpdEvents.eventDateAt), asc(cpdEvents.scheduledStartTime))
    .limit(20);
  const live = rows.filter(row => !/\btest\b/i.test(row.name ?? ""));
  const mine: Array<{ cpdEventId: number }> = live.length
    ? await db.select({ cpdEventId: cpdAttendees.cpdEventId }).from(cpdAttendees).where(and(eq(cpdAttendees.userId, user.id), inArray(cpdAttendees.cpdEventId, live.map(row => row.id))))
    : [];
  const registered = new Set(mine.map(row => row.cpdEventId));
  return {
    today,
    sessions: live.map(row => {
      const eventDate = row.eventDateAt instanceof Date ? row.eventDateAt.toISOString().slice(0, 10) : String(row.eventDateAt ?? "").slice(0, 10);
      return {
        id: row.id,
        name: row.name,
        eventType: row.eventType,
        eventDate,
        startTime: row.scheduledStartTime ?? null,
        endTime: row.scheduledEndTime ?? null,
        venue: row.venue ?? null,
        presenterName: row.presenterName ?? null,
        cpdPoints: row.cpdPoints ?? null,
        institutionId: row.institutionId,
        institutionName: row.institutionName,
        departmentName: row.departmentName ?? null,
        isToday: eventDate === today,
        canRegisterNow: eventDate === today && Boolean(row.isOpen),
        registered: registered.has(row.id),
      };
    }),
  };
}
