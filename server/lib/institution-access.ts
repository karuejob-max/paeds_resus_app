import { TRPCError } from "@trpc/server";
import { eq, and, or, ne, isNull } from "drizzle-orm";
import {
  institutionalAccounts,
  institutionalAccountAdmins,
  institutionMemberships,
  institutionalStaffMembers,
  institutionProductRoles,
  institutionDepartmentHeads,
  institutionEducationCoordinators,
  institutionDepartmentResponseCoordinators,
} from "../../drizzle/schema";
import type { User } from "../../drizzle/schema";
import { getDb } from "../db";

const INSTITUTION_FORBIDDEN =
  "This action is for institution administrators. Your appointed role does not include it. If you expected access, ask an institution administrator to check your role.";
const INSTITUTION_NOT_LINKED = "You are not linked to this institution. Ask an institution administrator to add you.";
/** North Star §6.1: "A minimum of two named admin contacts must always be registered." */
export const MINIMUM_INSTITUTION_ADMINS = 2;

export type AppDb = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/**
 * True if the user is either a row in institutionalAccountAdmins for this
 * institution, or the legacy institutionalAccounts.userId owner (kept for
 * backward compat — migration 0071 backfills every existing account's owner
 * into institutionalAccountAdmins too, so this OR is a defensive belt-and-
 * suspenders check, not the primary path).
 */
export async function isInstitutionAdmin(
  db: AppDb,
  userId: number,
  institutionId: number
): Promise<boolean> {
  const rows = await db
    .select({ id: institutionalAccounts.id })
    .from(institutionalAccounts)
    .where(
      and(
        eq(institutionalAccounts.id, institutionId),
        eq(institutionalAccounts.userId, userId)
      )
    )
    .limit(1);
  if (rows.length) return true;

  const adminRows = await db
    .select({ id: institutionalAccountAdmins.id })
    .from(institutionalAccountAdmins)
    .where(
      and(
        eq(institutionalAccountAdmins.institutionalAccountId, institutionId),
        eq(institutionalAccountAdmins.userId, userId)
      )
    )
    .limit(1);
  return adminRows.length > 0;
}

/**
 * Every institutionalAccountId this user administers, via either the
 * multi-admin table or the legacy owner column. Used to replace the several
 * call sites that used to filter institutionalAccounts by
 * `eq(institutionalAccounts.userId, ctx.user.id)` directly — that pattern
 * misses admins added via institutionalAccountAdmins (invite or recovery
 * grant) who are not the original registering user.
 */
export async function getAdministeredInstitutionIds(db: AppDb, userId: number): Promise<number[]> {
  // The two lookups are independent: run them together (each database round trip is ~0.5 s).
  const [owned, granted] = await Promise.all([
    db.select({ id: institutionalAccounts.id }).from(institutionalAccounts).where(eq(institutionalAccounts.userId, userId)),
    db.select({ id: institutionalAccountAdmins.institutionalAccountId }).from(institutionalAccountAdmins).where(eq(institutionalAccountAdmins.userId, userId)),
  ]);

  return Array.from(new Set([...owned.map((r) => r.id), ...granted.map((r) => r.id)]));
}

/**
 * Admin (role="admin") may access any institution. Other users only
 * institutions they administer — either as the legacy institutionalAccounts
 * owner or a granted row in institutionalAccountAdmins (North Star §6.1 —
 * "Products are permissions, not account types"; an institution's admin
 * seat is a permission on the account, not tied to the one user who
 * registered it).
 * Throws NOT_FOUND if the institution id does not exist.
 */
export async function assertInstitutionAccess(
  db: AppDb,
  user: User,
  institutionId: number
): Promise<void> {
  if (user.role === "admin") {
    const exists = await db
      .select({ id: institutionalAccounts.id })
      .from(institutionalAccounts)
      .where(eq(institutionalAccounts.id, institutionId))
      .limit(1);
    if (!exists.length) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Institution not found" });
    }
    return;
  }

  const exists = await db
    .select({ id: institutionalAccounts.id })
    .from(institutionalAccounts)
    .where(eq(institutionalAccounts.id, institutionId))
    .limit(1);
  if (!exists.length) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Institution not found" });
  }

  const ok = await isInstitutionAdmin(db, user.id, institutionId);
  if (!ok) {
    throw new TRPCError({ code: "FORBIDDEN", message: INSTITUTION_FORBIDDEN });
  }
}

/** Current count of distinct admins (owner + institutionalAccountAdmins rows) for an institution. */
export async function countInstitutionAdmins(db: AppDb, institutionId: number): Promise<number> {
  const owner = await db
    .select({ userId: institutionalAccounts.userId })
    .from(institutionalAccounts)
    .where(eq(institutionalAccounts.id, institutionId))
    .limit(1);

  const grantedRows = await db
    .select({ userId: institutionalAccountAdmins.userId })
    .from(institutionalAccountAdmins)
    .where(eq(institutionalAccountAdmins.institutionalAccountId, institutionId));

  const ids = new Set<number>(grantedRows.map((r) => r.userId));
  if (owner.length) ids.add(owner[0].userId);
  return ids.size;
}

/**
 * North Star §6.1: "A minimum of two named admin contacts must always be
 * registered." Blocks removing an admin if it would drop the institution
 * below MINIMUM_INSTITUTION_ADMINS.
 */
export async function assertRemovalKeepsMinimumAdmins(
  db: AppDb,
  institutionId: number
): Promise<void> {
  const count = await countInstitutionAdmins(db, institutionId);
  if (count <= MINIMUM_INSTITUTION_ADMINS) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `An institution must always have at least ${MINIMUM_INSTITUTION_ADMINS} admin contacts. Invite a replacement before removing this one.`,
    });
  }
}


/**
 * True when the user has ANY live relationship with the institution: an active
 * membership, a staff-roster link, an active or pending departmental
 * appointment (head, deputy, ERCo, CPD coordinator) or an active/invited product role.
 * This proves "belongs here" only. It never proves authority for an action.
 */
export async function hasInstitutionRelationship(
  db: AppDb,
  user: Pick<User, "id" | "email">,
  institutionId: number
): Promise<boolean> {
  const email = user.email?.trim().toLowerCase() || null;
  const [member, staff, roles, head, edu, erco] = await Promise.all([
    db.select({ id: institutionMemberships.id }).from(institutionMemberships)
      .where(and(eq(institutionMemberships.institutionalAccountId, institutionId), eq(institutionMemberships.userId, user.id), eq(institutionMemberships.membershipStatus, "active"))).limit(1),
    db.select({ id: institutionalStaffMembers.id }).from(institutionalStaffMembers)
      .where(and(eq(institutionalStaffMembers.institutionalAccountId, institutionId), eq(institutionalStaffMembers.userId, user.id), isNull(institutionalStaffMembers.removedAt))).limit(1),
    db.select({ id: institutionProductRoles.id }).from(institutionProductRoles)
      .where(and(
        eq(institutionProductRoles.institutionalAccountId, institutionId),
        or(eq(institutionProductRoles.roleStatus, "active"), eq(institutionProductRoles.roleStatus, "invited")),
        email ? or(eq(institutionProductRoles.userId, user.id), eq(institutionProductRoles.invitedEmail, email)) : eq(institutionProductRoles.userId, user.id),
      )).limit(1),
    db.select({ id: institutionDepartmentHeads.id }).from(institutionDepartmentHeads)
      .where(and(
        eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
        or(
          and(eq(institutionDepartmentHeads.userId, user.id), ne(institutionDepartmentHeads.assignmentStatus, "ended")),
          and(eq(institutionDepartmentHeads.deputyUserId, user.id), ne(institutionDepartmentHeads.deputyAssignmentStatus, "ended")),
        ),
      )).limit(1),
    db.select({ id: institutionEducationCoordinators.id }).from(institutionEducationCoordinators)
      .where(and(
        eq(institutionEducationCoordinators.institutionalAccountId, institutionId),
        or(
          and(eq(institutionEducationCoordinators.userId, user.id), ne(institutionEducationCoordinators.assignmentStatus, "ended")),
          and(eq(institutionEducationCoordinators.deputyUserId, user.id), ne(institutionEducationCoordinators.deputyAssignmentStatus, "ended")),
        ),
      )).limit(1),
    db.select({ id: institutionDepartmentResponseCoordinators.id }).from(institutionDepartmentResponseCoordinators)
      .where(and(
        eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
        ne(institutionDepartmentResponseCoordinators.assignmentStatus, "ended"),
        or(
          eq(institutionDepartmentResponseCoordinators.coordinatorUserId, user.id),
          eq(institutionDepartmentResponseCoordinators.backupUserId, user.id),
          eq(institutionDepartmentResponseCoordinators.deputyUserId, user.id),
        ),
      )).limit(1),
  ]);
  return [member, staff, roles, head, edu, erco].some(rows => rows.length > 0);
}

/**
 * First gate for endpoints whose REAL authorization is a later role check
 * (assertCanManageArea, assertInstitutionProductRole, department-scoped helpers).
 * assertInstitutionAccess is administrator-only, so using it first rejected every
 * Departmental Head, ERCo and CPD coordinator with a misleading "no access" error
 * before their own role was ever consulted. This gate only confirms the person
 * belongs to the institution; the endpoint's own role check stays authoritative.
 */
export async function assertInstitutionScopedAccess(
  db: AppDb,
  user: User,
  institutionId: number
): Promise<void> {
  const exists = await db
    .select({ id: institutionalAccounts.id })
    .from(institutionalAccounts)
    .where(eq(institutionalAccounts.id, institutionId))
    .limit(1);
  if (!exists.length) throw new TRPCError({ code: "NOT_FOUND", message: "Institution not found" });
  if (user.role === "admin" || (await isInstitutionAdmin(db, user.id, institutionId))) return;
  if (await hasInstitutionRelationship(db, user, institutionId)) return;
  throw new TRPCError({ code: "FORBIDDEN", message: INSTITUTION_NOT_LINKED });
}
