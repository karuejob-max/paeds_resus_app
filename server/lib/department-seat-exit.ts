import { and, eq, gte, inArray, isNotNull, ne, or } from "drizzle-orm";
import type { getDb } from "../db";
import {
  ertlWeeklyRotations,
  institutionDepartmentHeadEvents,
  institutionDepartmentHeads,
  institutionDepartmentResponseCoordinators,
  institutionEducationCoordinators,
} from "../../drizzle/schema";
import { endDeputyWithHeadValues } from "./department-head-deputy";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
/** A database handle or an open transaction (same query surface). */
type Executor = Pick<Db, "select" | "insert" | "update">;

const LIVE = ["active", "pending_acceptance"] as const;

export type EndedSeats = {
  headSeats: number;
  deputyHeadSeats: number;
  cpdCoordinatorSeats: number;
  cpdDeputySeats: number;
  ercoDeputySeats: number;
  ertlRotations: number;
};

/**
 * Ends every department appointment a person holds, so nobody stays on a rota or keeps authority over a
 * department after they have left it. `departmentId` limits this to one department (a move); null ends
 * them everywhere (the person has left the institution).
 *
 * Covers the seats the older exit code missed: Departmental Head, Deputy Departmental Head, CPD
 * Coordinator and its deputy, the Deputy ERCo, and future ERTL weeks. The ERCo/backup, UTL and product
 * roles are ended by `endMembershipAccess` and the department move, which already do that.
 *
 * Runs inside the caller's transaction. Every ended Head seat leaves an `ended` event with the actor and reason.
 */
export async function endDepartmentSeatsForUser(
  tx: Executor,
  input: { institutionId: number; userId: number; departmentId: number | null; actorUserId: number; reason: string; now: Date },
): Promise<EndedSeats> {
  const { institutionId, userId, departmentId, actorUserId, reason, now } = input;
  const note = reason.trim().slice(0, 450);
  const result: EndedSeats = { headSeats: 0, deputyHeadSeats: 0, cpdCoordinatorSeats: 0, cpdDeputySeats: 0, ercoDeputySeats: 0, ertlRotations: 0 };

  // Departmental Head. A Deputy holds authority only under a live Head, so the deputy goes with them.
  const headRows = await tx
    .select({ id: institutionDepartmentHeads.id, departmentId: institutionDepartmentHeads.departmentId })
    .from(institutionDepartmentHeads)
    .where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      eq(institutionDepartmentHeads.userId, userId),
      inArray(institutionDepartmentHeads.assignmentStatus, [...LIVE]),
      ...(departmentId != null ? [eq(institutionDepartmentHeads.departmentId, departmentId)] : []),
    ));
  for (const row of headRows) {
    await tx.update(institutionDepartmentHeads)
      .set({ assignmentStatus: "ended", activeAssignmentKey: null, endedAt: now, updatedAt: now, ...endDeputyWithHeadValues() })
      .where(and(eq(institutionDepartmentHeads.id, row.id), eq(institutionDepartmentHeads.institutionalAccountId, institutionId), ne(institutionDepartmentHeads.assignmentStatus, "ended")));
    await tx.insert(institutionDepartmentHeadEvents).values({
      institutionalAccountId: institutionId, departmentId: row.departmentId, assignmentId: row.id, eventType: "ended",
      previousUserId: userId, currentUserId: null, actorUserId, note: `Head left the department: ${note}`.slice(0, 500),
    });
    result.headSeats += 1;
  }

  // Deputy Departmental Head (on someone else's row).
  const deputyHeadRows = await tx
    .select({ id: institutionDepartmentHeads.id, departmentId: institutionDepartmentHeads.departmentId })
    .from(institutionDepartmentHeads)
    .where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      eq(institutionDepartmentHeads.deputyUserId, userId),
      ne(institutionDepartmentHeads.deputyAssignmentStatus, "ended"),
      ...(departmentId != null ? [eq(institutionDepartmentHeads.departmentId, departmentId)] : []),
    ));
  for (const row of deputyHeadRows) {
    await tx.update(institutionDepartmentHeads)
      .set({ deputyAssignmentStatus: "ended", deputyUserId: null, deputyAcceptedAt: null, deputyDeclinedAt: null, deputyDeclineReason: null, updatedAt: now })
      .where(and(eq(institutionDepartmentHeads.id, row.id), eq(institutionDepartmentHeads.institutionalAccountId, institutionId)));
    await tx.insert(institutionDepartmentHeadEvents).values({
      institutionalAccountId: institutionId, departmentId: row.departmentId, assignmentId: row.id, eventType: "ended",
      previousUserId: userId, currentUserId: null, actorUserId, note: `Deputy left the department: ${note}`.slice(0, 500),
    });
    result.deputyHeadSeats += 1;
  }

  // Departmental CPD Coordinator and its deputy.
  const cpdScope = departmentId != null ? [eq(institutionEducationCoordinators.departmentId, departmentId)] : [];
  const cpdPrimary = await tx
    .select({ id: institutionEducationCoordinators.id })
    .from(institutionEducationCoordinators)
    .where(and(eq(institutionEducationCoordinators.institutionalAccountId, institutionId), eq(institutionEducationCoordinators.userId, userId), inArray(institutionEducationCoordinators.assignmentStatus, [...LIVE]), ...cpdScope));
  for (const row of cpdPrimary) {
    await tx.update(institutionEducationCoordinators).set({ assignmentStatus: "ended", endedAt: now, updatedAt: now }).where(eq(institutionEducationCoordinators.id, row.id));
    result.cpdCoordinatorSeats += 1;
  }
  const cpdDeputy = await tx
    .select({ id: institutionEducationCoordinators.id })
    .from(institutionEducationCoordinators)
    .where(and(eq(institutionEducationCoordinators.institutionalAccountId, institutionId), eq(institutionEducationCoordinators.deputyUserId, userId), ne(institutionEducationCoordinators.deputyAssignmentStatus, "ended"), ...cpdScope));
  for (const row of cpdDeputy) {
    await tx.update(institutionEducationCoordinators)
      .set({ deputyAssignmentStatus: "ended", deputyUserId: null, deputyAcceptedAt: null, deputyDeclinedAt: null, deputyDeclineReason: null, updatedAt: now })
      .where(eq(institutionEducationCoordinators.id, row.id));
    result.cpdDeputySeats += 1;
  }

  // Deputy ERCo. (The ERCo and backup seats are ended by the callers; the deputy slot was not.)
  const ercoDeputy = await tx
    .select({ id: institutionDepartmentResponseCoordinators.id })
    .from(institutionDepartmentResponseCoordinators)
    .where(and(
      eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
      eq(institutionDepartmentResponseCoordinators.deputyUserId, userId),
      ne(institutionDepartmentResponseCoordinators.deputyAssignmentStatus, "ended"),
      ...(departmentId != null ? [eq(institutionDepartmentResponseCoordinators.departmentId, departmentId)] : []),
    ));
  for (const row of ercoDeputy) {
    await tx.update(institutionDepartmentResponseCoordinators)
      .set({ deputyAssignmentStatus: "ended", deputyUserId: null, deputyAcceptedAt: null, deputyDeclinedAt: null, deputyDeclineReason: null, updatedAt: now })
      .where(eq(institutionDepartmentResponseCoordinators.id, row.id));
    result.ercoDeputySeats += 1;
  }

  // Future ERTL weeks. Past weeks are history and stay as they were.
  const ertl = await tx
    .select({ id: ertlWeeklyRotations.id })
    .from(ertlWeeklyRotations)
    .where(and(
      eq(ertlWeeklyRotations.institutionId, institutionId),
      eq(ertlWeeklyRotations.ertlUserId, userId),
      isNotNull(ertlWeeklyRotations.ertlUserId),
      gte(ertlWeeklyRotations.endDate, now),
      or(eq(ertlWeeklyRotations.assignmentStatus, "unassigned"), eq(ertlWeeklyRotations.assignmentStatus, "pending_acceptance"), eq(ertlWeeklyRotations.assignmentStatus, "active")),
      ...(departmentId != null ? [eq(ertlWeeklyRotations.departmentId, departmentId)] : []),
    ));
  for (const row of ertl) {
    await tx.update(ertlWeeklyRotations).set({ assignmentStatus: "ended" }).where(eq(ertlWeeklyRotations.id, row.id));
    result.ertlRotations += 1;
  }

  return result;
}

export function describeEndedSeats(seats: EndedSeats): string[] {
  const lines: string[] = [];
  if (seats.headSeats) lines.push(`Departmental Head appointment (${seats.headSeats})`);
  if (seats.deputyHeadSeats) lines.push(`Deputy Departmental Head appointment (${seats.deputyHeadSeats})`);
  if (seats.cpdCoordinatorSeats) lines.push(`CPD Coordinator appointment (${seats.cpdCoordinatorSeats})`);
  if (seats.cpdDeputySeats) lines.push(`Deputy CPD Coordinator appointment (${seats.cpdDeputySeats})`);
  if (seats.ercoDeputySeats) lines.push(`Deputy ERCo appointment (${seats.ercoDeputySeats})`);
  if (seats.ertlRotations) lines.push(`future ERTL weeks (${seats.ertlRotations})`);
  return lines;
}
