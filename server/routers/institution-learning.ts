import { applyLensToDepartmentAccess } from "../lib/workspace-department-access";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { resolveInstitutionScope } from "../lib/institution-scope";
import { resolveCpdSessionOperator } from "../lib/cpd-session-authority";
import {
  cpdAttendees,
  cpdEventCoPresenters,
  cpdEvents,
  cpdEventAuditEvents,
  enrollments,
  facilityDepartments,
  institutionEducationCoordinators,
  institutionDepartmentHeads,
  institutionLearningTargets,
  institutionLearningTargetEvents,
  institutionalAccounts,
  institutionalStaffMembers,
  institutionMemberships,
  inAppNotifications,
  providerProfiles,
  users,
} from "../../drizzle/schema";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { assertInstitutionAccess, isInstitutionAdmin } from "../lib/institution-access";
import { assertInstitutionProductCapability } from "../lib/institution-entitlements";
import {
  assertInstitutionProductRole,
  type InstitutionalProductRoleKey,
} from "../lib/institution-product-roles";
import { assertCanManageArea } from "../lib/institution-role-authority";
import {
  buildLearningReportCsv,
  LEARNING_METRIC_KEYS,
  LEARNING_PHASES,
  LEARNING_PROGRAM_TYPES,
} from "../lib/institution-learning-analytics";
import { loadInstitutionLearningDashboard } from "../lib/institution-learning-dashboard";
import { departmentLabelsMatch } from "../../shared/clinical-departments";
import { createInstitutionalCpdSession } from "../lib/institutional-cpd-session";

const sessionEventTypes = [
  "cne",
  "cme",
  "cpd_general",
  "grand_rounds",
  "journal_club",
  "workshop",
  "m_and_m",
  "other_cadre",
] as const;
const audienceScopes = [
  "facility_wide",
  "nursing_wide",
  "clinical",
  "m_and_m",
  "other_cadre",
] as const;
const periodTypes = ["monthly", "quarterly", "annual"] as const;

async function requireDb() {
  const db = await getDb();
  if (!db)
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database connection failed",
    });
  return db;
}

function periodFor(input: {
  periodType: "monthly" | "quarterly" | "annual";
  periodStart?: string;
  periodEnd?: string;
}) {
  if (input.periodStart && input.periodEnd)
    return {
      periodType: input.periodType,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
    };
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const startMonth =
    input.periodType === "annual"
      ? 0
      : input.periodType === "quarterly"
        ? Math.floor(month / 3) * 3
        : month;
  const start = new Date(Date.UTC(year, startMonth, 1));
  const end =
    input.periodType === "annual"
      ? new Date(Date.UTC(year + 1, 0, 0))
      : input.periodType === "quarterly"
        ? new Date(Date.UTC(year, startMonth + 3, 0))
        : new Date(Date.UTC(year, startMonth + 1, 0));
  return {
    periodType: input.periodType,
    periodStart: start.toISOString().slice(0, 10),
    periodEnd: end.toISOString().slice(0, 10),
  };
}

function parseDateOnly(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Use a date in YYYY-MM-DD format.",
    });
  return value;
}

function dateOnlyAsDate(value: string): Date {
  return new Date(`${parseDateOnly(value)}T00:00:00.000Z`);
}

async function assertLearningAccess(
  db: any,
  user: any,
  institutionId: number,
  requiredRoles: readonly InstitutionalProductRoleKey[],
  options?: { allowDepartmentHead?: boolean; allowScopeRoles?: boolean }
) {
  return applyLensToDepartmentAccess(db, user, institutionId, await assertLearningAccessFull(db, user, institutionId, requiredRoles, options));
}

/** Session work is open to every CPD-capable role for every department (cpd-session-authority.ts). */
async function assertLearningSessionAccess(
  db: any,
  user: any,
  institutionId: number,
  requiredRoles: readonly InstitutionalProductRoleKey[],
  options?: { allowDepartmentHead?: boolean; allowScopeRoles?: boolean }
): Promise<{ roleKey: string; departmentIds: number[] | null }> {
  const operator = await resolveCpdSessionOperator(db, user, institutionId);
  if (operator) return operator;
  return assertLearningAccess(db, user, institutionId, requiredRoles, options);
}

async function assertLearningAccessFull(
  db: any,
  user: any,
  institutionId: number,
  requiredRoles: readonly InstitutionalProductRoleKey[],
  options?: { allowDepartmentHead?: boolean; allowScopeRoles?: boolean }
) {
  if (await isInstitutionAdmin(db, user.id, institutionId))
    return {
      roleKey: "institution_admin" as const,
      departmentIds: null as number[] | null,
    };
  try {
    const role = await assertInstitutionProductRole(
      db,
      user,
      institutionId,
      "cpd_portal",
      requiredRoles
    );
    if (role.roleKey !== "cpd_education_coordinator")
      return { ...role, departmentIds: null as number[] | null };
  } catch (error) {
    if (!(error instanceof TRPCError) || error.code !== "FORBIDDEN")
      throw error;
  }
  if (options?.allowDepartmentHead) {
    const headRows = await db
      .select({ departmentId: institutionDepartmentHeads.departmentId })
      .from(institutionDepartmentHeads)
      .where(
        and(
          eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
          or(
            and(eq(institutionDepartmentHeads.userId, user.id), eq(institutionDepartmentHeads.assignmentStatus, "active")),
            and(eq(institutionDepartmentHeads.deputyUserId, user.id), eq(institutionDepartmentHeads.deputyAssignmentStatus, "active")),
          )
        )
      );
    if (headRows.length > 0) {
      return {
        roleKey: "cpd_department_head" as const,
        departmentIds: headRows.map((row: { departmentId: number }) => row.departmentId),
      };
    }
  }

  const coordinatorRows = await db
    .select({ departmentId: institutionEducationCoordinators.departmentId })
    .from(institutionEducationCoordinators)
    .where(
      and(
        eq(
          institutionEducationCoordinators.institutionalAccountId,
          institutionId
        ),
        or(
          and(eq(institutionEducationCoordinators.userId, user.id), eq(institutionEducationCoordinators.assignmentStatus, "active")),
          and(eq(institutionEducationCoordinators.deputyUserId, user.id), eq(institutionEducationCoordinators.deputyAssignmentStatus, "active")),
        )
      )
    );
  if (
    coordinatorRows.length > 0 &&
    requiredRoles.includes("cpd_education_coordinator")
  ) {
    return {
      roleKey: "cpd_education_coordinator" as const,
      departmentIds: coordinatorRows.map(
        (row: { departmentId: number }) => row.departmentId
      ),
    };
  }
  if (options?.allowScopeRoles) {
    // Heads, ERCos, deputies and chairs (ER Chair, CPD Chair, Nursing Division) may run learning sessions.
    const scope = await resolveInstitutionScope(db, user, institutionId);
    if (scope.kind === "chair")
      return { roleKey: "cpd_coordinator" as const, departmentIds: null as number[] | null };
    if (scope.kind === "department" && scope.departmentIds?.length)
      return { roleKey: "cpd_department_head" as const, departmentIds: scope.departmentIds as number[] | null };
  }
  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      "You do not have an active learning responsibility for this institution.",
  });
}

async function assertInstitutionOnly(
  db: any,
  user: any,
  institutionId: number
) {
  if (!(await isInstitutionAdmin(db, user.id, institutionId))) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Institution administrator access is required for this action.",
    });
  }
}

function assertCoordinatorDepartment(
  access: { roleKey: string; departmentIds: number[] | null },
  departmentId: number | null | undefined
) {
  if (access.roleKey !== "cpd_education_coordinator" && access.roleKey !== "cpd_department_head") return;
  if (departmentId == null || !access.departmentIds?.includes(departmentId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message:
        "Department Education Coordinators can operate only in their assigned department(s).",
    });
  }
}

type LearningMemberDirectoryRow = {
  id: number;
  userId: number;
  staffName: string;
  staffEmail: string;
  staffPhone: string | null;
  staffRole: string;
  department: string | null;
  facilityDepartmentId: number | null;
  cadre: string | null;
  cadreOther: string | null;
};

/**
 * Resolve the active institution-member directory once for People & targets
 * and CPD participant selection. Membership is the participation boundary;
 * roster/profile rows only enrich the member and its department. This avoids
 * leaking arbitrary platform users and tolerates older records whose canonical
 * facilityDepartmentId was not populated yet.
 */
type LearningPresenterResolution = LearningMemberDirectoryRow & {
  isInstitutionMember: boolean;
};

async function resolvePlatformPresenter(
  db: any,
  userId: number,
  overrides?: { name?: string | null; cadre?: string | null; department?: string | null },
): Promise<LearningPresenterResolution | null> {
  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email, cadre: users.cadre, cadreOther: users.cadreOther })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!user) return null;
  return {
    id: -user.id,
    userId: user.id,
    staffName: overrides?.name?.trim() || user.name?.trim() || user.email?.trim() || "Paeds Resus account holder",
    staffEmail: user.email?.trim() || "",
    staffPhone: null,
    staffRole: user.cadre?.trim() || "other",
    department: overrides?.department?.trim() || null,
    facilityDepartmentId: null,
    cadre: overrides?.cadre?.trim() || user.cadre?.trim() || null,
    cadreOther: user.cadreOther?.trim() || null,
    isInstitutionMember: false,
  };
}

async function loadInstitutionMemberDirectory(
  db: any,
  institutionId: number,
  access: { departmentIds: number[] | null },
  departmentId?: number
): Promise<LearningMemberDirectoryRow[]> {
  if (departmentId != null && access.departmentIds && !access.departmentIds.includes(departmentId)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You can only view members in your assigned department(s).",
    });
  }

  const departmentRows = await db
    .select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName })
    .from(facilityDepartments)
    .where(
      and(
        eq(facilityDepartments.institutionId, institutionId),
        eq(facilityDepartments.isActive, true)
      )
    );
  const departmentNames = new Map<number, string>(
    departmentRows.map((row: { id: number; departmentName: string }) => [row.id, row.departmentName])
  );

  const memberRows = await db
    .select({
      userId: institutionMemberships.userId,
      invitedEmail: institutionMemberships.invitedEmail,
      fullName: users.name,
      email: users.email,
      phone: users.phone,
      providerType: users.providerType,
      cadre: users.cadre,
      cadreOther: users.cadreOther,
      profileDepartment: providerProfiles.department,
    })
    .from(institutionMemberships)
    .leftJoin(users, eq(users.id, institutionMemberships.userId))
    .leftJoin(providerProfiles, eq(providerProfiles.userId, institutionMemberships.userId))
    .where(
      and(
        eq(institutionMemberships.institutionalAccountId, institutionId),
        eq(institutionMemberships.membershipStatus, "active"),
        sql`${institutionMemberships.userId} IS NOT NULL`
      )
    );

  const userIds = memberRows
    .map((row: { userId: number | null }) => row.userId)
    .filter((userId: number | null): userId is number => userId != null);
  if (!userIds.length) return [];

  const staffRows = await db
    .select({
      id: institutionalStaffMembers.id,
      userId: institutionalStaffMembers.userId,
      staffName: institutionalStaffMembers.staffName,
      staffEmail: institutionalStaffMembers.staffEmail,
      staffPhone: institutionalStaffMembers.staffPhone,
      staffRole: institutionalStaffMembers.staffRole,
      department: institutionalStaffMembers.department,
      facilityDepartmentId: institutionalStaffMembers.facilityDepartmentId,
      updatedAt: institutionalStaffMembers.updatedAt,
    })
    .from(institutionalStaffMembers)
    .where(
      and(
        eq(institutionalStaffMembers.institutionalAccountId, institutionId),
        inArray(institutionalStaffMembers.userId, userIds),
        sql`${institutionalStaffMembers.removedAt} IS NULL`
      )
    )
    .orderBy(desc(institutionalStaffMembers.updatedAt), desc(institutionalStaffMembers.id));

  const staffByUserId = new Map<number, (typeof staffRows)[number]>();
  for (const row of staffRows) {
    if (row.userId != null && !staffByUserId.has(row.userId)) {
      staffByUserId.set(row.userId, row);
    }
  }

  const allowedDepartments = access.departmentIds?.map(id => departmentNames.get(id)).filter((name): name is string => Boolean(name)) ?? [];
  const selectedDepartmentName = departmentId == null ? null : departmentNames.get(departmentId) ?? null;

  return memberRows
    .map((row: (typeof memberRows)[number]) => {
      const userId = row.userId;
      if (userId == null) return null;
      const staff = staffByUserId.get(userId);
      const canonicalDepartmentName = staff?.facilityDepartmentId != null
        ? departmentNames.get(staff.facilityDepartmentId) ?? null
        : null;
      const department = canonicalDepartmentName ?? staff?.department?.trim() ?? row.profileDepartment?.trim() ?? null;
      return {
        id: staff?.id ?? -userId,
        userId,
        staffName: staff?.staffName?.trim() || row.fullName?.trim() || row.email?.trim() || row.invitedEmail,
        staffEmail: staff?.staffEmail?.trim() || row.email?.trim() || row.invitedEmail,
        staffPhone: staff?.staffPhone ?? row.phone ?? null,
        staffRole: staff?.staffRole ?? row.providerType ?? "other",
        department,
        facilityDepartmentId: staff?.facilityDepartmentId ?? null,
        cadre: row.cadre?.trim() || staff?.staffRole || row.providerType || null,
        cadreOther: row.cadreOther?.trim() || null,
      } satisfies LearningMemberDirectoryRow;
    })
    .filter((row: LearningMemberDirectoryRow | null): row is LearningMemberDirectoryRow => {
      if (!row) return false;
      const isInSelectedDepartment = departmentId == null
        ? true
        : row.facilityDepartmentId === departmentId || (
            row.facilityDepartmentId == null &&
            selectedDepartmentName != null &&
            departmentLabelsMatch(row.department ?? "", selectedDepartmentName)
          );
      if (!isInSelectedDepartment) return false;
      if (!access.departmentIds) return true;
      if (row.facilityDepartmentId != null) return access.departmentIds.includes(row.facilityDepartmentId);
      return allowedDepartments.some(name => departmentLabelsMatch(row.department ?? "", name));
    })
    .sort((left: LearningMemberDirectoryRow, right: LearningMemberDirectoryRow) => left.staffName.localeCompare(right.staffName));
}

const targetInput = z.object({
  institutionId: z.number().int().positive(),
  targetScope: z.enum(["facility", "department", "individual"]),
  departmentId: z.number().int().positive().nullable().optional(),
  userId: z.number().int().positive().nullable().optional(),
  metricKey: z.enum(LEARNING_METRIC_KEYS),
  periodType: z.enum(periodTypes),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  periodEnd: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  targetValue: z.number().min(0),
  revisionReason: z.string().trim().max(500).nullable().optional(),
  courseProgramType: z.enum(LEARNING_PROGRAM_TYPES).nullable().optional(),
  coursePhase: z.enum(LEARNING_PHASES).nullable().optional(),
});

export const institutionLearningRouter = router({
  getMyAuthority: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      return assertLearningAccess(
        db,
        ctx.user,
        input.institutionId,
        ["cpd_coordinator", "cpd_education_coordinator", "cpd_reviewer", "cpd_reporter", "cpd_viewer"],
        { allowDepartmentHead: true },
      );
    }),

  listDepartments: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      /** Session creation lists every department: any CPD-capable role may host for any department. */
      forSessions: z.boolean().optional(),
    }))
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await (input.forSessions ? assertLearningSessionAccess : assertLearningAccess)(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      const rows = await db
        .select({
          id: facilityDepartments.id,
          departmentName: facilityDepartments.departmentName,
        })
        .from(facilityDepartments)
        .where(
          and(
            eq(facilityDepartments.institutionId, input.institutionId),
            eq(facilityDepartments.isActive, true)
          )
        )
        .orderBy(asc(facilityDepartments.departmentName));
      return access.departmentIds
        ? rows.filter(row => access.departmentIds?.includes(row.id))
        : rows;
    }),

  listDepartmentStaff: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        departmentId: z.number().int().positive().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await assertLearningAccess(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      return loadInstitutionMemberDirectory(
        db,
        input.institutionId,
        access,
        input.departmentId
      );
    }),

  listEducationCoordinators: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await assertLearningAccess(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      const rows = await db
        .select({
          id: institutionEducationCoordinators.id,
          departmentId: institutionEducationCoordinators.departmentId,
          departmentName: facilityDepartments.departmentName,
          userId: institutionEducationCoordinators.userId,
          deputyUserId: institutionEducationCoordinators.deputyUserId,
          fullName: users.name,
          email: users.email,
          assignmentStatus: institutionEducationCoordinators.assignmentStatus,
          deputyAssignmentStatus: institutionEducationCoordinators.deputyAssignmentStatus,
          assignedAt: institutionEducationCoordinators.assignedAt,
          deputyAssignedAt: institutionEducationCoordinators.deputyAssignedAt,
        })
        .from(institutionEducationCoordinators)
        .leftJoin(
          facilityDepartments,
          eq(
            facilityDepartments.id,
            institutionEducationCoordinators.departmentId
          )
        )
        .leftJoin(users, eq(users.id, institutionEducationCoordinators.userId))
        .where(
          eq(
            institutionEducationCoordinators.institutionalAccountId,
            input.institutionId
          )
        )
        .orderBy(desc(institutionEducationCoordinators.assignedAt));
      return access.departmentIds
        ? rows.filter(row => access.departmentIds?.includes(row.departmentId))
        : rows;
    }),

  assignEducationCoordinator: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        departmentId: z.number().int().positive(),
        userId: z.number().int().positive(),
        assignmentRole: z.enum(["primary", "deputy"]).default("primary"),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await assertCanManageArea(db, ctx.user, input.institutionId, "cpd_portal", input.departmentId);
      const [department] = await db
        .select({ id: facilityDepartments.id })
        .from(facilityDepartments)
        .where(
          and(
            eq(facilityDepartments.id, input.departmentId),
            eq(facilityDepartments.institutionId, input.institutionId),
            eq(facilityDepartments.isActive, true)
          )
        )
        .limit(1);
      if (!department)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Active department not found in this institution.",
        });
      const [staff] = await db
        .select({
          userId: institutionalStaffMembers.userId,
          facilityDepartmentId: institutionalStaffMembers.facilityDepartmentId,
        })
        .from(institutionalStaffMembers)
        .where(
          and(
            eq(
              institutionalStaffMembers.institutionalAccountId,
              input.institutionId
            ),
            eq(institutionalStaffMembers.userId, input.userId),
            sql`${institutionalStaffMembers.removedAt} IS NULL`
          )
        )
        .limit(1);
      if (!staff?.userId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Education Coordinators must be active institution staff with a linked account.",
        });
      if (staff.facilityDepartmentId !== input.departmentId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
          "Select a linked staff member whose active department matches the assignment.",
        });
      if (input.assignmentRole === "deputy") {
        const [primary] = await db.select({ id: institutionEducationCoordinators.id, deputyUserId: institutionEducationCoordinators.deputyUserId })
          .from(institutionEducationCoordinators)
          .where(and(
            eq(institutionEducationCoordinators.institutionalAccountId, input.institutionId),
            eq(institutionEducationCoordinators.departmentId, input.departmentId),
            eq(institutionEducationCoordinators.assignmentStatus, "active"),
          )).limit(1);
        if (!primary) throw new TRPCError({ code: "BAD_REQUEST", message: "Assign and accept the primary Departmental CPD Coordinator before assigning a Deputy." });
        if (primary.deputyUserId === input.userId) return { success: true as const, assignmentId: primary.id, assignmentRole: "deputy" as const };
        await db.update(institutionEducationCoordinators).set({
          deputyUserId: input.userId,
          deputyAssignmentStatus: "pending_acceptance",
          deputyAssignedByUserId: ctx.user.id,
          deputyAssignedAt: new Date(),
          deputyAcceptedAt: null,
          deputyDeclinedAt: null,
          deputyDeclineReason: null,
          updatedAt: new Date(),
        }).where(eq(institutionEducationCoordinators.id, primary.id));
        await db.insert(inAppNotifications).values({
          userId: input.userId,
          type: "institution_role_assignment",
          domain: "role",
          severity: "action_required",
          requiresAction: true,
          title: "Deputy Departmental CPD Coordinator role assigned — acceptance required",
          body: `You were assigned Deputy Departmental CPD Coordinator for department ${input.departmentId}. Open My Shift to accept or decline the role.`,
          actionUrl: "/my-shift?tab=team",
          relatedId: primary.id,
          dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: input.departmentId, roleKey: "deputy_department_cpd_coordinator", assignmentId: primary.id, action: "accept_or_decline" }),
          dedupeKey: `institution-role:deputy-department-cpd-coordinator:${primary.id}:${input.userId}`,
          read: false,
        });
        return { success: true as const, assignmentId: primary.id, assignmentRole: "deputy" as const };
      }
      const [existing] = await db
        .select({ id: institutionEducationCoordinators.id })
        .from(institutionEducationCoordinators)
        .where(
          and(
            eq(
              institutionEducationCoordinators.institutionalAccountId,
              input.institutionId
            ),
            eq(
              institutionEducationCoordinators.departmentId,
              input.departmentId
            ),
            eq(institutionEducationCoordinators.userId, input.userId)
          )
        )
        .limit(1);
      let assignmentId: number;
      if (existing) {
        assignmentId = existing.id;
        await db
          .update(institutionEducationCoordinators)
          .set({
            assignmentStatus: "pending_acceptance",
            assignedByUserId: ctx.user.id,
            acceptedAt: null,
            declinedAt: null,
            declineReason: null,
            endedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(institutionEducationCoordinators.id, existing.id));
      } else {
        const [result] = await db.insert(institutionEducationCoordinators).values({
          institutionalAccountId: input.institutionId,
          departmentId: input.departmentId,
          userId: input.userId,
          assignmentStatus: "pending_acceptance",
          assignedByUserId: ctx.user.id,
        });
        assignmentId = result.insertId;
      }
      await db.insert(inAppNotifications).values({
        userId: input.userId,
        type: "institution_role_assignment",
        domain: "role",
        severity: "action_required",
        requiresAction: true,
        title: "Departmental CPD Coordinator role assigned — acceptance required",
        body: `You were assigned Departmental CPD Coordinator for department ${input.departmentId}. Open My Shift to accept or decline the role.`,
        actionUrl: "/my-shift?tab=team",
        relatedId: assignmentId,
        dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: input.departmentId, roleKey: "department_cpd_coordinator", assignmentId, action: "accept_or_decline" }),
        dedupeKey: `institution-role:department-cpd-coordinator:${assignmentId}:${input.userId}`,
        read: false,
      });
      return { success: true as const, assignmentId, assignmentRole: "primary" as const };
    }),

  getMyEducationCoordinatorAssignments: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await requireDb();
      const rows = await db
        .select({
          id: institutionEducationCoordinators.id,
          institutionId: institutionEducationCoordinators.institutionalAccountId,
          departmentId: institutionEducationCoordinators.departmentId,
          departmentName: facilityDepartments.departmentName,
          userId: institutionEducationCoordinators.userId,
          deputyUserId: institutionEducationCoordinators.deputyUserId,
          assignmentStatus: institutionEducationCoordinators.assignmentStatus,
          deputyAssignmentStatus: institutionEducationCoordinators.deputyAssignmentStatus,
          assignedAt: institutionEducationCoordinators.assignedAt,
          deputyAssignedAt: institutionEducationCoordinators.deputyAssignedAt,
          acceptedAt: institutionEducationCoordinators.acceptedAt,
          deputyAcceptedAt: institutionEducationCoordinators.deputyAcceptedAt,
          declinedAt: institutionEducationCoordinators.declinedAt,
          deputyDeclinedAt: institutionEducationCoordinators.deputyDeclinedAt,
          declineReason: institutionEducationCoordinators.declineReason,
          deputyDeclineReason: institutionEducationCoordinators.deputyDeclineReason,
        })
        .from(institutionEducationCoordinators)
        .leftJoin(facilityDepartments, eq(facilityDepartments.id, institutionEducationCoordinators.departmentId))
        .where(and(
          or(
            and(eq(institutionEducationCoordinators.userId, ctx.user.id), inArray(institutionEducationCoordinators.assignmentStatus, ["pending_acceptance", "active", "declined"])),
            and(eq(institutionEducationCoordinators.deputyUserId, ctx.user.id), inArray(institutionEducationCoordinators.deputyAssignmentStatus, ["pending_acceptance", "active", "declined"])),
          ),
        ))
        .orderBy(desc(institutionEducationCoordinators.updatedAt));
      return rows.flatMap((row) => [
        ...(row.userId === ctx.user.id ? [{ ...row, roleKey: "department_cpd_coordinator" as const }] : []),
        ...(row.deputyUserId === ctx.user.id ? [{ ...row, roleKey: "deputy_department_cpd_coordinator" as const, assignmentStatus: row.deputyAssignmentStatus ?? "ended", assignedAt: row.deputyAssignedAt, acceptedAt: row.deputyAcceptedAt, declinedAt: row.deputyDeclinedAt, declineReason: row.deputyDeclineReason }] : []),
      ]);
    }),

  respondToEducationCoordinatorAssignment: protectedProcedure
    .input(z.object({
      assignmentId: z.number().int().positive(),
      roleKey: z.enum(["department_cpd_coordinator", "deputy_department_cpd_coordinator"]).default("department_cpd_coordinator"),
      response: z.enum(["accept", "decline"]),
      declineReason: z.string().trim().min(3).max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [assignment] = await db.select().from(institutionEducationCoordinators).where(and(
        eq(institutionEducationCoordinators.id, input.assignmentId),
        input.roleKey === "deputy_department_cpd_coordinator" ? eq(institutionEducationCoordinators.deputyUserId, ctx.user.id) : eq(institutionEducationCoordinators.userId, ctx.user.id),
      )).limit(1);
      if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "Departmental CPD Coordinator assignment not found." });
      const currentStatus = input.roleKey === "deputy_department_cpd_coordinator" ? assignment.deputyAssignmentStatus : assignment.assignmentStatus;
      if (currentStatus !== "pending_acceptance") throw new TRPCError({ code: "BAD_REQUEST", message: "This CPD Coordinator assignment is not awaiting a response." });
      if (input.response === "decline" && !input.declineReason) throw new TRPCError({ code: "BAD_REQUEST", message: "Provide a reason when declining the role." });
      await db.update(institutionEducationCoordinators).set(input.roleKey === "deputy_department_cpd_coordinator"
        ? (input.response === "accept" ? { deputyAssignmentStatus: "active" as const, deputyAcceptedAt: new Date(), deputyDeclinedAt: null, deputyDeclineReason: null, updatedAt: new Date() } : { deputyAssignmentStatus: "declined" as const, deputyAcceptedAt: null, deputyDeclinedAt: new Date(), deputyDeclineReason: input.declineReason, updatedAt: new Date() })
        : (input.response === "accept" ? { assignmentStatus: "active" as const, acceptedAt: new Date(), declinedAt: null, declineReason: null, updatedAt: new Date() } : { assignmentStatus: "declined" as const, acceptedAt: null, declinedAt: new Date(), declineReason: input.declineReason, updatedAt: new Date() })
      ).where(eq(institutionEducationCoordinators.id, assignment.id));
      return { success: true as const, assignmentStatus: input.response === "accept" ? "active" as const : "declined" as const };
    }),

  endEducationCoordinator: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        assignmentId: z.number().int().positive(),
        role: z.enum(["primary", "deputy"]).default("primary"),
        reason: z.string().trim().min(3).max(500).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      const [assignment] = await db
        .select({ departmentId: institutionEducationCoordinators.departmentId })
        .from(institutionEducationCoordinators)
        .where(and(
          eq(institutionEducationCoordinators.id, input.assignmentId),
          eq(institutionEducationCoordinators.institutionalAccountId, input.institutionId),
        ))
        .limit(1);
      if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "Department CPD coordinator assignment not found." });
      await assertCanManageArea(db, ctx.user, input.institutionId, "cpd_portal", assignment.departmentId);
      if (input.role === "deputy") {
        const [row] = await db.select({ deputyUserId: institutionEducationCoordinators.deputyUserId, deputyAssignmentStatus: institutionEducationCoordinators.deputyAssignmentStatus })
          .from(institutionEducationCoordinators)
          .where(eq(institutionEducationCoordinators.id, input.assignmentId)).limit(1);
        if (!row?.deputyUserId || row.deputyAssignmentStatus === "ended") throw new TRPCError({ code: "NOT_FOUND", message: "Active Deputy Departmental CPD Coordinator appointment not found." });
        await db.update(institutionEducationCoordinators).set({ deputyAssignmentStatus: "ended", deputyUserId: null, deputyAcceptedAt: null, deputyDeclinedAt: null, deputyDeclineReason: null, updatedAt: new Date() }).where(eq(institutionEducationCoordinators.id, input.assignmentId));
        return { success: true as const };
      }
      await db
        .update(institutionEducationCoordinators)
        .set({
          assignmentStatus: "ended",
          endedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(institutionEducationCoordinators.id, input.assignmentId),
            eq(
              institutionEducationCoordinators.institutionalAccountId,
              input.institutionId
            )
          )
        );
      return { success: true as const };
    }),

  createSession: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        name: z.string().trim().min(1).max(256),
        eventDate: z.string().trim().min(1).max(64),
        eventDateAt: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .nullable()
          .optional(),
        eventType: z.enum(sessionEventTypes),
        audienceScope: z.enum(audienceScopes),
        audienceLabel: z.string().trim().max(128).nullable().optional(),
        facilityDepartmentId: z.number().int().positive().nullable().optional(),
        /** Required member identity; display fields are resolved from the directory below. */
        presenterUserId: z.number().int().positive(),
        /** Legacy display fields are accepted for old clients but never trusted or persisted. */
        presenterName: z.string().trim().max(255).nullable().optional(),
        presenterCadre: z.string().trim().max(128).nullable().optional(),
        presenterDepartment: z.string().trim().max(128).nullable().optional(),
        cpdPoints: z.number().min(0).nullable().optional(),
        approvingCouncil: z.string().trim().max(128).nullable().optional(),
        coPresenters: z.preprocess(
          value =>
            Array.isArray(value)
              ? value.filter(entry => {
                  if (!entry || typeof entry !== "object") return true;
                  return (entry as { userId?: unknown }).userId !== "";
                })
              : value,
          z
            .array(
              z.object({
                userId: z.number().int().positive(),
                /** Legacy fields remain input-compatible but are ignored. */
                fullName: z.string().trim().min(1).max(255).optional(),
                email: z.string().email().nullable().optional(),
                cadre: z.string().trim().max(128).nullable().optional(),
                department: z.string().trim().max(128).nullable().optional(),
              })
            )
            .max(6)
            .default([])
        ),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await assertInstitutionProductCapability(
        db,
        input.institutionId,
        "cpd_portal",
        "cpd.sessions.operate"
      );
      const access = await assertLearningSessionAccess(
        db,
        ctx.user,
        input.institutionId,
        ["cpd_coordinator", "cpd_education_coordinator"],
        { allowDepartmentHead: true, allowScopeRoles: true }
      );
      assertCoordinatorDepartment(access, input.facilityDepartmentId);
      if (
        (access.roleKey === "cpd_education_coordinator" ||
          access.roleKey === "cpd_department_head") &&
        input.audienceScope === "facility_wide"
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Department Education Coordinators must create department-scoped learning sessions.",
        });
      }
      if (input.facilityDepartmentId != null) {
        const [department] = await db
          .select({ id: facilityDepartments.id })
          .from(facilityDepartments)
          .where(
            and(
              eq(facilityDepartments.id, input.facilityDepartmentId),
              eq(facilityDepartments.institutionId, input.institutionId),
              eq(facilityDepartments.isActive, true)
            )
          )
          .limit(1);
        if (!department)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Choose an active department from this institution.",
          });
      }

      const memberDirectory = await loadInstitutionMemberDirectory(
        db,
        input.institutionId,
        access,
        access.departmentIds ? input.facilityDepartmentId ?? undefined : undefined
      );
      const leadMember = memberDirectory.find(
        member => member.userId === input.presenterUserId
      );
      if (!leadMember && access.departmentIds !== null) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Department-scoped coordinators can assign presenters only from their department member directory.",
        });
      }
      const leadPresenter = leadMember
        ? { ...leadMember, isInstitutionMember: true }
        : await resolvePlatformPresenter(db, input.presenterUserId, {
            name: input.presenterName,
            cadre: input.presenterCadre,
            department: input.presenterDepartment,
          });
      if (!leadPresenter) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose a valid Paeds Resus account as the presenter.",
        });
      }
      const coPresenterIds = input.coPresenters.map(presenter => presenter.userId);
      if (new Set(coPresenterIds).size !== coPresenterIds.length || coPresenterIds.includes(input.presenterUserId)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Each co-presenter must be a different active member and cannot be the lead presenter.",
        });
      }
      const coPresenterDirectory = await Promise.all(
        coPresenterIds.map(async userId => {
          const member = memberDirectory.find(candidate => candidate.userId === userId);
          if (!member && access.departmentIds !== null) {
            throw new TRPCError({
              code: "FORBIDDEN",
              message: "Department-scoped coordinators can assign presenters only from their department member directory.",
            });
          }
          return member
            ? { ...member, isInstitutionMember: true }
            : await resolvePlatformPresenter(db, userId);
        })
      );
      if (coPresenterDirectory.some(member => !member)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose every co-presenter from a valid Paeds Resus account.",
        });
      }
      const normalizedAudienceLabel = input.audienceScope === "other_cadre"
        ? input.audienceLabel?.trim() || null
        : null;
      if (input.audienceScope === "other_cadre" && !normalizedAudienceLabel) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose the audience cadre for an other-cadre session.",
        });
      }
      if (normalizedAudienceLabel) {
        const memberCadres = new Set(
          memberDirectory.flatMap(member =>
            [member.cadre, member.cadreOther].filter(
              (value): value is string => Boolean(value?.trim())
            )
          )
        );
        if (!memberCadres.has(normalizedAudienceLabel)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Choose an audience cadre from the active institution-member list.",
          });
        }
      }
      const { eventId } = await createInstitutionalCpdSession(db, {
        institutionId: input.institutionId,
        actorUserId: ctx.user.id,
        name: input.name,
        eventDate: input.eventDate,
        eventDateAt: input.eventDateAt ? parseDateOnly(input.eventDateAt) : null,
        eventType: input.eventType,
        audienceScope: input.audienceScope,
        audienceLabel: normalizedAudienceLabel,
        facilityDepartmentId: input.facilityDepartmentId ?? null,
        presenter: {
          userId: leadPresenter.userId,
          staffName: leadPresenter.staffName,
          staffEmail: leadPresenter.staffEmail,
          staffRole: leadPresenter.staffRole,
          cadre: leadPresenter.cadre,
          department: leadPresenter.department,
          isInstitutionMember: leadPresenter.isInstitutionMember,
        },
        approvingCouncil: input.approvingCouncil ?? null,
        cpdPoints: input.cpdPoints ?? null,
        coPresenters: coPresenterDirectory.map((member) => {
          if (!member) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Choose every co-presenter from a valid Paeds Resus account.",
            });
          }
          return {
            userId: member.userId,
            staffName: member.staffName,
            staffEmail: member.staffEmail,
            staffRole: member.staffRole,
            cadre: member.cadre,
            department: member.department,
            isInstitutionMember: member.isInstitutionMember,
          };
        }),
      });
      return { success: true as const, eventId };
    }),

  listSessionPeople: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        eventId: z.number().int().positive().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await assertLearningSessionAccess(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      const eventRows = await db
        .select({
          id: cpdEvents.id,
          name: cpdEvents.name,
          eventDate: cpdEvents.eventDate,
          audienceScope: cpdEvents.audienceScope,
          audienceLabel: cpdEvents.audienceLabel,
          facilityDepartmentId: cpdEvents.facilityDepartmentId,
          presenterName: cpdEvents.presenterName,
          presenterUserId: cpdEvents.presenterUserId,
        })
        .from(cpdEvents)
        .where(
          and(
            eq(cpdEvents.institutionalAccountId, input.institutionId),
            input.eventId ? eq(cpdEvents.id, input.eventId) : sql`1=1`
          )
        )
        .orderBy(desc(cpdEvents.id));
      const visibleEvents = access.departmentIds
        ? eventRows.filter(
            event =>
              event.facilityDepartmentId == null ||
              access.departmentIds?.includes(event.facilityDepartmentId)
          )
        : eventRows;
      const visibleEventIds = new Set(visibleEvents.map(event => event.id));
      const presenterRows = await db
        .select()
        .from(cpdEventCoPresenters)
        .where(
          and(
            eq(
              cpdEventCoPresenters.institutionalAccountId,
              input.institutionId
            ),
            input.eventId
              ? eq(cpdEventCoPresenters.cpdEventId, input.eventId)
              : sql`1=1`
          )
        )
        .orderBy(asc(cpdEventCoPresenters.id));
      return visibleEvents.map(event => ({
        ...event,
        coPresenters: presenterRows.filter(
          presenter =>
            visibleEventIds.has(presenter.cpdEventId) &&
            presenter.cpdEventId === event.id
        ),
      }));
    }),

  addCoPresenter: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        eventId: z.number().int().positive(),
        userId: z.number().int().positive(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await assertInstitutionProductCapability(
        db,
        input.institutionId,
        "cpd_portal",
        "cpd.sessions.operate"
      );
      const access = await assertLearningSessionAccess(
        db,
        ctx.user,
        input.institutionId,
        ["cpd_coordinator", "cpd_education_coordinator"]
      );
      const [event] = await db
        .select({ facilityDepartmentId: cpdEvents.facilityDepartmentId })
        .from(cpdEvents)
        .where(
          and(
            eq(cpdEvents.id, input.eventId),
            eq(cpdEvents.institutionalAccountId, input.institutionId)
          )
        )
        .limit(1);
      if (!event)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "CPD session not found.",
        });
      assertCoordinatorDepartment(access, event.facilityDepartmentId);
      const members = await loadInstitutionMemberDirectory(
        db,
        input.institutionId,
        access,
        access.departmentIds ? event.facilityDepartmentId ?? undefined : undefined
      );
      const member = members.find(candidate => candidate.userId === input.userId);
      if (!member && access.departmentIds !== null) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Department-scoped coordinators can assign presenters only from their department member directory.",
        });
      }
      const presenter = member
        ? { ...member, isInstitutionMember: true }
        : await resolvePlatformPresenter(db, input.userId);
      if (!presenter) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose the co-presenter from a valid Paeds Resus account.",
        });
      }
      await db.insert(cpdEventCoPresenters).values({
        cpdEventId: input.eventId,
        institutionalAccountId: input.institutionId,
        userId: presenter.userId,
        participantType: presenter.isInstitutionMember ? "institution_member" : "guest",
        fullName: presenter.staffName,
        email: presenter.staffEmail || null,
        cadre: presenter.cadre ?? presenter.staffRole,
        department: presenter.department,
        addedByUserId: ctx.user.id,
      });
      await db.insert(cpdEventAuditEvents).values({
        institutionalAccountId: input.institutionId,
        cpdEventId: input.eventId,
        action: "presenter_changed",
        previousStatus: null,
        nextStatus: null,
        reason: `Co-presenter added: ${presenter.staffName}`,
        changedFields: JSON.stringify(["coPresenters"]),
        actorUserId: ctx.user.id,
      });
      return { success: true as const };
    }),

  removeCoPresenter: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        coPresenterId: z.number().int().positive(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await assertInstitutionProductCapability(
        db,
        input.institutionId,
        "cpd_portal",
        "cpd.sessions.operate"
      );
      const access = await assertLearningSessionAccess(
        db,
        ctx.user,
        input.institutionId,
        ["cpd_coordinator", "cpd_education_coordinator"]
      );
      const [row] = await db
        .select({
          eventId: cpdEventCoPresenters.cpdEventId,
          facilityDepartmentId: cpdEvents.facilityDepartmentId,
        })
        .from(cpdEventCoPresenters)
        .innerJoin(cpdEvents, eq(cpdEvents.id, cpdEventCoPresenters.cpdEventId))
        .where(
          and(
            eq(cpdEventCoPresenters.id, input.coPresenterId),
            eq(cpdEventCoPresenters.institutionalAccountId, input.institutionId)
          )
        )
        .limit(1);
      if (!row)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Co-presenter not found.",
        });
      assertCoordinatorDepartment(access, row.facilityDepartmentId);
      await db
        .delete(cpdEventCoPresenters)
        .where(
          and(
            eq(cpdEventCoPresenters.id, input.coPresenterId),
            eq(cpdEventCoPresenters.institutionalAccountId, input.institutionId)
          )
        );
      await db.insert(cpdEventAuditEvents).values({
        institutionalAccountId: input.institutionId,
        cpdEventId: row.eventId,
        action: "presenter_changed",
        previousStatus: null,
        nextStatus: null,
        reason: "Co-presenter removed",
        changedFields: JSON.stringify(["coPresenters"]),
        actorUserId: ctx.user.id,
      });
      return { success: true as const };
    }),

  listTargets: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        periodType: z.enum(periodTypes).optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await assertLearningAccess(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      const period = input.periodType
        ? periodFor({ periodType: input.periodType })
        : null;
      const predicates = [
        eq(
          institutionLearningTargets.institutionalAccountId,
          input.institutionId
        ),
        eq(institutionLearningTargets.status, "active"),
      ];
      if (period)
        predicates.push(
          lte(
            institutionLearningTargets.periodStart,
            dateOnlyAsDate(period.periodEnd)
          ),
          gte(
            institutionLearningTargets.periodEnd,
            dateOnlyAsDate(period.periodStart)
          )
        );
      const rows = await db
        .select()
        .from(institutionLearningTargets)
        .where(and(...predicates))
        .orderBy(
          desc(institutionLearningTargets.periodStart),
          asc(institutionLearningTargets.id)
        );
      if (!access.departmentIds) return rows;
      const scopedUserIds = new Set(
        (await loadInstitutionMemberDirectory(db, input.institutionId, access))
          .map(member => member.userId)
      );
      return rows.filter(
        row =>
          row.targetScope === "facility" ||
          (row.departmentId != null &&
            access.departmentIds?.includes(row.departmentId)) ||
          (row.userId != null && scopedUserIds.has(row.userId))
      );
    }),

  saveTarget: protectedProcedure
    .input(targetInput)
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await assertInstitutionOnly(db, ctx.user, input.institutionId);
      if (input.periodEnd < input.periodStart)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Target period end must be on or after its start.",
        });
      if (
        input.targetScope === "facility" &&
        (input.departmentId != null || input.userId != null)
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Facility targets cannot include a department or individual.",
        });
      if (
        input.targetScope === "department" &&
        (input.departmentId == null || input.userId != null)
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Department targets require exactly one department.",
        });
      if (
        input.targetScope === "individual" &&
        (input.userId == null || input.departmentId != null)
      )
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Individual targets require exactly one staff account.",
        });
      if (input.metricKey === "course_phase_completion" && !input.coursePhase)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose a course phase for course-phase targets.",
        });

      if (input.targetScope === "individual") {
        const member = (await loadInstitutionMemberDirectory(db, input.institutionId, { departmentIds: null }))
          .find(candidate => candidate.userId === input.userId);
        if (!member) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Choose the individual target from the active institution-member directory.",
          });
        }
      }

      const activeTargets = await db
        .select()
        .from(institutionLearningTargets)
        .where(and(
          eq(institutionLearningTargets.institutionalAccountId, input.institutionId),
          eq(institutionLearningTargets.status, "active")
        ));
      const sameTarget = activeTargets.find(target =>
        target.targetScope === input.targetScope &&
        (target.departmentId ?? null) === (input.departmentId ?? null) &&
        (target.userId ?? null) === (input.userId ?? null) &&
        target.metricKey === input.metricKey &&
        target.periodType === input.periodType &&
        target.periodStart.getTime() === dateOnlyAsDate(input.periodStart).getTime() &&
        target.periodEnd.getTime() === dateOnlyAsDate(input.periodEnd).getTime() &&
        (target.courseProgramType ?? null) === (input.courseProgramType ?? null) &&
        (target.coursePhase ?? null) === (input.coursePhase ?? null)
      );
      if (sameTarget && String(sameTarget.targetValue) === String(input.targetValue)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "An identical active target already exists for this scope and period.",
        });
      }

      let revisionNumber = 1;
      let supersedesTargetId: number | null = null;
      if (sameTarget) {
        revisionNumber = sameTarget.revisionNumber + 1;
        supersedesTargetId = sameTarget.id;
        await db
          .update(institutionLearningTargets)
          .set({
            status: "superseded",
            updatedAt: new Date(),
            archivedAt: new Date(),
            archivedByUserId: ctx.user.id,
            revisionReason: input.revisionReason ?? "Target revised",
          })
          .where(eq(institutionLearningTargets.id, sameTarget.id));
        await db.insert(institutionLearningTargetEvents).values({
          institutionalAccountId: input.institutionId,
          targetId: sameTarget.id,
          action: "superseded",
          previousStatus: "active",
          nextStatus: "superseded",
          reason: input.revisionReason ?? "Target revised",
          actorUserId: ctx.user.id,
        });
      }

      const result = await db.insert(institutionLearningTargets).values({
        institutionalAccountId: input.institutionId,
        targetScope: input.targetScope,
        departmentId: input.departmentId ?? null,
        userId: input.userId ?? null,
        metricKey: input.metricKey,
        periodType: input.periodType,
        periodStart: dateOnlyAsDate(input.periodStart),
        periodEnd: dateOnlyAsDate(input.periodEnd),
        targetValue: String(input.targetValue),
        courseProgramType: input.courseProgramType ?? null,
        coursePhase: input.coursePhase ?? null,
        revisionNumber,
        supersedesTargetId,
        revisionReason: input.revisionReason ?? null,
        createdByUserId: ctx.user.id,
        status: "active",
      });
      const targetId = Number((result as unknown as { insertId: number }).insertId);
      await db.insert(institutionLearningTargetEvents).values({
        institutionalAccountId: input.institutionId,
        targetId,
        action: sameTarget ? "revised" : "created",
        previousStatus: sameTarget ? "superseded" : null,
        nextStatus: "active",
        reason: input.revisionReason ?? (sameTarget ? "Target revised" : "Target created"),
        actorUserId: ctx.user.id,
      });
      return { success: true as const, targetId, revised: Boolean(sameTarget) };
    }),

  archiveTarget: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        targetId: z.number().int().positive(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const db = await requireDb();
      await assertInstitutionOnly(db, ctx.user, input.institutionId);
      const [target] = await db
        .select({
          id: institutionLearningTargets.id,
          status: institutionLearningTargets.status,
        })
        .from(institutionLearningTargets)
        .where(and(
          eq(institutionLearningTargets.id, input.targetId),
          eq(institutionLearningTargets.institutionalAccountId, input.institutionId)
        ))
        .limit(1);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Learning target not found." });
      }
      if (target.status === "archived") {
        return { success: true as const, alreadyArchived: true as const };
      }
      await db
        .update(institutionLearningTargets)
        .set({
          status: "archived",
          updatedAt: new Date(),
          archivedAt: new Date(),
          archivedByUserId: ctx.user.id,
        })
        .where(eq(institutionLearningTargets.id, input.targetId));
      await db.insert(institutionLearningTargetEvents).values({
        institutionalAccountId: input.institutionId,
        targetId: input.targetId,
        action: "archived",
        previousStatus: target.status,
        nextStatus: "archived",
        reason: "Target archived by institution administrator",
        actorUserId: ctx.user.id,
      });
      return { success: true as const, alreadyArchived: false as const };
    }),

  getDashboard: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        periodType: z.enum(periodTypes).default("quarterly"),
        periodStart: z.string().optional(),
        periodEnd: z.string().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await assertLearningAccess(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      return loadInstitutionLearningDashboard(
        db,
        input.institutionId,
        input,
        access.departmentIds
      );
    }),

  getShareableReport: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        periodType: z.enum(periodTypes).default("quarterly"),
        periodStart: z.string().optional(),
        periodEnd: z.string().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await requireDb();
      const access = await assertLearningAccess(
        db,
        ctx.user,
        input.institutionId,
        [
          "cpd_coordinator",
          "cpd_education_coordinator",
          "cpd_reviewer",
          "cpd_reporter",
          "cpd_viewer",
        ],
        { allowDepartmentHead: true }
      );
      const dashboard = await loadInstitutionLearningDashboard(
        db,
        input.institutionId,
        input,
        access.departmentIds
      );
      return { ...dashboard, csv: buildLearningReportCsv(dashboard) };
    }),
});
