import { and, eq, gte, inArray, or } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { getDb } from "../db";
import {
  inAppNotifications,
  institutionDepartmentHeads,
  institutionMembershipEvents,
  institutionMemberships,
  institutionalAccountAdmins,
  institutionalAccounts,
  institutionalActionLogs,
  institutionalStaffMembers,
} from "../../drizzle/schema";
import type { InstitutionScope } from "./institution-scope";
import { endMembershipAccess } from "./institution-membership-exit";
import { endDepartmentSeatsForUser, describeEndedSeats } from "./department-seat-exit";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export type DepartureTarget = {
  staffMemberId: number;
  userId: number | null;
  facilityDepartmentId: number | null;
  isInstitutionAdmin: boolean;
  /** The person is the accepted (or pending) Departmental Head of some department. */
  holdsHeadSeat: boolean;
};

/**
 * Who may record that someone has left. Pure, so the rules are testable without a database.
 *  - Administrators and Chairs: anyone (never themselves).
 *  - A Departmental Head or Deputy Head: people registered in a department they lead. Not an institution
 *    administrator, and not the Head themselves when the caller is only a Deputy.
 *  - Anyone else (ERCo, CPD Coordinator, member): nobody.
 */
export function assertMayRecordDeparture(scope: Pick<InstitutionScope, "kind" | "head" | "departmentIds">, caller: { id: number }, target: DepartureTarget): void {
  if (target.userId != null && target.userId === caller.id) {
    throw new TRPCError({ code: "FORBIDDEN", message: "You cannot record your own departure. Ask your administrator." });
  }
  if (scope.kind === "admin" || scope.kind === "chair") return;
  const leadsTheirDepartment = scope.head && target.facilityDepartmentId != null && (scope.departmentIds ?? []).includes(target.facilityDepartmentId);
  if (!leadsTheirDepartment) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the Head or Deputy of this person's department can record that they have left. For anyone else, ask an administrator." });
  }
  if (target.isInstitutionAdmin) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This person administers the institution. Ask another administrator to change that first." });
  }
  if (target.holdsHeadSeat) {
    throw new TRPCError({ code: "FORBIDDEN", message: "This person is a Departmental Head. Only an administrator can record that a Head has left." });
  }
}

/**
 * Input for recording that someone has left. The leader must explicitly confirm the person has resigned or left the
 * hospital (a person who has only changed department is a "move", not this); the server refuses anything else.
 */
export const recordDepartureInput = z.object({
  institutionId: z.number().int().positive(),
  staffMemberId: z.number().int().positive(),
  reason: z.string().trim().min(10, "Say why, in at least 10 characters. For example: resigned, last day 30 November.").max(1000),
  confirmedLeftHospital: z.literal(true, { error: "Confirm that this person has resigned or left the hospital. If they only changed department, use Moved instead." }),
});
export type RecordDepartureInput = z.infer<typeof recordDepartureInput>;

/** A Head or Deputy cannot mark someone Left for this long after a department leader moved them into the ward. */
export const RECENT_MOVE_IN_DAYS = 30;

type MoveLog = { gapIdentified: string | null; notes: string | null; createdAt: Date | string };

/**
 * True when a department leader (not an administrator) moved this person into this department within the window.
 * Stops the two-step "move them into my ward, then mark them Left" route to ending someone else's access.
 * Reads the DEPARTMENT_REALLOCATION history the move action already writes.
 */
export function wasRecentlyMovedInByLeader(logs: MoveLog[], staffMemberId: number, departmentId: number, now: Date): boolean {
  const since = now.getTime() - RECENT_MOVE_IN_DAYS * 24 * 60 * 60 * 1000;
  return logs.some((log) => {
    if (new Date(log.createdAt).getTime() < since) return false;
    if (!(log.gapIdentified ?? "").includes("by a department leader")) return false;
    try {
      const notes = JSON.parse(log.notes ?? "{}") as { staffMemberId?: number; toFacilityDepartmentId?: number };
      return notes.staffMemberId === staffMemberId && notes.toFacilityDepartmentId === departmentId;
    } catch {
      return false;
    }
  });
}

/**
 * A Head or Deputy Head records that someone has resigned or left the hospital. Ends the person's institution
 * access and every appointment and future duty they held, keeps all history, and tells the institution's
 * administrators so they can see it and re-invite the person if it was a mistake.
 */
export async function recordStaffDeparture(
  db: Db,
  scope: InstitutionScope,
  user: { id: number; name?: string | null },
  input: RecordDepartureInput,
) {
  const [staff] = await db
    .select({
      id: institutionalStaffMembers.id,
      userId: institutionalStaffMembers.userId,
      staffName: institutionalStaffMembers.staffName,
      staffEmail: institutionalStaffMembers.staffEmail,
      department: institutionalStaffMembers.department,
      facilityDepartmentId: institutionalStaffMembers.facilityDepartmentId,
      removedAt: institutionalStaffMembers.removedAt,
    })
    .from(institutionalStaffMembers)
    .where(and(eq(institutionalStaffMembers.id, input.staffMemberId), eq(institutionalStaffMembers.institutionalAccountId, input.institutionId)))
    .limit(1);
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "That person was not found in this institution." });

  const [account] = await db
    .select({ ownerUserId: institutionalAccounts.userId, companyName: institutionalAccounts.companyName })
    .from(institutionalAccounts)
    .where(eq(institutionalAccounts.id, input.institutionId))
    .limit(1);
  const adminRows = await db
    .select({ userId: institutionalAccountAdmins.userId })
    .from(institutionalAccountAdmins)
    .where(eq(institutionalAccountAdmins.institutionalAccountId, input.institutionId));
  const adminIds = Array.from(new Set([account?.ownerUserId, ...adminRows.map((row) => row.userId)].filter((id): id is number => id != null && id > 0)));
  const headSeat = staff.userId != null
    ? await db
        .select({ id: institutionDepartmentHeads.id })
        .from(institutionDepartmentHeads)
        .where(and(
          eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
          eq(institutionDepartmentHeads.userId, staff.userId),
          inArray(institutionDepartmentHeads.assignmentStatus, ["active", "pending_acceptance"]),
        ))
        .limit(1)
    : [];

  assertMayRecordDeparture(scope, user, {
    staffMemberId: staff.id,
    userId: staff.userId,
    facilityDepartmentId: staff.facilityDepartmentId,
    isInstitutionAdmin: staff.userId != null && adminIds.includes(staff.userId),
    holdsHeadSeat: headSeat.length > 0,
  });
  if (staff.removedAt) return { success: true as const, alreadyRemoved: true as const, endedAppointments: [] as string[] };

  if (scope.kind !== "admin" && scope.kind !== "chair" && staff.facilityDepartmentId != null) {
    const moves = await db
      .select({ gapIdentified: institutionalActionLogs.gapIdentified, notes: institutionalActionLogs.notes, createdAt: institutionalActionLogs.createdAt })
      .from(institutionalActionLogs)
      .where(and(
        eq(institutionalActionLogs.institutionalAccountId, input.institutionId),
        eq(institutionalActionLogs.systemChange, "DEPARTMENT_REALLOCATION"),
        gte(institutionalActionLogs.createdAt, new Date(Date.now() - RECENT_MOVE_IN_DAYS * 24 * 60 * 60 * 1000)),
      ));
    if (wasRecentlyMovedInByLeader(moves, staff.id, staff.facilityDepartmentId, new Date())) {
      throw new TRPCError({ code: "FORBIDDEN", message: `${staff.staffName} was moved into this department in the last ${RECENT_MOVE_IN_DAYS} days. To record that they have left, ask an institution administrator.` });
    }
  }

  const reason = input.reason.trim();
  const membershipTarget = staff.userId != null
    ? or(eq(institutionMemberships.staffMemberId, staff.id), eq(institutionMemberships.userId, staff.userId))
    : eq(institutionMemberships.staffMemberId, staff.id);
  const memberships = await db
    .select({ id: institutionMemberships.id, userId: institutionMemberships.userId, staffMemberId: institutionMemberships.staffMemberId, membershipStatus: institutionMemberships.membershipStatus })
    .from(institutionMemberships)
    .where(and(
      eq(institutionMemberships.institutionalAccountId, input.institutionId),
      membershipTarget,
      or(eq(institutionMemberships.membershipStatus, "invited"), eq(institutionMemberships.membershipStatus, "active"), eq(institutionMemberships.membershipStatus, "suspended")),
    ));

  const now = new Date();
  let endedAppointments: string[] = [];
  await db.transaction(async (tx) => {
    // The roster row leaves every department list. History (CPD, attendance, past duties) is untouched.
    await tx
      .update(institutionalStaffMembers)
      .set({ removedAt: now, removedByUserId: user.id, removalReason: reason, facilityLinkStatus: "rejected", updatedAt: now })
      .where(and(eq(institutionalStaffMembers.id, staff.id), eq(institutionalStaffMembers.institutionalAccountId, input.institutionId)));

    // End the appointments first so the record can say exactly what ended. endMembershipAccess then finds none left.
    if (staff.userId != null) {
      const ended = await endDepartmentSeatsForUser(tx, { institutionId: input.institutionId, userId: staff.userId, departmentId: null, actorUserId: user.id, reason, now });
      endedAppointments = describeEndedSeats(ended);
    }
    // Ends product roles, scopes, ERCo/backup and UTL duties. With no membership row it still clears the person's duties; id 0 matches no membership.
    const targets = memberships.length ? memberships : [{ id: 0, userId: staff.userId, staffMemberId: staff.id, membershipStatus: "active" as const }];
    for (const membership of targets) {
      await endMembershipAccess(tx, { institutionId: input.institutionId, membership, now, actorUserId: user.id, reason });
    }
    for (const membership of memberships) {
      await tx.insert(institutionMembershipEvents).values({
        institutionalAccountId: input.institutionId,
        membershipId: membership.id,
        staffMemberId: staff.id,
        userId: membership.userId,
        eventType: "removed",
        previousMembershipStatus: membership.membershipStatus,
        currentMembershipStatus: "ended",
        actorUserId: user.id,
        reason: `Left the hospital, recorded by the department leader: ${reason}`.slice(0, 1000),
        occurredAt: now,
      });
    }
    await tx.insert(institutionalActionLogs).values({
      institutionalAccountId: input.institutionId,
      createdByUserId: user.id,
      gapIdentified: `${staff.staffName} was recorded as having left${staff.department ? ` ${staff.department}` : ""} by a department leader.`,
      systemChange: "STAFF_DEPARTURE_RECORDED",
      status: "completed",
      notes: JSON.stringify({ staffMemberId: staff.id, userId: staff.userId, facilityDepartmentId: staff.facilityDepartmentId, reason, recordedByUserId: user.id, hadMembership: memberships.length > 0, confirmedLeftHospital: true }),
    });
  });

  // Notifications are best-effort: the departure is recorded even if one fails.
  try {
    const recipients = adminIds.filter((id) => id !== user.id);
    if (recipients.length) {
      await db.insert(inAppNotifications).values(recipients.map((userId) => ({
        userId,
        type: "facility_membership",
        title: "A department leader recorded that someone left",
        body: `${user.name?.trim() || "A department leader"} recorded that ${staff.staffName} has left ${staff.department ?? "their department"}. Their access and appointments ended. Reason: ${reason.slice(0, 200)}. You can invite them again if this was a mistake.`,
        relatedId: staff.id,
        actionUrl: "/institution",
      })));
    }
    if (staff.userId != null) {
      await db.insert(inAppNotifications).values({
        userId: staff.userId,
        type: "facility_membership",
        title: "Your institution access was ended",
        body: `Your department leader recorded that you have left ${account?.companyName ?? "the institution"}. If this is a mistake, ask them to invite you again.`,
        relatedId: staff.id,
        actionUrl: "/workplaces",
      });
    }
  } catch (error) {
    console.error("[department-departure] notification failed", error);
  }

  return { success: true as const, alreadyRemoved: false as const, endedAppointments };
}
