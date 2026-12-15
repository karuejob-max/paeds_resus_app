import { and, eq, inArray } from "drizzle-orm";
import {
  facilityDepartments, inAppNotifications, institutionDepartmentHeads, institutionDepartmentResponseCoordinators,
  institutionProductRoles, institutionalProducts,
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
