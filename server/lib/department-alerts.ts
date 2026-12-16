import { and, eq, gte, inArray, lte } from "drizzle-orm";
import {
  facilityDepartments, inAppNotifications, institutionDepartmentHeads, institutionDepartmentResponseCoordinators,
  institutionProductRoles, institutionalProducts, shiftUtlRosters,
} from "../../drizzle/schema";
import type { DbClient } from "../db";
import { isMissingTableError } from "./is-missing-db-table";

type Reader = Pick<DbClient, "select">;
type Writer = Pick<DbClient, "select" | "insert">;

const LIVE_HEAD = new Set(["active", "pending_acceptance"]);

/**
 * Who leads a department from the appointment record: the accepted Departmental Head, and the accepted Deputy while
 * the Head's appointment is still live. Pure so the rule can be tested without a database.
 */
export function leadersFromHeadRows(rows: Array<{ userId: number; status: string | null; deputyUserId: number | null; deputyStatus: string | null }>): number[] {
  const ids = new Set<number>();
  for (const row of rows) {
    if (row.status === "active") ids.add(row.userId);
    if (row.deputyUserId != null && row.deputyStatus === "active" && row.status != null && LIVE_HEAD.has(row.status)) ids.add(row.deputyUserId);
  }
  return [...ids];
}

/** The Departmental Head and Deputy who should hear about problems in their own department. */
export async function departmentLeaderUserIds(db: Reader, institutionId: number, departmentId: number): Promise<number[]> {
  try {
    const rows = await db
      .select({ userId: institutionDepartmentHeads.userId, status: institutionDepartmentHeads.assignmentStatus, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyStatus: institutionDepartmentHeads.deputyAssignmentStatus })
      .from(institutionDepartmentHeads)
      .where(and(eq(institutionDepartmentHeads.institutionalAccountId, institutionId), eq(institutionDepartmentHeads.departmentId, departmentId)));
    return leadersFromHeadRows(rows);
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

/** Institution-level ERCo, Chair and governance roles for IERS. */
export async function institutionErcoUserIds(db: Reader, institutionId: number): Promise<number[]> {
  try {
    const rows = await db
      .select({ userId: institutionProductRoles.userId })
      .from(institutionProductRoles)
      .innerJoin(institutionalProducts, eq(institutionalProducts.id, institutionProductRoles.productId))
      .where(and(
        eq(institutionProductRoles.institutionalAccountId, institutionId),
        eq(institutionalProducts.productKey, "iers"),
        eq(institutionProductRoles.roleStatus, "active"),
        inArray(institutionProductRoles.roleKey, ["iers_coordinator", "iers_chair", "iers_governance"]),
      ));
    return rows.map(r => r.userId).filter((id): id is number => id !== null);
  } catch (error) {
    if (isMissingTableError(error)) return [];
    throw error;
  }
}

/** The department's ERCo, Assistant and Deputy ERCo, if the department has an accepted ERCo. */
export async function departmentErcoUserIds(db: Reader, institutionId: number, departmentId: number): Promise<number[]> {
  const [coordinator] = await db
    .select({ coordinatorUserId: institutionDepartmentResponseCoordinators.coordinatorUserId, backupUserId: institutionDepartmentResponseCoordinators.backupUserId, deputyUserId: institutionDepartmentResponseCoordinators.deputyUserId, deputyStatus: institutionDepartmentResponseCoordinators.deputyAssignmentStatus })
    .from(institutionDepartmentResponseCoordinators)
    .where(and(
      eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
      eq(institutionDepartmentResponseCoordinators.departmentId, departmentId),
      eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"),
    ))
    .limit(1);
  if (!coordinator) return [];
  return [coordinator.coordinatorUserId, coordinator.backupUserId, coordinator.deputyStatus === "ended" ? null : coordinator.deputyUserId]
    .filter((id): id is number => id != null);
}

/** Where a department lead opens their alerts: Home in their Departmental Head workspace at that hospital, which lists them. */
export function departmentAlertsPath(institutionId: number): string {
  return `/institution?${new URLSearchParams({ institutionId: String(institutionId), workspace: "head" }).toString()}`;
}

function shiftDay(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" }).format(date);
}

export function utlDeclineAlertText(input: { departmentName: string; shiftType: string; shiftDate: Date; reason?: string | null; hasDepartmentErco: boolean }): { title: string; body: string } {
  const reason = input.reason?.trim() ? ` Reason given: ${input.reason.trim()}` : "";
  const owner = input.hasDepartmentErco
    ? " The department ERCo arranges the replacement; you are told so you know."
    : " The department has no ERCo, so the replacement is for the Departmental Head or Deputy to arrange.";
  return {
    title: "UTL duty declined — replacement required",
    body: `${input.departmentName}: the UTL declined the ${input.shiftType} duty on ${shiftDay(input.shiftDate)}. Confirm a replacement before the shift.${owner}${reason}`.slice(0, 1000),
  };
}

/**
 * A declined UTL duty reaches everyone who can fix it: the department ERCo team, the institution ERCo, and always the
 * Departmental Head and Deputy, so a department without an ERCo is never left with nobody told.
 */
export async function notifyUtlDecline(db: Writer, input: { institutionId: number; departmentId: number; relatedId: number; shiftDate: Date; shiftType: string; reason?: string | null }): Promise<number> {
  const [departmentErco, institutionErco, leaders, [department]] = await Promise.all([
    departmentErcoUserIds(db, input.institutionId, input.departmentId),
    institutionErcoUserIds(db, input.institutionId),
    departmentLeaderUserIds(db, input.institutionId, input.departmentId),
    db.select({ name: facilityDepartments.departmentName }).from(facilityDepartments).where(eq(facilityDepartments.id, input.departmentId)).limit(1),
  ]);
  const { title, body } = utlDeclineAlertText({ departmentName: department?.name?.trim() || "Your department", shiftType: input.shiftType, shiftDate: input.shiftDate, reason: input.reason, hasDepartmentErco: departmentErco.length > 0 });
  const leaderSet = new Set(leaders);
  const recipients = [...new Set([...departmentErco, ...institutionErco, ...leaders])];
  for (const userId of recipients) {
    await db.insert(inAppNotifications).values({
      userId,
      type: "iers_shift_team",
      domain: "clinical",
      severity: "action_required",
      requiresAction: true,
      institutionId: input.institutionId,
      departmentId: input.departmentId,
      title,
      body,
      actionUrl: leaderSet.has(userId) && !departmentErco.includes(userId) && !institutionErco.includes(userId)
        ? departmentAlertsPath(input.institutionId)
        : `/institution?institutionId=${input.institutionId}&section=iers&iersTab=workforce&workforceTab=roster`,
      relatedId: input.relatedId,
      read: false,
    });
  }
  return recipients.length;
}

export function unansweredUtlAlertText(input: { departmentName: string; shiftType: string; shiftDate: Date; hasDepartmentErco: boolean }): { title: string; body: string } {
  const owner = input.hasDepartmentErco
    ? " The department ERCo follows this up; you are told so you know."
    : " The department has no ERCo, so following this up is for the Departmental Head or Deputy.";
  return {
    title: "UTL has not answered for tomorrow",
    body: `${input.departmentName}: the UTL for the ${input.shiftType} duty on ${shiftDay(input.shiftDate)} has not accepted or declined. Ask them to answer today, or arrange another UTL, before the shift.${owner}`.slice(0, 1000),
  };
}

/**
 * Evening before a shift: tell the people who can fix it about every UTL duty tomorrow that is still unanswered, so
 * nobody finds out when the shift starts. Each person is told once per duty. Recipients match a UTL decline.
 */
export async function runUnansweredUtlSweep(db: Writer, now = new Date()): Promise<{ alerts: number }> {
  const nairobiToday = new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(`${nairobiToday}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const rosters = await db
    .select({ id: shiftUtlRosters.id, institutionId: shiftUtlRosters.institutionId, departmentId: shiftUtlRosters.departmentId, shiftDate: shiftUtlRosters.shiftDate, shiftType: shiftUtlRosters.shiftType, departmentName: facilityDepartments.departmentName })
    .from(shiftUtlRosters)
    .leftJoin(facilityDepartments, eq(facilityDepartments.id, shiftUtlRosters.departmentId))
    .where(and(
      gte(shiftUtlRosters.shiftDate, tomorrow),
      lte(shiftUtlRosters.shiftDate, tomorrow),
      eq(shiftUtlRosters.status, "active"),
      eq(shiftUtlRosters.assignmentStatus, "pending_acceptance"),
    ))
    .limit(2000);
  let alerts = 0;
  for (const roster of rosters) {
    const [departmentErco, institutionErco, leaders] = await Promise.all([
      departmentErcoUserIds(db, roster.institutionId, roster.departmentId),
      institutionErcoUserIds(db, roster.institutionId),
      departmentLeaderUserIds(db, roster.institutionId, roster.departmentId),
    ]);
    const { title, body } = unansweredUtlAlertText({ departmentName: roster.departmentName?.trim() || "Your department", shiftType: roster.shiftType, shiftDate: new Date(roster.shiftDate), hasDepartmentErco: departmentErco.length > 0 });
    const leaderSet = new Set(leaders);
    for (const userId of new Set([...departmentErco, ...institutionErco, ...leaders])) {
      const [already] = await db.select({ id: inAppNotifications.id }).from(inAppNotifications)
        .where(and(eq(inAppNotifications.userId, userId), eq(inAppNotifications.type, "iers_shift_team"), eq(inAppNotifications.relatedId, roster.id), eq(inAppNotifications.title, title))).limit(1);
      if (already) continue;
      await db.insert(inAppNotifications).values({
        userId,
        type: "iers_shift_team",
        domain: "clinical",
        severity: "action_required",
        requiresAction: true,
        institutionId: roster.institutionId,
        departmentId: roster.departmentId,
        title,
        body,
        actionUrl: leaderSet.has(userId) && !departmentErco.includes(userId) && !institutionErco.includes(userId)
          ? departmentAlertsPath(roster.institutionId)
          : `/institution?institutionId=${roster.institutionId}&section=iers&iersTab=workforce&workforceTab=roster`,
        relatedId: roster.id,
        read: false,
      });
      alerts += 1;
    }
  }
  return { alerts };
}
