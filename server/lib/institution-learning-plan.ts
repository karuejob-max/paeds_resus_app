import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import {
  cpdAttendees,
  cpdEventCoPresenters,
  cpdEvents,
  facilityDepartments,
} from "../../drizzle/schema";
import { parseLearningObjectives } from "../../shared/cpd-nck-form";
import { buildIndividualLearningGoal, type LearningActivitySnapshot } from "../../shared/institution-learning-goals";
import { buildInstitutionLearningActions } from "../../shared/institution-learning-actions";

export type LearningPlanPeriod = {
  periodType: "monthly" | "quarterly" | "annual";
  periodStart: string;
  periodEnd: string;
};

type Db = any;
type Access = { departmentIds: number[] | null };
export type LearningMemberDirectoryRow = {
  userId: number;
  staffName: string;
  staffEmail: string;
  department: string | null;
  facilityDepartmentId: number | null;
};

function asDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

function dateOnly(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function previousPeriod(period: LearningPlanPeriod): LearningPlanPeriod {
  const start = asDate(period.periodStart);
  const end = asDate(period.periodEnd);
  const duration = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1);
  const previousEnd = new Date(start.getTime() - 86_400_000);
  const previousStart = new Date(previousEnd.getTime() - (duration - 1) * 86_400_000);
  return {
    periodType: period.periodType,
    periodStart: previousStart.toISOString().slice(0, 10),
    periodEnd: previousEnd.toISOString().slice(0, 10),
  };
}

function normalized(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase();
}

function matchesPerson(member: LearningMemberDirectoryRow, userId: number | null, email: string | null | undefined) {
  return (userId != null && member.userId === userId) || (normalized(member.staffEmail) !== "" && normalized(member.staffEmail) === normalized(email));
}

export async function loadInstitutionLearningPlan(
  db: Db,
  institutionId: number,
  access: Access,
  period: LearningPlanPeriod,
  departmentId: number | null,
  members: LearningMemberDirectoryRow[],
) {
  const selectedDepartmentId = departmentId ?? (access.departmentIds?.length === 1 ? access.departmentIds[0] : null);
  const previous = previousPeriod(period);
  const scopedDepartmentIds = access.departmentIds && selectedDepartmentId == null ? access.departmentIds : null;
  const departmentRows = await db.select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName })
    .from(facilityDepartments)
    .where(and(eq(facilityDepartments.institutionId, institutionId), eq(facilityDepartments.isActive, true)));
  const visibleDepartments = departmentRows.filter((row: { id: number }) => !scopedDepartmentIds || scopedDepartmentIds.includes(row.id));
  const allowedDepartmentId = selectedDepartmentId ?? null;
  if (allowedDepartmentId != null && access.departmentIds && !access.departmentIds.includes(allowedDepartmentId)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Department is outside your learning responsibility." });
  }

  const loadWindow = async (window: LearningPlanPeriod) => {
    const dateFilter = or(
      and(gte(cpdEvents.eventDateAt, asDate(window.periodStart)), lte(cpdEvents.eventDateAt, asDate(window.periodEnd))),
      and(isNull(cpdEvents.eventDateAt), gte(cpdEvents.createdAt, asDate(window.periodStart)), lte(cpdEvents.createdAt, new Date(`${window.periodEnd}T23:59:59.999Z`))),
    );
    const departmentFilter = allowedDepartmentId != null
      ? eq(cpdEvents.facilityDepartmentId, allowedDepartmentId)
      : scopedDepartmentIds
        ? or(isNull(cpdEvents.facilityDepartmentId), inArray(cpdEvents.facilityDepartmentId, scopedDepartmentIds))
        : undefined;
    const events = await db.select().from(cpdEvents).where(and(eq(cpdEvents.institutionalAccountId, institutionId), dateFilter, departmentFilter));
    const eventIds = events.map((event: { id: number }) => event.id);
    if (!eventIds.length) return { events, attendees: [], coPresenters: [] };
    const [attendees, coPresenters] = await Promise.all([
      db.select().from(cpdAttendees).where(and(eq(cpdAttendees.institutionalAccountId, institutionId), inArray(cpdAttendees.cpdEventId, eventIds))),
      db.select().from(cpdEventCoPresenters).where(and(eq(cpdEventCoPresenters.institutionalAccountId, institutionId), inArray(cpdEventCoPresenters.cpdEventId, eventIds))),
    ]);
    return { events, attendees, coPresenters };
  };

  const [current, prior] = await Promise.all([
    loadWindow(period),
    loadWindow(previous),
  ]);

  const activityFor = (member: LearningMemberDirectoryRow, window: typeof current): LearningActivitySnapshot & { eligibleSessions: number } => {
    let attendedSessions = 0;
    let sessionsPresented = 0;
    let cpdPoints = 0;
    let eligibleSessions = 0;
    for (const event of window.events) {
      const relevant = event.facilityDepartmentId == null || member.facilityDepartmentId === event.facilityDepartmentId;
      if (relevant) eligibleSessions++;
      const attended = window.attendees.some((row: any) => row.cpdEventId === event.id && row.attendanceStatus === "attendance_verified" && matchesPerson(member, row.userId, row.email));
      const presented = event.presenterUserId === member.userId || normalized(event.presenterName) === normalized(member.staffName);
      const coPresented = window.coPresenters.some((row: any) => row.cpdEventId === event.id && matchesPerson(member, row.userId, row.email));
      if (attended) attendedSessions++;
      if (presented || coPresented) sessionsPresented++;
      // A session contributes its points once per person, even when they also present it.
      if (attended || presented || coPresented) cpdPoints += Number(event.cpdPoints ?? 0);
    }
    return { attendedSessions, sessionsPresented, cpdPoints: Number(cpdPoints.toFixed(1)), eligibleSessions };
  };

  const staff = members.map(member => {
    const currentActivity = activityFor(member, current);
    const previousActivity = activityFor(member, prior);
    return {
      userId: member.userId,
      name: member.staffName,
      department: member.department ?? "Unassigned",
      current: currentActivity,
      previous: previousActivity,
      goal: buildIndividualLearningGoal(currentActivity, previousActivity, period.periodType),
      supportNeeded: currentActivity.eligibleSessions > 0 && currentActivity.attendedSessions === 0,
      presentedThisPeriod: currentActivity.sessionsPresented > 0,
    };
  });

  const presenterIds = new Set<number>();
  const presenterEmails = new Set<string>();
  for (const event of current.events) {
    if (event.presenterUserId != null) presenterIds.add(event.presenterUserId);
    if (event.presenterName) presenterEmails.add(normalized(event.presenterName));
  }
  for (const row of current.coPresenters) {
    if (row.userId != null) presenterIds.add(row.userId);
    if (row.email) presenterEmails.add(normalized(row.email));
  }
  const presenterNames = new Set(
    staff.filter(row => presenterIds.has(row.userId) || presenterEmails.has(normalized(row.name))).map(row => row.name),
  );

  const sessions = current.events.map((event: any) => ({
    id: event.id,
    name: event.name,
    date: dateOnly(event.eventDateAt) ?? event.eventDate,
    eventType: event.eventType,
    cpdPoints: Number(event.cpdPoints ?? 0),
    taught: {
      outcome: event.mainOutcome ?? null,
      objectives: parseLearningObjectives(event.learningObjectives),
    },
    presenter: event.presenterName ?? "Not recorded",
    coPresenters: current.coPresenters.filter((row: any) => row.cpdEventId === event.id).map((row: any) => row.fullName),
    verifiedAttendance: current.attendees.filter((row: any) => row.cpdEventId === event.id && row.attendanceStatus === "attendance_verified").length,
  }));
  const recommendedActions = buildInstitutionLearningActions({
    sessions: sessions.length,
    missingTeachingDetails: sessions.filter((session: { taught: { outcome: string | null; objectives: string[] } }) => !session.taught.outcome || session.taught.objectives.length === 0).length,
    notYetPresented: staff.filter(row => !row.presentedThisPeriod).length,
    supportNeeded: staff.filter(row => row.supportNeeded).length,
  });

  return {
    period,
    previousPeriod: previous,
    departmentId: selectedDepartmentId,
    departmentName: selectedDepartmentId == null ? "All assigned departments" : visibleDepartments.find((row: { id: number }) => row.id === selectedDepartmentId)?.departmentName ?? "Selected department",
    departments: visibleDepartments,
    sessions,
    presenters: Array.from(presenterNames),
    notYetPresented: staff.filter(row => !row.presentedThisPeriod).map(row => ({ userId: row.userId, name: row.name, department: row.department })),
    supportNeeded: staff.filter(row => row.supportNeeded).map(row => ({ userId: row.userId, name: row.name, department: row.department, reason: "No verified attendance in the selected period despite eligible sessions." })),
    recommendedActions,
    staff,
    summary: {
      sessions: current.events.length,
      verifiedAttendance: current.attendees.filter((row: any) => row.attendanceStatus === "attendance_verified").length,
      presenters: presenterNames.size,
      staffCount: staff.length,
      supportCount: staff.filter(row => row.supportNeeded).length,
    },
  };
}

/**
 * Institution-wide comparison is intentionally aggregate-only. It supports
 * context for a departmental coordinator without exposing another team's
 * staff names, goals, or support signals.
 */
export async function loadInstitutionLearningComparison(
  db: Db,
  institutionId: number,
  period: LearningPlanPeriod,
) {
  const departmentRows = await db.select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName })
    .from(facilityDepartments)
    .where(and(eq(facilityDepartments.institutionId, institutionId), eq(facilityDepartments.isActive, true)));
  const previous = previousPeriod(period);
  const loadWindow = async (window: LearningPlanPeriod) => {
    const dateFilter = or(
      and(gte(cpdEvents.eventDateAt, asDate(window.periodStart)), lte(cpdEvents.eventDateAt, asDate(window.periodEnd))),
      and(isNull(cpdEvents.eventDateAt), gte(cpdEvents.createdAt, asDate(window.periodStart)), lte(cpdEvents.createdAt, new Date(`${window.periodEnd}T23:59:59.999Z`))),
    );
    const events = await db.select().from(cpdEvents).where(and(eq(cpdEvents.institutionalAccountId, institutionId), dateFilter));
    const ids = events.map((event: { id: number }) => event.id);
    if (!ids.length) return { events, attendees: [], coPresenters: [] };
    const [attendees, coPresenters] = await Promise.all([
      db.select().from(cpdAttendees).where(and(eq(cpdAttendees.institutionalAccountId, institutionId), inArray(cpdAttendees.cpdEventId, ids))),
      db.select().from(cpdEventCoPresenters).where(and(eq(cpdEventCoPresenters.institutionalAccountId, institutionId), inArray(cpdEventCoPresenters.cpdEventId, ids))),
    ]);
    return { events, attendees, coPresenters };
  };
  const [current, prior] = await Promise.all([loadWindow(period), loadWindow(previous)]);
  const aggregate = (window: typeof current) => {
    const rows = departmentRows.map((department: { id: number; departmentName: string }) => {
      const events = window.events.filter((event: any) => event.facilityDepartmentId === department.id);
      const ids = new Set(events.map((event: any) => event.id));
      const presenters = new Set<string>();
      events.forEach((event: any) => { if (event.presenterUserId != null) presenters.add(`user:${event.presenterUserId}`); else if (event.presenterName) presenters.add(`name:${normalized(event.presenterName)}`); });
      window.coPresenters.filter((row: any) => ids.has(row.cpdEventId)).forEach((row: any) => { if (row.userId != null) presenters.add(`user:${row.userId}`); else if (row.email) presenters.add(`email:${normalized(row.email)}`); });
      return { id: department.id, name: department.departmentName, sessions: events.length, verifiedAttendance: window.attendees.filter((row: any) => ids.has(row.cpdEventId) && row.attendanceStatus === "attendance_verified").length, presenters: presenters.size };
    });
    const unassigned = window.events.filter((event: any) => event.facilityDepartmentId == null);
    if (unassigned.length) {
      const unassignedIds = new Set(unassigned.map((event: any) => event.id));
      const presenters = new Set<string>();
      unassigned.forEach((event: any) => {
        if (event.presenterUserId != null) presenters.add(`user:${event.presenterUserId}`);
        else if (event.presenterName) presenters.add(`name:${normalized(event.presenterName)}`);
      });
      window.coPresenters.filter((row: any) => unassignedIds.has(row.cpdEventId)).forEach((row: any) => {
        if (row.userId != null) presenters.add(`user:${row.userId}`);
        else if (row.email) presenters.add(`email:${normalized(row.email)}`);
      });
      rows.push({
        id: null,
        name: "Facility-wide or unassigned",
        sessions: unassigned.length,
        verifiedAttendance: window.attendees.filter((row: any) => unassignedIds.has(row.cpdEventId) && row.attendanceStatus === "attendance_verified").length,
        presenters: presenters.size,
      });
    }
    return rows;
  };
  return { period, previousPeriod: previous, current: aggregate(current), previous: aggregate(prior) };
}
