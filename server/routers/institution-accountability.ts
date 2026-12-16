import { insertIdOf } from "../lib/insert-id";
import { describeMyRoles, resolveInstitutionScope } from "../lib/institution-scope";
import { randomUUID } from "crypto";
import { courseCodeFor, courseLabel, findCourse } from "../../shared/life-support-courses";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, inArray, isNotNull, isNull, like, ne, notInArray, or, sql } from "drizzle-orm";
import { INTERN_DESIGNATIONS } from "../lib/intern-placements";
import { alias } from "drizzle-orm/mysql-core";
import { z } from "zod";
import { ahaExpiryFromIssue, isAhaCredentialType } from "../../shared/aha-ecard";
import {
  cpdEvents,
  facilityDepartments,
  institutionDepartmentHeadEvents,
  institutionDepartmentHeads,
  institutionDepartmentResponseCoordinators,
  institutionHospitalCovers,
  institutionEducationCoordinators,
  institutionalAccounts,
  institutionAccountScopes,
  institutionProductSubscriptions,
  institutionProductRoles,
  institutionalProducts,
  institutionalStaffMembers,
  institutionMemberships,
  inAppNotifications,
  professionalCredentialEmailDeliveries,
  professionalCredentials,
  users,
} from "../../drizzle/schema";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  assertInstitutionAccess, assertInstitutionScopedAccess,
  getAdministeredInstitutionIds,
  isInstitutionAdmin,
  type AppDb,
} from "../lib/institution-access";
import { assertInstitutionAccountScope } from "../lib/institution-account-scopes";
import { assertCanManageDepartmentHead } from "../lib/institution-role-authority";
import { notifyAppointerOfRoleResponse } from "../lib/role-response-notice";
import { memberWorkspacePath } from "../../shared/member-workspace-link";
import { isMissingTableError } from "../lib/is-missing-db-table";
import { evaluateClinicalLicenceRows } from "../lib/professional-credential-safety";
import { expiredCredentialBlocksVerification } from "../lib/licence-facts";
import { isRegisteredRnProfile } from "../lib/iers-provider-eligibility";
import { loadInstitutionLearningDashboard } from "../lib/institution-learning-dashboard";
import { storageGet, storagePut } from "../storage";
import { sendEmail } from "../email-service";
import {
  syncDerivedCredentialsForUser,
  syncDerivedCredentialsForUsers,
} from "../services/professional-credentials.service";

const EXTERNAL_CREDENTIAL_TYPES = [
  "regulatory_license",
  "external_aha_bls",
  "external_aha_acls",
  "external_aha_pals",
  "external_aha_nrp",
  "external_aha_other",
] as const;

type ExternalCredentialType = (typeof EXTERNAL_CREDENTIAL_TYPES)[number];

const LIFE_SUPPORT_TYPES = [
  "paeds_resus_bls_cognitive",
  "paeds_resus_bls_simulation",
  "paeds_resus_bls_provider",
  "external_aha_bls",
  "external_aha_acls",
  "external_aha_pals",
  "external_aha_nrp",
  "external_aha_other",
] as const;

const ACCOUNTABILITY_REVIEWER_ROLES = [
  "iers_chair",
  "iers_deputy_chair",
  "iers_coordinator",
  "iers_reviewer",
  "iers_governance",
] as const;

const LICENSED_PROVIDER_TYPES = new Set([
  "nurse",
  "doctor",
  "pharmacist",
  "paramedic",
  "lab_tech",
  "respiratory_therapist",
  "midwife",
]);

const pendingCredentialProjectionRefreshes = new Map<number, Promise<void>>();

function scheduleCredentialProjectionRefresh(
  db: AppDb,
  userIds: number[],
): void {
  const uniqueUserIds = Array.from(new Set(userIds));
  const refreshIds = uniqueUserIds.filter(
    userId => !pendingCredentialProjectionRefreshes.has(userId),
  );
  if (!refreshIds.length) return;
  const refresh = Promise.resolve()
    .then(() => syncDerivedCredentialsForUsers(db, refreshIds))
    .then(() => undefined)
    .catch(error => {
      console.warn("[credential-projection] background refresh failed", error);
    })
    .finally(() => {
      for (const userId of refreshIds) {
        pendingCredentialProjectionRefreshes.delete(userId);
      }
    });
  for (const userId of refreshIds) {
    pendingCredentialProjectionRefreshes.set(userId, refresh);
  }
}

function requireDb(): Promise<AppDb> {
  return getDb().then(db => {
    if (!db)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Database connection failed.",
      });
    return db;
  });
}

function isDuplicateKeyError(error: unknown): boolean {
  const candidate = error as { code?: string; errno?: number; message?: string };
  return candidate?.code === "ER_DUP_ENTRY"
    || candidate?.errno === 1062
    || candidate?.message?.toLowerCase().includes("duplicate entry") === true;
}

function parseDateOnly(
  value: string | null | undefined,
  label: string
): Date | null {
  if (value == null || value === "") return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `${label} must use YYYY-MM-DD.`,
    });
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `${label} is not a valid date.`,
    });
  }
  return date;
}

function credentialDisplayStatus(credential: {
  status: string;
  expiresAt: Date | null;
}):
  | "current"
  | "expiring"
  | "expired"
  | "pending"
  | "rejected"
  | "revoked"
  | "superseded" {
  if (credential.status !== "verified") return credential.status as any;
  if (!credential.expiresAt) return "current";
  const now = Date.now();
  const expiry = credential.expiresAt.getTime();
  if (expiry <= now) return "expired";
  if (expiry <= now + 90 * 24 * 60 * 60 * 1000) return "expiring";
  return "current";
}

function credentialSourceLabel(
  sourceType: string,
  credentialType: string
): string {
  if (sourceType === "paeds_resus") return "Paeds Resus Learning Portal";
  if (sourceType === "external_aha") {
    const course = credentialType.replace("external_aha_", "").toUpperCase();
    return `External AHA ${course}`;
  }
  if (credentialType === "regulatory_license") return "Regulatory licence";
  return "Imported credential";
}

function credentialCourseCode(type: string, code: string | null) {
  return courseCodeFor(type, code);
}

function credentialProjection(
  credential: typeof professionalCredentials.$inferSelect
) {
  return {
    id: credential.id,
    credentialType: credential.credentialType,
    sourceType: credential.sourceType,
    sourceLabel: credential.sourceType === "external_aha"
      ? `External ${courseLabel(credential.credentialType, credential.courseCode, credential.courseName)}`
      : credentialSourceLabel(credential.sourceType, credential.credentialType),
    courseCode: credentialCourseCode(credential.credentialType, credential.courseCode),
    issuer: credential.issuer,
    jurisdiction: credential.jurisdiction,
    cadre: credential.cadre,
    credentialNumber: credential.credentialNumber,
    issuedAt: credential.issuedAt,
    expiresAt: credential.expiresAt,
    status: credential.status,
    displayStatus: credentialDisplayStatus(credential),
    evidenceUploaded: credential.evidenceKey != null,
    verifiedAt: credential.verifiedAt,
    reviewReason: credential.reviewReason,
    createdAt: credential.createdAt,
  };
}

function latestCredential(
  rows: Array<typeof professionalCredentials.$inferSelect>,
  predicate: (row: typeof professionalCredentials.$inferSelect) => boolean
) {
  return (
    rows
      .filter(predicate)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0] ?? null
  );
}

import { isNursingDivisionAdministrator } from "../lib/nursing-division";
import { activeDeputyHead, clearHeadAwayValues, endDeputyWithHeadValues } from "../lib/department-head-deputy";
import { formatAwayDate, headAwayState, validateHeadAway } from "../../shared/head-away";
import { nairobiToday } from "../../shared/duty-rota";

export async function getCredentialAccess(
  db: AppDb,
  user: any,
  institutionId: number
) {
  if (
    user.role === "admin" ||
    (await isInstitutionAdmin(db, user.id, institutionId))
  ) {
    return {
      role: "institution_admin" as const,
      departmentIds: null as number[] | null,
      canViewIndividuals: true,
      canViewEvidence: true,
    };
  }

  try {
    await assertInstitutionAccountScope(db, user, institutionId, [
      "credential_manager",
    ]);
    return {
      role: "credential_manager" as const,
      departmentIds: null as number[] | null,
      canViewIndividuals: true,
      canViewEvidence: true,
    };
  } catch (error) {
    if (
      !(error instanceof TRPCError) ||
      !["FORBIDDEN", "PRECONDITION_FAILED"].includes(error.code)
    )
      throw error;
  }

  if (await isNursingDivisionAdministrator(db, user.id, institutionId)) {
    return {
      role: "credential_manager" as const,
      departmentIds: null as number[] | null,
      canViewIndividuals: true,
      canViewEvidence: true,
    };
  }

  let headRows: Array<{ departmentId: number }> = [];
  try {
    headRows = await db
      .select({ departmentId: institutionDepartmentHeads.departmentId })
      .from(institutionDepartmentHeads)
      .where(
        and(
          eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
          or(
            and(
              eq(institutionDepartmentHeads.userId, user.id),
              eq(institutionDepartmentHeads.assignmentStatus, "active")
            ),
            activeDeputyHead(user.id)
          )
        )
      );
  } catch (error) {
    if (!isMissingTableError(error, "institutionDepartmentHeads")) throw error;
  }
  if (headRows.length) {
    return {
      role: "department_head" as const,
      departmentIds: headRows.map(row => row.departmentId),
      canViewIndividuals: true,
      canViewEvidence: true,
    };
  }

  const educationRows = await db
    .select({ departmentId: institutionEducationCoordinators.departmentId })
    .from(institutionEducationCoordinators)
    .where(
      and(
        eq(
          institutionEducationCoordinators.institutionalAccountId,
          institutionId
        ),
        or(
          and(
            eq(institutionEducationCoordinators.userId, user.id),
            eq(institutionEducationCoordinators.assignmentStatus, "active")
          ),
          and(
            eq(institutionEducationCoordinators.deputyUserId, user.id),
            eq(institutionEducationCoordinators.deputyAssignmentStatus, "active")
          )
        )
      )
    );
  if (educationRows.length) {
    return {
      role: "education_coordinator" as const,
      departmentIds: educationRows.map(row => row.departmentId),
      canViewIndividuals: true,
      canViewEvidence: false,
    };
  }

  throw new TRPCError({
    code: "FORBIDDEN",
    message:
      "You do not have credential or departmental accountability access for this institution.",
  });
}

/** "Male Surgical at Consolata Hospital Mathari", for notices that otherwise showed a bare department number. */
async function departmentPlace(db: AppDb, institutionId: number, departmentId: number): Promise<string> {
  const [row] = await db
    .select({ department: facilityDepartments.departmentName, hospital: institutionalAccounts.companyName })
    .from(facilityDepartments)
    .leftJoin(institutionalAccounts, eq(institutionalAccounts.id, facilityDepartments.institutionId))
    .where(and(eq(facilityDepartments.id, departmentId), eq(facilityDepartments.institutionId, institutionId)))
    .limit(1);
  const department = row?.department?.trim() || "your department";
  return row?.hospital?.trim() ? `${department} at ${row.hospital.trim()}` : department;
}

/** Tells someone that a Departmental Head or Deputy role they held has ended. Best effort. */
async function notifyHeadRoleEnded(
  db: AppDb,
  input: { userId: number; institutionId: number; departmentId: number; assignmentId: number; deputy: boolean; reason: string },
) {
  try {
    const place = await departmentPlace(db, input.institutionId, input.departmentId);
    const role = input.deputy ? "Deputy Departmental Head" : "Departmental Head";
    await db.insert(inAppNotifications).values({
      userId: input.userId,
      type: "institution_role_assignment",
      domain: "role",
      severity: "info",
      requiresAction: false,
      title: `Your ${role} role has ended`,
      body: `Your ${role} role for ${place} has ended. ${input.reason}`.slice(0, 1000),
      actionUrl: "/my-shift?tab=team",
      relatedId: input.assignmentId,
      dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: input.departmentId, roleKey: input.deputy ? "deputy_department_head" : "department_head", assignmentId: input.assignmentId, action: "role_ended" }),
      dedupeKey: `institution-role:${input.deputy ? "deputy-department-head" : "department-head"}-ended:${input.assignmentId}:${input.userId}:${Date.now()}`,
      read: false,
    });
  } catch (error) {
    console.error("[department-head] could not send the role-ended notice", error);
  }
}

function activeAssignmentKey(
  institutionId: number,
  departmentId: number
): string {
  return `${institutionId}:${departmentId}`;
}

export const institutionAccountabilityRouter = router({
  /** Platform-admin queue and recent decision history for professional evidence. */
  listCredentialReviewQueue: adminProcedure
    .input(z.object({
      search: z.string().trim().max(120).optional(),
      status: z.enum(["pending", "verified", "rejected", "revoked", "all"]).default("pending"),
      limit: z.number().int().min(1).max(200).default(100),
    }))
    .query(async ({ input }) => {
      const db = await requireDb();
      const search = input.search ? `%${input.search}%` : undefined;
      const statusFilter = input.status === "all" ? undefined : eq(professionalCredentials.status, input.status);
      const rows = await db
        .select({
          credential: professionalCredentials,
          userName: users.name,
          userEmail: users.email,
          institutionId: institutionalAccounts.id,
          institutionName: institutionalAccounts.companyName,
          departmentId: institutionalStaffMembers.facilityDepartmentId,
        })
        .from(professionalCredentials)
        .innerJoin(users, eq(users.id, professionalCredentials.userId))
        .leftJoin(institutionalStaffMembers, and(
          eq(institutionalStaffMembers.userId, professionalCredentials.userId),
          isNull(institutionalStaffMembers.removedAt),
        ))
        .leftJoin(institutionalAccounts, eq(institutionalAccounts.id, institutionalStaffMembers.institutionalAccountId))
        .where(and(
          statusFilter,
          search ? or(like(users.name, search), like(users.email, search), like(professionalCredentials.issuer, search), like(professionalCredentials.credentialNumber, search)) : undefined,
        ))
        .orderBy(input.status === "pending" ? asc(professionalCredentials.createdAt) : desc(professionalCredentials.updatedAt))
        .limit(input.limit);
      // A provider linked to several institutions appears once per link; show each credential once.
      const seen = new Set<number>();
      const unique = rows.filter(row => (seen.has(row.credential.id) ? false : (seen.add(row.credential.id), true)));
      return unique.map(row => ({
        id: row.credential.id,
        userId: row.credential.userId,
        userName: row.userName,
        userEmail: row.userEmail,
        institutionId: row.institutionId,
        institutionName: row.institutionName,
        departmentId: row.departmentId,
        credentialType: row.credential.credentialType,
        sourceType: row.credential.sourceType,
        issuer: row.credential.issuer,
        jurisdiction: row.credential.jurisdiction,
        cadre: row.credential.cadre,
        credentialNumber: row.credential.credentialNumber,
        issuedAt: row.credential.issuedAt,
        expiresAt: row.credential.expiresAt,
        status: row.credential.status,
        evidenceUploaded: row.credential.evidenceKey != null,
        verifiedAt: row.credential.verifiedAt,
        verifiedByUserId: row.credential.verifiedByUserId,
        reviewReason: row.credential.reviewReason,
        createdAt: row.credential.createdAt,
      }));
    }),

  /** Institution-level reviewers (administrator, credential manager, or a department head for their own department): the same queue, limited to this institution's staff. */
  listInstitutionCredentialQueue: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      search: z.string().trim().max(120).optional(),
      status: z.enum(["pending", "verified", "rejected", "revoked", "all"]).default("pending"),
      limit: z.number().int().min(1).max(200).default(100),
    }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getCredentialAccess(db, ctx.user, input.institutionId);
      if (!access.canViewEvidence) throw new TRPCError({ code: "FORBIDDEN", message: "Reviewing credentials needs an institution administrator, credential manager, or authorised Departmental Head." });
      const search = input.search ? `%${input.search}%` : undefined;
      const rows = await db
        .select({
          credential: professionalCredentials,
          userName: users.name,
          userEmail: users.email,
          institutionName: institutionalAccounts.companyName,
          departmentId: institutionalStaffMembers.facilityDepartmentId,
        })
        .from(institutionalStaffMembers)
        .innerJoin(professionalCredentials, eq(professionalCredentials.userId, institutionalStaffMembers.userId))
        .innerJoin(users, eq(users.id, professionalCredentials.userId))
        .innerJoin(institutionalAccounts, eq(institutionalAccounts.id, institutionalStaffMembers.institutionalAccountId))
        .where(and(
          eq(institutionalStaffMembers.institutionalAccountId, input.institutionId),
          isNull(institutionalStaffMembers.removedAt),
          input.status === "all" ? undefined : eq(professionalCredentials.status, input.status),
          access.departmentIds ? inArray(institutionalStaffMembers.facilityDepartmentId, access.departmentIds) : undefined,
          search ? or(like(users.name, search), like(users.email, search), like(professionalCredentials.credentialNumber, search)) : undefined,
        ))
        .orderBy(input.status === "pending" ? asc(professionalCredentials.createdAt) : desc(professionalCredentials.updatedAt))
        .limit(input.limit);
      const seen = new Set<number>();
      return rows.filter(r => (seen.has(r.credential.id) ? false : (seen.add(r.credential.id), true))).map(row => ({
        id: row.credential.id, userId: row.credential.userId, userName: row.userName, userEmail: row.userEmail,
        institutionId: input.institutionId as number | null, institutionName: row.institutionName as string | null, departmentId: row.departmentId,
        credentialType: row.credential.credentialType, sourceType: row.credential.sourceType, issuer: row.credential.issuer, jurisdiction: row.credential.jurisdiction,
        cadre: row.credential.cadre, credentialNumber: row.credential.credentialNumber, issuedAt: row.credential.issuedAt, expiresAt: row.credential.expiresAt,
        status: row.credential.status, evidenceUploaded: row.credential.evidenceKey != null, verifiedAt: row.credential.verifiedAt,
        verifiedByUserId: row.credential.verifiedByUserId, reviewReason: row.credential.reviewReason, createdAt: row.credential.createdAt,
      }));
    }),


  /**
   * Departmental role board for the people who appoint inside a department: an accepted
   * Departmental Head or Deputy (and Nursing Division administrators, who act on every
   * nursing department). Returns the appointments in each department, whether they are
   * pending acceptance, and the linked staff who can be appointed. Institution
   * administrators use the full Role register in Administration instead.
   */
  getMyDepartmentRoleBoard: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionScopedAccess(db, ctx.user, input.institutionId);
      const admin = ctx.user.role === "admin" || (await isInstitutionAdmin(db, ctx.user.id, input.institutionId));
      const division = admin ? false : await isNursingDivisionAdministrator(db, ctx.user.id, input.institutionId);
      const headRows = await db
        .select({ departmentId: institutionDepartmentHeads.departmentId })
        .from(institutionDepartmentHeads)
        .where(and(
          eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
          or(
            and(eq(institutionDepartmentHeads.userId, ctx.user.id), eq(institutionDepartmentHeads.assignmentStatus, "active")),
            activeDeputyHead(ctx.user.id),
          ),
        ));
      const headIds = new Set(headRows.map(row => row.departmentId));
      if (!admin && !division && headIds.size === 0) {
        return { canManage: false as const, departments: [] as never[] };
      }
      const departmentRows = await db
        .select({ id: facilityDepartments.id, name: facilityDepartments.departmentName, iersReady: facilityDepartments.requiresPole })
        .from(facilityDepartments)
        .where(and(
          eq(facilityDepartments.institutionId, input.institutionId),
          eq(facilityDepartments.isActive, true),
          admin || division ? sql`1=1` : inArray(facilityDepartments.id, Array.from(headIds)),
        ))
        .orderBy(asc(facilityDepartments.departmentName));
      if (!departmentRows.length) return { canManage: true as const, today: nairobiToday(), departments: [] as never[] };
      // The workspace narrows this board: a Head working as Head sees their own department, not every department's team.
      const lensScope = await resolveInstitutionScope(db, ctx.user, input.institutionId);
      if (lensScope.kind === "chair" || lensScope.kind === "none") return { canManage: false as const, departments: [] as never[] };
      if (lensScope.kind === "department" && lensScope.departmentIds) {
        const keep = new Set(lensScope.departmentIds);
        for (let index = departmentRows.length - 1; index >= 0; index--) if (!keep.has(departmentRows[index].id)) departmentRows.splice(index, 1);
        if (!departmentRows.length) return { canManage: true as const, today: nairobiToday(), departments: [] as never[] };
      }
      const departmentIds = departmentRows.map(row => row.id);

      const [headBoardRows, ercoRows, cpdRows, staffRows] = await Promise.all([
        db.select({
          id: institutionDepartmentHeads.id,
          departmentId: institutionDepartmentHeads.departmentId,
          userId: institutionDepartmentHeads.userId,
          assignmentStatus: institutionDepartmentHeads.assignmentStatus,
          deputyUserId: institutionDepartmentHeads.deputyUserId,
          deputyAssignmentStatus: institutionDepartmentHeads.deputyAssignmentStatus,
          headAwayFrom: institutionDepartmentHeads.headAwayFrom,
          headAwayUntil: institutionDepartmentHeads.headAwayUntil,
          headAwayNote: institutionDepartmentHeads.headAwayNote,
        }).from(institutionDepartmentHeads).where(and(
          eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
          inArray(institutionDepartmentHeads.departmentId, departmentIds),
          inArray(institutionDepartmentHeads.assignmentStatus, ["active", "pending_acceptance"]),
        )).orderBy(desc(institutionDepartmentHeads.id)),
        db.select().from(institutionDepartmentResponseCoordinators).where(and(
          eq(institutionDepartmentResponseCoordinators.institutionId, input.institutionId),
          inArray(institutionDepartmentResponseCoordinators.departmentId, departmentIds),
          ne(institutionDepartmentResponseCoordinators.assignmentStatus, "ended"),
        )),
        db.select().from(institutionEducationCoordinators).where(and(
          eq(institutionEducationCoordinators.institutionalAccountId, input.institutionId),
          inArray(institutionEducationCoordinators.departmentId, departmentIds),
          ne(institutionEducationCoordinators.assignmentStatus, "ended"),
        )),
        db
          .select({
            userId: institutionalStaffMembers.userId,
            name: institutionalStaffMembers.staffName,
            email: institutionalStaffMembers.staffEmail,
            role: institutionalStaffMembers.staffRole,
            facilityDepartmentId: institutionalStaffMembers.facilityDepartmentId,
          })
          .from(institutionalStaffMembers)
          .where(and(
            eq(institutionalStaffMembers.institutionalAccountId, input.institutionId),
            isNull(institutionalStaffMembers.removedAt),
            isNotNull(institutionalStaffMembers.userId),
            or(isNull(institutionalStaffMembers.designation), notInArray(institutionalStaffMembers.designation, [...INTERN_DESIGNATIONS])),
            inArray(institutionalStaffMembers.facilityDepartmentId, departmentIds),
          ))
          .orderBy(asc(institutionalStaffMembers.staffName)),
      ]);
      const userIds = Array.from(new Set([
        ...headBoardRows.flatMap(row => [row.userId, row.deputyUserId]),
        ...ercoRows.flatMap(row => [row.coordinatorUserId, row.deputyUserId]),
        ...cpdRows.flatMap(row => [row.userId, row.deputyUserId]),
      ].filter((id): id is number => id != null)));
      const nameRows = userIds.length
        ? await db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(inArray(users.id, userIds))
        : [];
      const nameOf = (id: number | null) => {
        if (id == null) return null;
        const row = nameRows.find(user => user.id === id);
        return row?.name || row?.email || `Account ${id}`;
      };
      const holder = (userId: number | null, status: string | null) =>
        userId == null ? null : { userId, name: nameOf(userId) ?? "Unnamed", status: (status ?? "pending_acceptance") as "pending_acceptance" | "active" | "declined" | "ended" };
      const today = nairobiToday();
      return {
        canManage: true as const,
        today,
        departments: departmentRows.map(department => {
          const erco = ercoRows.find(row => row.departmentId === department.id);
          const cpd = cpdRows.find(row => row.departmentId === department.id);
          const head = headBoardRows.find(row => row.departmentId === department.id);
          // Only the accepted Head (or an administrator or the Nursing Division) chooses the Deputy; a Deputy does not.
          const viewerIsHead = head?.userId === ctx.user.id && head.assignmentStatus === "active";
          const awayWindow = { from: head?.headAwayFrom ?? null, until: head?.headAwayUntil ?? null };
          const awayState = head ? headAwayState(awayWindow, today) : "none";
          return {
            departmentId: department.id,
            departmentName: department.name,
            iersReady: Boolean(department.iersReady),
            head: head ? {
              assignmentId: head.id,
              primary: holder(head.userId, head.assignmentStatus),
              deputy: head.deputyAssignmentStatus === "ended" ? null : holder(head.deputyUserId, head.deputyAssignmentStatus),
              // Past periods are dropped; the Deputy is acting head only while the Head is away now.
              away: awayState === "away_now" || awayState === "upcoming"
                ? { from: awayWindow.from as string, until: awayWindow.until as string, note: head.headAwayNote ?? null, state: awayState }
                : null,
            } : null,
            canAppointDeputyHead: Boolean(head) && (admin || division || viewerIsHead),
            // The accepted Head sets their own away dates; administrators and the Nursing Division can too.
            canSetHeadAway: Boolean(head) && head?.assignmentStatus === "active" && (admin || division || viewerIsHead),
            erco: erco ? {
              assignmentId: erco.id,
              primary: holder(erco.coordinatorUserId, erco.assignmentStatus),
              deputy: erco.deputyAssignmentStatus === "ended" ? null : holder(erco.deputyUserId, erco.deputyAssignmentStatus),
            } : null,
            cpd: cpd ? {
              assignmentId: cpd.id,
              primary: holder(cpd.userId, cpd.assignmentStatus),
              deputy: cpd.deputyAssignmentStatus === "ended" ? null : holder(cpd.deputyUserId, cpd.deputyAssignmentStatus),
            } : null,
            staff: staffRows
              .filter(row => row.facilityDepartmentId === department.id && row.userId != null)
              .map(row => ({ userId: row.userId as number, name: row.name || row.email || "Unnamed", email: row.email ?? "", role: row.role ?? null })),
          };
        }),
      };
    }),

  /** Workspace entry projection: institution admins and active linked members only. */
  getMyWorkspace: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive().optional() }).optional())
    .query(async ({ ctx, input }) => {
    const db = await requireDb();
    const administeredIds = await getAdministeredInstitutionIds(
      db,
      ctx.user.id
    );
    const email = ctx.user.email?.trim().toLowerCase();
    const identity = email
      ? or(
          eq(institutionMemberships.userId, ctx.user.id),
          eq(institutionMemberships.invitedEmail, email)
        )
      : eq(institutionMemberships.userId, ctx.user.id);

    const membershipRows = await db
      .select({ institutionId: institutionalAccounts.id })
      .from(institutionMemberships)
      .innerJoin(
        institutionalAccounts,
        eq(
          institutionalAccounts.id,
          institutionMemberships.institutionalAccountId
        )
      )
      .where(
        and(eq(institutionMemberships.membershipStatus, "active"), identity)
      );
    let headRows: Array<{ institutionId: number }> = [];
    try {
      headRows = await db
        .select({
          institutionId: institutionDepartmentHeads.institutionalAccountId,
        })
        .from(institutionDepartmentHeads)
        .where(
          and(
            or(
              and(
                eq(institutionDepartmentHeads.userId, ctx.user.id),
                eq(institutionDepartmentHeads.assignmentStatus, "active")
              ),
              activeDeputyHead(ctx.user.id)
            )
          )
        );
    } catch (error) {
      if (!isMissingTableError(error, "institutionDepartmentHeads"))
        throw error;
    }
    const coordinatorRows = await db
      .select({
        institutionId: institutionEducationCoordinators.institutionalAccountId,
      })
      .from(institutionEducationCoordinators)
      .where(
        and(
          or(
            and(
              eq(institutionEducationCoordinators.userId, ctx.user.id),
              eq(institutionEducationCoordinators.assignmentStatus, "active")
            ),
            and(
              eq(institutionEducationCoordinators.deputyUserId, ctx.user.id),
              eq(institutionEducationCoordinators.deputyAssignmentStatus, "active")
            )
          )
        )
      );
    let ercoRows: Array<{ institutionId: number }> = [];
    try {
      ercoRows = await db
        .select({ institutionId: institutionDepartmentResponseCoordinators.institutionId })
        .from(institutionDepartmentResponseCoordinators)
        .where(and(
          eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"),
          or(
            eq(institutionDepartmentResponseCoordinators.coordinatorUserId, ctx.user.id),
            eq(institutionDepartmentResponseCoordinators.backupUserId, ctx.user.id),
            eq(institutionDepartmentResponseCoordinators.deputyUserId, ctx.user.id),
          ),
        ));
    } catch (error) {
      if (!isMissingTableError(error, "institutionDepartmentResponseCoordinators")) throw error;
    }
    const credentialScopeRows = await db
      .select({
        institutionId: institutionAccountScopes.institutionalAccountId,
      })
      .from(institutionAccountScopes)
      .where(
        and(
          eq(institutionAccountScopes.userId, ctx.user.id),
          eq(institutionAccountScopes.scopeKey, "credential_manager"),
          eq(institutionAccountScopes.scopeStatus, "active")
        )
      );
    const reviewerRows = await db
      .select({
        institutionId: institutionProductRoles.institutionalAccountId,
      })
      .from(institutionProductRoles)
      .innerJoin(
        institutionalProducts,
        eq(institutionalProducts.id, institutionProductRoles.productId)
      )
      .where(
        and(
          eq(institutionProductRoles.roleStatus, "active"),
          eq(institutionalProducts.productKey, "iers"),
          inArray(institutionProductRoles.roleKey, ACCOUNTABILITY_REVIEWER_ROLES),
          or(
            eq(institutionProductRoles.userId, ctx.user.id),
            email ? eq(institutionProductRoles.invitedEmail, email) : sql`1 = 0`,
          ),
        )
      );
    const accountabilityInstitutionIds = new Set([
      ...administeredIds,
      ...headRows.map(row => row.institutionId),
      ...coordinatorRows.map(row => row.institutionId),
      ...ercoRows.map(row => row.institutionId),
      ...credentialScopeRows.map(row => row.institutionId),
      ...reviewerRows.map(row => row.institutionId),
    ]);
    const institutionIds = Array.from(
      new Set([
        ...administeredIds,
        ...membershipRows.map(row => row.institutionId),
        ...headRows.map(row => row.institutionId),
        ...coordinatorRows.map(row => row.institutionId),
        ...ercoRows.map(row => row.institutionId),
      ])
    );
    if (
      input?.institutionId != null &&
      !institutionIds.includes(input.institutionId)
    ) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "You do not have access to this institution workspace.",
      });
    }
    if (!institutionIds.length)
      return {
        institution: null,
        institutions: [],
        productAccess: [],
        roleKeys: [],
        myRoles: [],
        platformAdmin: ctx.user.role === "admin",
        previewDepartments: [] as { id: number; name: string }[],
        scopeKind: "none" as const,
        isInstitutionAdmin: false,
        canViewAccountability: false,
        accountabilityInstitutionIds: [],
      };

    const institutions = await db
      .select({
        id: institutionalAccounts.id,
        companyName: institutionalAccounts.companyName,
        industry: institutionalAccounts.industry,
        status: institutionalAccounts.status,
        registrationNumber: institutionalAccounts.registrationNumber,
        contactPhone: institutionalAccounts.contactPhone,
        contactEmail: institutionalAccounts.contactEmail,
        staffCount: institutionalAccounts.staffCount,
        organizationCategory: institutionalAccounts.organizationCategory,
        facilityOwnership: institutionalAccounts.facilityOwnership,
        facilityCareLevel: institutionalAccounts.facilityCareLevel,
        facilityLocalLevel: institutionalAccounts.facilityLocalLevel,
      })
      .from(institutionalAccounts)
      .where(inArray(institutionalAccounts.id, institutionIds))
      .orderBy(asc(institutionalAccounts.companyName));

    const productRows = await db
      .select({
        institutionId: institutionProductSubscriptions.institutionalAccountId,
        productKey: institutionalProducts.productKey,
        displayName: institutionalProducts.displayName,
        subscriptionStatus: institutionProductSubscriptions.subscriptionStatus,
      })
      .from(institutionProductSubscriptions)
      .innerJoin(
        institutionalProducts,
        eq(institutionalProducts.id, institutionProductSubscriptions.productId)
      )
      .where(
        inArray(
          institutionProductSubscriptions.institutionalAccountId,
          institutionIds
        )
      );

    const activeRoleRows = await db
      .select({
        institutionalAccountId: institutionProductRoles.institutionalAccountId,
        roleKey: institutionProductRoles.roleKey,
      })
      .from(institutionProductRoles)
      .where(
        and(
          inArray(institutionProductRoles.institutionalAccountId, institutionIds),
          eq(institutionProductRoles.roleStatus, "active"),
          or(
            eq(institutionProductRoles.userId, ctx.user.id),
            email ? eq(institutionProductRoles.invitedEmail, email) : sql`1 = 0`,
          ),
        ),
      );

    const first = input?.institutionId != null
      ? institutions.find(row => row.id === input.institutionId) ?? null
      : institutions[0] ?? null;
    const mine = first ? await describeMyRoles(db, ctx.user, first.id) : null;
    const scopeKeys = mine
      ? [
          ...(mine.scope.head ? ["department_head"] : []),
          ...(mine.scope.erco ? ["department_erco"] : []),
          ...(mine.scope.cpdDepartment ? ["cpd_education_coordinator"] : []),
        ]
      : [];
    const previewDepartments = ctx.user.role === "admin" && first
      ? (await db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments).where(and(eq(facilityDepartments.institutionId, first.id), eq(facilityDepartments.isActive, true))).orderBy(asc(facilityDepartments.departmentName)))
      : [];
    return {
      myRoles: mine?.roles ?? [],
      platformAdmin: ctx.user.role === "admin",
      previewDepartments,
      scopeKind: mine?.scope.kind ?? "none",
      institution: first,
      institutions,
      productAccess: productRows,
      roleKeys: first
        ? Array.from(new Set([...activeRoleRows.filter(row => row.institutionalAccountId === first.id).flatMap(row => row.roleKey === "iers_deputy_chair" ? [row.roleKey, "iers_chair"] : row.roleKey === "cpd_deputy_coordinator" ? [row.roleKey, "cpd_coordinator"] : [row.roleKey]), ...scopeKeys]))
        : [],
      isInstitutionAdmin: first ? administeredIds.includes(first.id) : false,
      canViewAccountability: first
        ? accountabilityInstitutionIds.has(first.id)
        : false,
      canManageDepartmentRoles: first ? headRows.some(row => row.institutionId === first.id) : false,
      accountabilityInstitutionIds: Array.from(accountabilityInstitutionIds),
    };
  }),

  /** Provider-owned structured credential view. Evidence keys never leave the server. */
  getMyCredentials: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    try {
      await syncDerivedCredentialsForUser(db, ctx.user.id);
    } catch {
      // The provider still receives their stored records during a rolling migration.
    }
    let rows: Array<typeof professionalCredentials.$inferSelect> = [];
    try {
      rows = await db
        .select()
        .from(professionalCredentials)
        .where(eq(professionalCredentials.userId, ctx.user.id))
        .orderBy(desc(professionalCredentials.updatedAt));
    } catch (error) {
      if (!isMissingTableError(error, "professionalCredentials")) throw error;
    }
    return rows.map(credentialProjection);
  }),

  /** Provider submits a regulatory licence or external AHA certificate. */
  submitCredential: protectedProcedure
    .input(
      z.object({
        credentialType: z.enum(EXTERNAL_CREDENTIAL_TYPES),
        /** Life-support course from the catalogue; sets the stored credential type. */
        courseCode: z.string().trim().max(32).optional(),
        courseName: z.string().trim().max(128).optional(),
        issuer: z.string().trim().min(2).max(255),
        jurisdiction: z.string().trim().max(128).optional(),
        cadre: z.string().trim().max(128).optional(),
        credentialNumber: z.string().trim().max(255).optional(),
        issuedAt: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        expiresAt: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .optional(),
        evidenceBase64: z.string().max(7_000_000).optional(),
        evidenceFileName: z.string().trim().max(255).optional(),
        evidenceContentType: z
          .enum(["application/pdf", "image/jpeg", "image/png"])
          .optional(),
      })
    )
    .mutation(async ({ ctx, input: rawInput }) => {
      const db = await requireDb();
      const course = rawInput.courseCode ? findCourse(rawInput.courseCode) : undefined;
      if (rawInput.courseCode && !course) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a course from the list." });
      if (course?.code === "OTHER" && !rawInput.courseName?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the name of the course." });
      const resolvedInput = course ? { ...rawInput, credentialType: course.credentialType } : rawInput;
      // AHA eCards are valid for two years from the issue date: the issue date is required and the expiry (which drives reminders) is derived from it.
      if (isAhaCredentialType(resolvedInput.credentialType) && !resolvedInput.issuedAt) throw new TRPCError({ code: "BAD_REQUEST", message: "Enter the issue date shown on your AHA eCard. Your expiry date and renewal reminders are calculated from it." });
      const input = isAhaCredentialType(resolvedInput.credentialType) && resolvedInput.issuedAt ? { ...resolvedInput, expiresAt: ahaExpiryFromIssue(resolvedInput.issuedAt) } : resolvedInput;
      const [user] = await db
        .select({
          providerType: users.providerType,
          cadre: users.cadre,
          cadreOther: users.cadreOther,
        })
        .from(users)
        .where(eq(users.id, ctx.user.id))
        .limit(1);
      const activeNurseStaff = await db
        .select({ id: institutionalStaffMembers.id })
        .from(institutionalStaffMembers)
        .where(
          and(
            eq(institutionalStaffMembers.userId, ctx.user.id),
            eq(institutionalStaffMembers.staffRole, "nurse"),
            isNull(institutionalStaffMembers.removedAt),
          ),
        )
        .limit(1);
      const hasLicensedIdentity =
        Boolean(user?.providerType && LICENSED_PROVIDER_TYPES.has(user.providerType)) ||
        activeNurseStaff.length > 0 ||
        isRegisteredRnProfile({
          providerType: user?.providerType,
          cadre: user?.cadre,
          cadreOther: user?.cadreOther,
        });
      // Renewing a licence does not change the date it was first issued: reuse the one already on record unless a new one is typed.
      let effectiveIssuedAt = input.issuedAt;
      if (input.credentialType === "regulatory_license" && !effectiveIssuedAt) {
        const [prior] = await db.select({ issuedAt: professionalCredentials.issuedAt }).from(professionalCredentials)
          .where(and(eq(professionalCredentials.userId, ctx.user.id), eq(professionalCredentials.credentialType, "regulatory_license"), isNotNull(professionalCredentials.issuedAt)))
          .orderBy(asc(professionalCredentials.issuedAt)).limit(1);
        if (prior?.issuedAt) effectiveIssuedAt = prior.issuedAt.toISOString().slice(0, 10);
      }
      if (input.credentialType === "regulatory_license") {
        if (!hasLicensedIdentity) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Set your professional identity to a licensed provider or Registered Nurse before submitting a regulatory licence. Your IERP intern profile and nursing credentials are stored separately.",
          });
        }
        if (
          !input.jurisdiction ||
          !input.cadre ||
          !input.credentialNumber ||
          !effectiveIssuedAt ||
          !input.expiresAt ||
          !input.evidenceBase64 ||
          !input.evidenceFileName ||
          !input.evidenceContentType
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Licence jurisdiction, professional cadre, Licence number, first Licence issue date, Valid until, and licence evidence are required.",
          });
        }
      } else if (
        !effectiveIssuedAt ||
        !input.expiresAt ||
        !input.evidenceBase64 ||
        !input.evidenceFileName ||
        !input.evidenceContentType
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
                          "External AHA Issue date, Valid until, and certificate evidence are required.",
        });
      }
      const issuedAt = parseDateOnly(effectiveIssuedAt, "Issue date");
      const expiresAt = parseDateOnly(input.expiresAt, "Valid until");
      if (issuedAt && expiresAt && expiresAt <= issuedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Valid until must be after the Issue date.",
        });
      }
      if (issuedAt && issuedAt > new Date()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Issue date cannot be in the future.",
        });
      }

      let evidenceKey: string | undefined;
      let evidenceSizeBytes: number | undefined;
      if (
        input.evidenceBase64 &&
        input.evidenceFileName &&
        input.evidenceContentType
      ) {
        const encoded = input.evidenceBase64.replace(/^data:[^;]+;base64,/, "");
        const buffer = Buffer.from(encoded, "base64");
        if (!buffer.length || buffer.length > 5 * 1024 * 1024) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Credential evidence must be between 1 byte and 5 MB.",
          });
        }
        const stored = await storagePut(
          `professional-credentials/${ctx.user.id}/${randomUUID()}-${input.evidenceFileName.replace(/[^a-zA-Z0-9._-]/g, "_")}`,
          buffer,
          input.evidenceContentType
        );
        evidenceKey = stored.key;
        evidenceSizeBytes = buffer.length;
      }

      // Only an earlier pending submission is replaced. A verified licence stays in force until the
      // renewal is verified, so a renewal never switches a provider off duty while it waits for review.
      await db
        .update(professionalCredentials)
        .set({ status: "superseded", updatedAt: new Date() })
        .where(
          and(
            eq(professionalCredentials.userId, ctx.user.id),
            eq(professionalCredentials.credentialType, input.credentialType),
            course ? eq(professionalCredentials.courseCode, course.code) : undefined,
            eq(professionalCredentials.status, "pending")
          )
        );

      const result = await db.insert(professionalCredentials).values({
        userId: ctx.user.id,
        credentialType: input.credentialType,
        sourceType:
          input.credentialType === "regulatory_license"
            ? "regulatory"
            : "external_aha",
        issuer: input.issuer,
        jurisdiction: input.jurisdiction?.trim() || null,
          cadre: input.cadre?.trim() || user?.providerType || (activeNurseStaff.length > 0 ? "nurse" : user?.cadre) || null,
        credentialNumber: input.credentialNumber?.trim() || null,
        courseCode: course?.code ?? null,
        courseName: course?.code === "OTHER" ? rawInput.courseName!.trim() : null,
        issuedAt,
        expiresAt,
        status: "pending",
        evidenceKey: evidenceKey ?? null,
        evidenceFileName: input.evidenceFileName ?? null,
        evidenceContentType: input.evidenceContentType ?? null,
        evidenceSizeBytes: evidenceSizeBytes ?? null,
      });
      return {
        success: true as const,
        credentialId: insertIdOf(result),
        status: "pending" as const,
      };
    }),

  /** Provider may obtain a short-lived private evidence URL for their own credential. */
  getMyCredentialEvidenceUrl: protectedProcedure
    .input(z.object({ credentialId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const [row] = await db
        .select({ evidenceKey: professionalCredentials.evidenceKey })
        .from(professionalCredentials)
        .where(
          and(
            eq(professionalCredentials.id, input.credentialId),
            eq(professionalCredentials.userId, ctx.user.id)
          )
        )
        .limit(1);
      if (!row?.evidenceKey)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Credential evidence not found.",
        });
      return storageGet(row.evidenceKey);
    }),

  /** Scoped verifier may obtain a short-lived private evidence URL for review. */
  getScopedCredentialEvidenceUrl: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive().optional(), credentialId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      if (input.institutionId == null) {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({ code: "FORBIDDEN", message: "Evidence verification is not available for your role." });
        }
        const [row] = await db
          .select({ evidenceKey: professionalCredentials.evidenceKey })
          .from(professionalCredentials)
          .where(eq(professionalCredentials.id, input.credentialId))
          .limit(1);
        if (!row?.evidenceKey) throw new TRPCError({ code: "NOT_FOUND", message: "Credential evidence not found." });
        return storageGet(row.evidenceKey);
      }
      const access = await getCredentialAccess(db, ctx.user, input.institutionId);
      if (!access.canViewEvidence) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Evidence verification is not available for your role." });
      }
      const [credential] = await db
        .select({ userId: professionalCredentials.userId, evidenceKey: professionalCredentials.evidenceKey })
        .from(professionalCredentials)
        .where(eq(professionalCredentials.id, input.credentialId))
        .limit(1);
      if (!credential?.evidenceKey) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Credential evidence not found." });
      }
      const staffRows = await db
        .select({ departmentId: institutionalStaffMembers.facilityDepartmentId })
        .from(institutionalStaffMembers)
        .where(and(
          eq(institutionalStaffMembers.institutionalAccountId, input.institutionId),
          eq(institutionalStaffMembers.userId, credential.userId),
          isNull(institutionalStaffMembers.removedAt),
        ));
      if (!staffRows.length || (access.departmentIds && !staffRows.some(row => row.departmentId != null && access.departmentIds!.includes(row.departmentId)))) {
        throw new TRPCError({ code: "FORBIDDEN", message: "This credential is outside your institution or department scope." });
      }
      return storageGet(credential.evidenceKey);
    }),

  /** Credential/compliance manager or institution admin verifies a scoped credential. */
  reviewCredential: protectedProcedure
    .input(
      z.object({
        /** Omit only when a platform administrator reviews a provider who is not linked to an institution. */
        institutionId: z.number().int().positive().optional(),
        credentialId: z.number().int().positive(),
        decision: z.enum(["verified", "rejected", "revoked"]),
        reason: z.string().trim().min(3).max(1000),
        /** Reviewer enters the issue date printed on the eCard (for submissions made before the issue-date rule). Valid-until is recalculated for AHA courses. */
        correctedIssuedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [loaded] = await db
        .select()
        .from(professionalCredentials)
        .where(eq(professionalCredentials.id, input.credentialId))
        .limit(1);
      let credential = loaded;
      if (credential && input.correctedIssuedAt && input.decision === "verified") {
        if (new Date(`${input.correctedIssuedAt}T00:00:00Z`) > new Date()) throw new TRPCError({ code: "BAD_REQUEST", message: "The issue date cannot be in the future." });
        const issuedAt = new Date(`${input.correctedIssuedAt}T00:00:00Z`);
        const expiresAt = isAhaCredentialType(credential.credentialType) ? new Date(`${ahaExpiryFromIssue(input.correctedIssuedAt)}T00:00:00Z`) : credential.expiresAt;
        credential = { ...credential, issuedAt, expiresAt };
      }
      if (!credential)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Credential not found.",
        });
      if (input.institutionId == null) {
        if (ctx.user.role !== "admin") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only a platform administrator can review a credential without an institution.",
          });
        }
      } else {
        const access = await getCredentialAccess(
          db,
          ctx.user,
          input.institutionId
        );
        const staffRows = await db
          .select({
            departmentId: institutionalStaffMembers.facilityDepartmentId,
          })
          .from(institutionalStaffMembers)
          .where(
            and(
              eq(
                institutionalStaffMembers.institutionalAccountId,
                input.institutionId
              ),
              eq(institutionalStaffMembers.userId, credential.userId),
              sql`${institutionalStaffMembers.removedAt} IS NULL`
            )
          );
        if (!staffRows.length)
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "This credential owner is not an active staff member of the institution.",
          });
        if (
          access.departmentIds &&
          !staffRows.some(
            row =>
              row.departmentId != null &&
              access.departmentIds!.includes(row.departmentId)
          )
        ) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "This credential is outside your assigned department scope.",
          });
        }
        if (!access.canViewEvidence) {
          throw new TRPCError({
            code: "FORBIDDEN",
            message:
              "Evidence verification requires an institution administrator, credential manager, or authorized Departmental Head.",
          });
        }
      }
      if (
        input.decision === "verified" &&
        (!credential.evidenceKey || !credential.issuedAt || !credential.expiresAt ||
          (credential.credentialType === "regulatory_license" &&
            (!credential.jurisdiction?.trim() || !credential.credentialNumber?.trim())))
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            credential.credentialType === "regulatory_license"
              ? "A regulatory licence can only be verified when jurisdiction, licence number, first issue date, Valid until date, and evidence are all present."
              : "An external credential can only be verified when issue date, Valid until date, and certificate evidence are all present.",
        });
      }
      if (input.decision === "verified" && credential.issuedAt && credential.issuedAt > new Date()) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A credential with a future issue date cannot be verified.",
        });
      }
      if (input.decision === "verified" && expiredCredentialBlocksVerification(credential.credentialType, credential.expiresAt)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An expired certificate cannot be verified. Request the current certificate or record it as rejected. (An expired nursing licence can be verified; the nurse is reminded to renew.)",
        });
      }
      const allowedTransitions: Record<string, string[]> = {
        pending: ["verified", "rejected"],
        // "rejected" again = the reviewer corrects the feedback the person sees (they are notified of the new wording).
        rejected: ["verified", "rejected"],
        verified: ["revoked"],
        revoked: [],
        superseded: [],
      };
      if (!allowedTransitions[credential.status]?.includes(input.decision)) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `A ${credential.status} credential cannot be changed directly to ${input.decision}.`,
        });
      }
      await db
        .update(professionalCredentials)
        .set({
          status: input.decision,
          verifiedByUserId: ctx.user.id,
          verifiedAt: new Date(),
          reviewReason: input.reason,
          ...(input.correctedIssuedAt && input.decision === "verified" ? { issuedAt: credential.issuedAt, expiresAt: credential.expiresAt } : {}),
          updatedAt: new Date(),
        })
        .where(eq(professionalCredentials.id, credential.id));
      if (input.decision === "verified") {
        // The renewal is now the licence in force; retire the one it replaces.
        await db
          .update(professionalCredentials)
          .set({ status: "superseded", updatedAt: new Date() })
          .where(
            and(
              eq(professionalCredentials.userId, credential.userId),
              eq(professionalCredentials.credentialType, credential.credentialType),
              eq(professionalCredentials.status, "verified"),
              ne(professionalCredentials.id, credential.id)
            )
          );
      }
      const [recipient] = await db
        .select({ name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, credential.userId))
        .limit(1);
      const decisionLabel = input.decision === "verified" ? "verified" : input.decision;
      const credentialLabel = credential.credentialType.replaceAll("_", " ");
      const notificationBody = `Your ${credentialLabel} was ${decisionLabel}. Feedback: ${input.reason}`;
      await db.insert(inAppNotifications).values({
        userId: credential.userId,
        type: "credential_review_decision",
        domain: "professional_credentials",
        severity: input.decision === "verified" ? "success" : "warning",
        requiresAction: input.decision !== "verified",
        title: `Credential ${decisionLabel}`,
        body: notificationBody,
        actionUrl: "/provider-profile#professional-credentials",
        relatedId: credential.id,
        dataJson: JSON.stringify({ decision: input.decision, reason: input.reason }),
      });
      if (recipient?.email) {
        const [delivery] = await db.insert(professionalCredentialEmailDeliveries).values({
          credentialId: credential.id,
          userId: credential.userId,
          recipientEmail: recipient.email,
          emailType: "review_decision",
          decision: input.decision,
          deliveryStatus: "queued",
        }).$returningId();
        void sendEmail(recipient.email, "credentialReviewDecision", {
          userName: recipient.name?.trim() || "Provider",
          credentialType: credentialLabel,
          decision: decisionLabel,
          reason: input.reason,
        }, "ses").then(async result => {
          if (!delivery?.id) return;
          await db.update(professionalCredentialEmailDeliveries).set({
            providerMessageId: result.messageId ?? null,
            deliveryStatus: result.success ? "accepted" : "failed",
            errorMessage: result.success ? null : result.error ?? "SES delivery failed",
            updatedAt: new Date(),
          }).where(eq(professionalCredentialEmailDeliveries.id, delivery.id));
        }).catch(async error => {
          if (delivery?.id) await db.update(professionalCredentialEmailDeliveries).set({
            deliveryStatus: "failed",
            errorMessage: error instanceof Error ? error.message : String(error),
            updatedAt: new Date(),
          }).where(eq(professionalCredentialEmailDeliveries.id, delivery.id));
          console.warn("[credential-review] email delivery failed", error);
        });
      }
      return { success: true as const, decision: input.decision };
    }),

  /** Scoped institution compliance, learning engagement, targets, and department results. */
  getComplianceDashboard: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        periodType: z
          .enum(["monthly", "quarterly", "annual"])
          .default("quarterly"),
      })
    )
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getCredentialAccess(
        db,
        ctx.user,
        input.institutionId
      );
      const staffRows = await db
        .select({
          id: institutionalStaffMembers.id,
          userId: institutionalStaffMembers.userId,
          fullName: institutionalStaffMembers.staffName,
          department: institutionalStaffMembers.department,
          facilityDepartmentId: institutionalStaffMembers.facilityDepartmentId,
          staffRole: institutionalStaffMembers.staffRole,
          yearsOfExperience: institutionalStaffMembers.yearsOfExperience,
        })
        .from(institutionalStaffMembers)
        .where(
          and(
            eq(
              institutionalStaffMembers.institutionalAccountId,
              input.institutionId
            ),
            sql`${institutionalStaffMembers.removedAt} IS NULL`,
            access.departmentIds
              ? inArray(
                  institutionalStaffMembers.facilityDepartmentId,
                  access.departmentIds
                )
              : sql`1=1`
          )
        )
        .orderBy(asc(institutionalStaffMembers.staffName));
      const userIds = staffRows
        .map(row => row.userId)
        .filter((id): id is number => id != null);
      const registeredCadreRows = userIds.length
        ? await db.select({ id: users.id, cadre: users.cadre, cadreOther: users.cadreOther }).from(users).where(inArray(users.id, userIds))
        : [];
      const registeredCadreByUser = new Map(registeredCadreRows.map(r => [r.id, [r.cadre, r.cadreOther].filter(Boolean).join(" · ") || null]));
      // Credential projections are synchronized when authoritative enrollment /
      // certificate state changes and refreshed opportunistically below. Never
      // await a full-roster backfill inside this read request.
      let credentialRows: Array<typeof professionalCredentials.$inferSelect> =
        [];
      if (userIds.length) {
        try {
          credentialRows = await db
            .select()
            .from(professionalCredentials)
            .where(inArray(professionalCredentials.userId, userIds));
        } catch (error) {
          if (!isMissingTableError(error, "professionalCredentials"))
            throw error;
        }
      }
      // Return the current projection immediately. Refreshes are deduplicated
      // per user and run after the read path so a large roster cannot make the
      // Accountability tab wait for N+1 credential writes.
      scheduleCredentialProjectionRefresh(db, userIds);
      const departmentRows = await db
        .select({
          id: facilityDepartments.id,
          name: facilityDepartments.departmentName,
        })
        .from(facilityDepartments)
        .where(
          and(
            eq(facilityDepartments.institutionId, input.institutionId),
            eq(facilityDepartments.isActive, true)
          )
        );
      const learning = await loadInstitutionLearningDashboard(
        db,
        input.institutionId,
        { periodType: input.periodType },
        access.departmentIds,
        {
          includeIndividualDetails: access.canViewIndividuals,
          includeContactDetails: false,
        }
      );
      const learningByStaffId = new Map(
        learning.individuals.map(row => [row.staffId, row])
      );
      const departmentById = new Map(
        departmentRows.map(row => [row.id, row.name])
      );
      const staffByDepartment = new Map<number, number>();
      const currentLicenseCounts = new Map<number, number>();
      const ertDutyReadyCounts = new Map<number, number>();
      const experienceTotals = new Map<number, number>();
      const experienceCounts = new Map<number, number>();
      const lifeSupportCurrentCounts = new Map<number, number>();
      const people = staffRows.map(staff => {
        const rows = credentialRows.filter(row => row.userId === staff.userId);
        const license = latestCredential(
          rows,
          row =>
            row.credentialType === "regulatory_license" &&
            row.status !== "superseded"
        );
        const lifeRows = rows.filter(
          row =>
            (LIFE_SUPPORT_TYPES as readonly string[]).includes(
              row.credentialType
            ) && row.status !== "superseded"
        );
        const lifeCurrent = lifeRows.filter(row =>
          ["current", "expiring"].includes(credentialDisplayStatus(row))
        );
        const licenseStatus = license
          ? credentialDisplayStatus(license)
          : "missing";
        const lifeSupportStatus = lifeCurrent.length
          ? lifeCurrent.some(row => credentialDisplayStatus(row) === "current")
            ? "current"
            : "expiring"
          : lifeRows.some(row => credentialDisplayStatus(row) === "expired")
            ? "expired"
            : "missing";
        const ertLicenceDecision = evaluateClinicalLicenceRows(
          license ? [license] : [],
        );
        // Experience comes from the date first licensed on a reviewed licence (kept through renewals). The roster column defaults to 0, so 0 there means "not recorded", never "no experience".
        const firstLicensed = rows
          .filter(row => row.credentialType === "regulatory_license" && ["verified", "superseded"].includes(row.status) && row.issuedAt)
          .map(row => new Date(row.issuedAt as Date))
          .sort((a, b) => a.getTime() - b.getTime())[0];
        let derivedYears: number | null = null;
        if (firstLicensed && firstLicensed.getTime() <= Date.now()) {
          const now = new Date();
          const beforeAnniversary = now.getUTCMonth() < firstLicensed.getUTCMonth() || (now.getUTCMonth() === firstLicensed.getUTCMonth() && now.getUTCDate() < firstLicensed.getUTCDate());
          derivedYears = Math.max(0, now.getUTCFullYear() - firstLicensed.getUTCFullYear() - (beforeAnniversary ? 1 : 0));
        } else if (Number(staff.yearsOfExperience ?? 0) > 0) {
          derivedYears = Number(staff.yearsOfExperience);
        }
        if (staff.facilityDepartmentId != null) {
          staffByDepartment.set(
            staff.facilityDepartmentId,
            (staffByDepartment.get(staff.facilityDepartmentId) ?? 0) + 1
          );
          if (["current", "expiring"].includes(licenseStatus))
            currentLicenseCounts.set(
              staff.facilityDepartmentId,
              (currentLicenseCounts.get(staff.facilityDepartmentId) ?? 0) + 1
            );
          if (ertLicenceDecision.allowed)
            ertDutyReadyCounts.set(
              staff.facilityDepartmentId,
              (ertDutyReadyCounts.get(staff.facilityDepartmentId) ?? 0) + 1
            );
          if (derivedYears != null) {
            experienceTotals.set(
              staff.facilityDepartmentId,
              (experienceTotals.get(staff.facilityDepartmentId) ?? 0) + derivedYears
            );
            experienceCounts.set(
              staff.facilityDepartmentId,
              (experienceCounts.get(staff.facilityDepartmentId) ?? 0) + 1
            );
          }
          if (["current", "expiring"].includes(lifeSupportStatus))
            lifeSupportCurrentCounts.set(
              staff.facilityDepartmentId,
              (lifeSupportCurrentCounts.get(staff.facilityDepartmentId) ?? 0) +
                1
            );
        }
        const learningRow = learningByStaffId.get(staff.id);
        const targetRows = learning.targets.filter(
          row => row.scope === "individual" && row.scopeLabel === staff.fullName
        );
        return {
          staffId: staff.id,
          userId: staff.userId,
          fullName: staff.fullName,
          department:
            staff.department ??
            (staff.facilityDepartmentId != null
              ? (departmentById.get(staff.facilityDepartmentId) ?? "Unassigned")
              : "Unassigned"),
          cadre: (staff.userId != null ? registeredCadreByUser.get(staff.userId) : null) ?? staff.staffRole,
          yearsOfExperience: derivedYears,
          experienceRecorded: derivedYears != null,
          licenseStatus,
          licenseExpiresAt: license?.expiresAt ?? null,
          ertClinicalDutyEligible: ertLicenceDecision.allowed,
          ertClinicalDutyBlockReason: ertLicenceDecision.allowed ? null : ertLicenceDecision.reason,
          regulatoryCredential: access.canViewEvidence && license
            ? {
                id: license.id,
                status: license.status,
                evidenceUploaded: Boolean(license.evidenceKey),
                credentialNumber: license.credentialNumber,
                issuedAt: license.issuedAt,
                expiresAt: license.expiresAt,
                issuer: license.issuer,
                reviewReason: license.reviewReason,
              }
            : null,
          lifeSupportStatus,
          lifeSupportSources: lifeRows.map(row =>
            credentialSourceLabel(row.sourceType, row.credentialType)
          ),
          cpdAttendanceRate: learningRow?.attendanceRate ?? 0,
          cpdAttendedSessions: learningRow?.attendedSessions ?? 0,
          cpdEligibleSessions: learningRow?.eligibleSessions ?? 0,
          cpdSessionsPresented: learningRow?.sessionsPresented ?? 0,
          cpdSessionsCoPresented: learningRow?.sessionsCoPresented ?? 0,
          cpdPointsEarned: learningRow?.cpdPointsEarned ?? 0,
          cpdStatus: learningRow?.status ?? "no_data",
          targets: targetRows,
          evidenceAvailableToViewer: access.canViewEvidence
            ? Boolean(
                license?.evidenceKey || lifeRows.some(row => row.evidenceKey)
              )
            : false,
        };
      });
      const departmentResults = departmentRows
        .filter(
          row => !access.departmentIds || access.departmentIds.includes(row.id)
        )
        .map(row => ({
          departmentId: row.id,
          department: row.name,
          staffCount: staffByDepartment.get(row.id) ?? 0,
          licensedCurrentOrExpiring: currentLicenseCounts.get(row.id) ?? 0,
          ertClinicalDutyReady: ertDutyReadyCounts.get(row.id) ?? 0,
          averageYearsOfExperience: experienceCounts.get(row.id)
            ? Math.round(((experienceTotals.get(row.id) ?? 0) / experienceCounts.get(row.id)!) * 10) / 10
            : null,
          experienceRecordedStaff: experienceCounts.get(row.id) ?? 0,
          lifeSupportCurrentOrExpiring:
            lifeSupportCurrentCounts.get(row.id) ?? 0,
          sessionsHeld:
            learning.departments.find(item => item.departmentId === row.id)
              ?.sessionsAvailable ?? 0,
          attendanceRate:
            learning.departments.find(item => item.departmentId === row.id)
              ?.attendanceRate ?? 0,
          sessionsPresented:
            learning.departments.find(item => item.departmentId === row.id)
              ?.leadPresenters ?? 0,
          sessionsCoPresented:
            learning.departments.find(item => item.departmentId === row.id)
              ?.coPresenters ?? 0,
          cpdPointsAwarded:
            learning.departments.find(item => item.departmentId === row.id)
              ?.cpdPointsAwarded ?? 0,
          status:
            learning.departments.find(item => item.departmentId === row.id)
              ?.status ?? "no_data",
        }));
      const heads = access.canViewIndividuals
        ? await db
            .select({
              id: institutionDepartmentHeads.id,
              departmentId: institutionDepartmentHeads.departmentId,
              department: facilityDepartments.departmentName,
              userId: institutionDepartmentHeads.userId,
              fullName: users.name,
              assignmentStatus: institutionDepartmentHeads.assignmentStatus,
              assignedAt: institutionDepartmentHeads.assignedAt,
            })
            .from(institutionDepartmentHeads)
            .leftJoin(
              facilityDepartments,
              eq(
                facilityDepartments.id,
                institutionDepartmentHeads.departmentId
              )
            )
            .leftJoin(users, eq(users.id, institutionDepartmentHeads.userId))
            .where(
              and(
                eq(
                  institutionDepartmentHeads.institutionalAccountId,
                  input.institutionId
                ),
                eq(institutionDepartmentHeads.assignmentStatus, "active"),
                access.departmentIds
                  ? inArray(
                      institutionDepartmentHeads.departmentId,
                      access.departmentIds
                    )
                  : sql`1=1`
              )
            )
        : [];
      return {
        access: {
          role: access.role,
          canViewIndividuals: access.canViewIndividuals,
          canViewEvidence: access.canViewEvidence,
        },
        summary: {
          staffCount: people.length,
          licensedCurrentOrExpiring: people.filter(row =>
            ["current", "expiring"].includes(row.licenseStatus)
          ).length,
          licensedExpired: people.filter(row => row.licenseStatus === "expired")
            .length,
          licensedMissing: people.filter(row => row.licenseStatus === "missing")
            .length,
          licensedEvidenceMissing: people.filter(row =>
            Boolean(row.regulatoryCredential && !row.regulatoryCredential.evidenceUploaded)
          ).length,
          ertClinicalDutyReady: people.filter(row => row.ertClinicalDutyEligible)
            .length,
          ertClinicalDutyBlocked: people.filter(row => !row.ertClinicalDutyEligible)
            .length,
          experienceRecordedStaff: people.filter(row => row.experienceRecorded)
            .length,
          averageYearsOfExperience: people.some(row => row.experienceRecorded)
            ? Math.round(
                (people.filter(row => row.experienceRecorded).reduce((sum, row) => sum + Number(row.yearsOfExperience ?? 0), 0) /
                  people.filter(row => row.experienceRecorded).length) * 10,
              ) / 10
            : null,
          lifeSupportCurrentOrExpiring: people.filter(row =>
            ["current", "expiring"].includes(row.lifeSupportStatus)
          ).length,
          lifeSupportExpired: people.filter(
            row => row.lifeSupportStatus === "expired"
          ).length,
          lifeSupportMissing: people.filter(
            row => row.lifeSupportStatus === "missing"
          ).length,
          cpdSessionsHeld: learning.summary.totalSessions,
          cpdAttendanceRate: learning.summary.attendanceRate,
          cpdVerifiedAttendanceRecords: learning.summary.verifiedAttendanceRecords,
          cpdAttendanceReviewBacklog: learning.summary.attendanceReviewBacklog,
          cpdSessionsPresented: learning.summary.leadPresenterCount,
          cpdSessionsCoPresented: learning.summary.coPresenterCount,
          cpdPointsAwarded: learning.summary.cpdPointsAwarded,
          cpdIdentityMatchRate: learning.summary.identityMatchRate,
          cpdUnresolvedIdentityRecords: learning.summary.unresolvedIdentityRecords,
          cpdDataQualityStatus: learning.summary.dataQualityStatus,
          departmentsNeedingSupport: departmentResults.filter(
            row => row.status === "needs_support"
          ).length,
        },
        departments: departmentResults,
        people: access.canViewIndividuals ? people : [],
        peopleRestricted: !access.canViewIndividuals,
        heads,
        learning: {
          period: learning.period,
          narrative: learning.narrative,
          summary: learning.summary,
          targets: access.canViewIndividuals
            ? learning.targets
            : learning.targets.filter(target => target.scope !== "individual"),
        },
      };
    }),

  /**
   * Read-only role-register projection. Unlike listDepartmentHeads, this retains
   * pending and declined appointments; ended history is opt-in. It deliberately
   * uses the same credential/departments access gate as listDepartmentHeads.
   */
  listDepartmentHeadAppointments: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      includeEnded: z.boolean().optional().default(false),
    }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getCredentialAccess(db, ctx.user, input.institutionId);
      if (!access.canViewIndividuals) return [];
      const deputyUser = alias(users, "department_head_deputy_user");
      const statuses = input.includeEnded
        ? undefined
        : inArray(institutionDepartmentHeads.assignmentStatus, [
            "pending_acceptance",
            "active",
            "declined",
          ]);
      return db
        .select({
          id: institutionDepartmentHeads.id,
          departmentId: institutionDepartmentHeads.departmentId,
          department: facilityDepartments.departmentName,
          userId: institutionDepartmentHeads.userId,
          fullName: users.name,
          email: users.email,
          assignmentStatus: institutionDepartmentHeads.assignmentStatus,
          assignedAt: institutionDepartmentHeads.assignedAt,
          acceptedAt: institutionDepartmentHeads.acceptedAt,
          declinedAt: institutionDepartmentHeads.declinedAt,
          declineReason: institutionDepartmentHeads.declineReason,
          deputyUserId: institutionDepartmentHeads.deputyUserId,
          deputyFullName: deputyUser.name,
          deputyEmail: deputyUser.email,
          deputyAssignmentStatus: institutionDepartmentHeads.deputyAssignmentStatus,
          deputyAssignedAt: institutionDepartmentHeads.deputyAssignedAt,
          deputyDeclinedAt: institutionDepartmentHeads.deputyDeclinedAt,
          deputyDeclineReason: institutionDepartmentHeads.deputyDeclineReason,
        })
        .from(institutionDepartmentHeads)
        .leftJoin(facilityDepartments, eq(facilityDepartments.id, institutionDepartmentHeads.departmentId))
        .leftJoin(users, eq(users.id, institutionDepartmentHeads.userId))
        .leftJoin(deputyUser, eq(deputyUser.id, institutionDepartmentHeads.deputyUserId))
        .where(and(
          eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
          statuses,
          access.departmentIds
            ? inArray(institutionDepartmentHeads.departmentId, access.departmentIds)
            : sql`1=1`,
        ))
        .orderBy(asc(institutionDepartmentHeads.departmentId), desc(institutionDepartmentHeads.assignedAt));
    }),
  /** List active Departmental Head appointments for the institution or assigned scope. */
  listDepartmentHeads: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getCredentialAccess(
        db,
        ctx.user,
        input.institutionId
      );
      if (!access.canViewIndividuals) return [];
      return db
        .select({
          id: institutionDepartmentHeads.id,
          departmentId: institutionDepartmentHeads.departmentId,
          department: facilityDepartments.departmentName,
          userId: institutionDepartmentHeads.userId,
          fullName: users.name,
          assignmentStatus: institutionDepartmentHeads.assignmentStatus,
          assignedAt: institutionDepartmentHeads.assignedAt,
        })
        .from(institutionDepartmentHeads)
        .leftJoin(
          facilityDepartments,
          eq(facilityDepartments.id, institutionDepartmentHeads.departmentId)
        )
        .leftJoin(users, eq(users.id, institutionDepartmentHeads.userId))
        .where(
          and(
            eq(
              institutionDepartmentHeads.institutionalAccountId,
              input.institutionId
            ),
            eq(institutionDepartmentHeads.assignmentStatus, "active"),
            access.departmentIds
              ? inArray(
                  institutionDepartmentHeads.departmentId,
                  access.departmentIds
                )
              : sql`1=1`
          )
        );
    }),

  /** Institution administrator appoints or reassigns one Departmental Head per department. */
  listHospitalCovers: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionAccess(db, ctx.user, input.institutionId);
      try {
        return await db
          .select({ id: institutionHospitalCovers.id, userId: institutionHospitalCovers.userId, name: users.name, email: users.email, assignedAt: institutionHospitalCovers.assignedAt })
          .from(institutionHospitalCovers)
          .leftJoin(users, eq(users.id, institutionHospitalCovers.userId))
          .where(and(eq(institutionHospitalCovers.institutionId, input.institutionId), eq(institutionHospitalCovers.status, "active")))
          .orderBy(institutionHospitalCovers.assignedAt);
      } catch (error) {
        if (isMissingTableError(error, "institution_hospital_covers")) return [];
        throw error;
      }
    }),

  addHospitalCover: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), userId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionScopedAccess(db, ctx.user, input.institutionId);
      await assertCanManageDepartmentHead(db, ctx.user, input.institutionId);
      const [staff] = await db.select({ userId: institutionalStaffMembers.userId }).from(institutionalStaffMembers)
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), eq(institutionalStaffMembers.userId, input.userId), sql`${institutionalStaffMembers.removedAt} IS NULL`)).limit(1);
      if (!staff?.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "A Hospital Cover must be an active linked staff member of this institution." });
      const [existing] = await db.select({ id: institutionHospitalCovers.id }).from(institutionHospitalCovers)
        .where(and(eq(institutionHospitalCovers.institutionId, input.institutionId), eq(institutionHospitalCovers.userId, input.userId), eq(institutionHospitalCovers.status, "active"))).limit(1);
      if (existing) return { success: true as const, action: "unchanged" as const };
      await db.insert(institutionHospitalCovers).values({ institutionId: input.institutionId, userId: input.userId, assignedByUserId: ctx.user.id });
      return { success: true as const, action: "added" as const };
    }),

  endHospitalCover: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), coverId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionScopedAccess(db, ctx.user, input.institutionId);
      await assertCanManageDepartmentHead(db, ctx.user, input.institutionId);
      await db.update(institutionHospitalCovers).set({ status: "ended", endedAt: new Date() })
        .where(and(eq(institutionHospitalCovers.id, input.coverId), eq(institutionHospitalCovers.institutionId, input.institutionId)));
      return { success: true as const };
    }),

  assignDepartmentHead: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        departmentId: z.number().int().positive(),
        userId: z.number().int().positive(),
        assignmentRole: z.enum(["primary", "deputy"]).default("primary"),
        note: z.string().trim().max(500).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionScopedAccess(db, ctx.user, input.institutionId);
      await assertCanManageDepartmentHead(db, ctx.user, input.institutionId, input.departmentId, input.assignmentRole);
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
        .select({ userId: institutionalStaffMembers.userId })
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
            "Departmental Heads must be active linked institution staff.",
        });

      if (input.assignmentRole === "deputy") {
        const [primary] = await db
          .select({ id: institutionDepartmentHeads.id, userId: institutionDepartmentHeads.userId, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyAssignmentStatus: institutionDepartmentHeads.deputyAssignmentStatus })
          .from(institutionDepartmentHeads)
          .where(and(
            eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
            eq(institutionDepartmentHeads.departmentId, input.departmentId),
            inArray(institutionDepartmentHeads.assignmentStatus, ["active", "pending_acceptance"]),
          ))
          .orderBy(desc(institutionDepartmentHeads.id))
          .limit(1);
        if (!primary) throw new TRPCError({ code: "BAD_REQUEST", message: "Appoint the Head first (they can accept later), then add the Deputy." });
        if (primary.userId === input.userId) throw new TRPCError({ code: "BAD_REQUEST", message: "The Deputy Departmental Head must be different from the primary." });
        if (primary.deputyUserId === input.userId) return { success: true as const, assignmentId: primary.id, action: "unchanged" as const, assignmentRole: "deputy" as const };
        const replacedDeputyUserId = primary.deputyUserId != null && primary.deputyAssignmentStatus !== "ended" && primary.deputyAssignmentStatus !== "declined" ? primary.deputyUserId : null;
        await db.update(institutionDepartmentHeads).set({
          deputyUserId: input.userId,
          deputyAssignmentStatus: "pending_acceptance",
          deputyAssignedByUserId: ctx.user.id,
          deputyAssignedAt: new Date(),
          deputyAcceptedAt: null,
          deputyDeclinedAt: null,
          deputyDeclineReason: null,
          updatedAt: new Date(),
        }).where(eq(institutionDepartmentHeads.id, primary.id));
        await db.insert(institutionDepartmentHeadEvents).values({
          institutionalAccountId: input.institutionId,
          departmentId: input.departmentId,
          assignmentId: primary.id,
          eventType: replacedDeputyUserId ? "reassigned" : "assigned",
          previousUserId: replacedDeputyUserId,
          currentUserId: input.userId,
          actorUserId: ctx.user.id,
          note: input.note ?? "Deputy Departmental Head assigned.",
        });
        if (replacedDeputyUserId) {
          await notifyHeadRoleEnded(db, { userId: replacedDeputyUserId, institutionId: input.institutionId, departmentId: input.departmentId, assignmentId: primary.id, deputy: true, reason: "Someone else has been appointed Deputy." });
        }
        const deputyPlace = await departmentPlace(db, input.institutionId, input.departmentId);
        await db.insert(inAppNotifications).values({
          userId: input.userId,
          type: "institution_role_assignment",
          domain: "role",
          severity: "action_required",
          requiresAction: true,
          title: "Deputy Departmental Head role assigned — acceptance required",
          body: `You were appointed Deputy Departmental Head for ${deputyPlace}. Accept or decline it on Today in your member workspace at this hospital.`,
          actionUrl: memberWorkspacePath(input.institutionId, "role-offer"),
          relatedId: primary.id,
          dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: input.departmentId, roleKey: "deputy_department_head", assignmentId: primary.id, action: "accept_or_decline" }),
          dedupeKey: `institution-role:deputy-department-head:${primary.id}:${input.userId}`,
          read: false,
        });
        return { success: true as const, assignmentId: primary.id, action: "assigned" as const, assignmentRole: "deputy" as const };
      }

      const result = await db.transaction(async tx => {
        const [active] = await tx
          .select()
          .from(institutionDepartmentHeads)
          .where(
            and(
              eq(
                institutionDepartmentHeads.institutionalAccountId,
                input.institutionId
              ),
              eq(institutionDepartmentHeads.departmentId, input.departmentId),
              inArray(institutionDepartmentHeads.assignmentStatus, ["active", "pending_acceptance"])
            )
          )
          .orderBy(desc(institutionDepartmentHeads.id))
          .limit(1);
        // Old rows that ended or were declined can still hold the "one head per department" key; release it so the new head can take it.
        await tx.update(institutionDepartmentHeads).set({ activeAssignmentKey: null }).where(and(
          eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
          eq(institutionDepartmentHeads.departmentId, input.departmentId),
          inArray(institutionDepartmentHeads.assignmentStatus, ["ended", "declined"]),
          isNotNull(institutionDepartmentHeads.activeAssignmentKey),
        ));
        if (active && active.userId === input.userId && active.assignmentStatus === "active") {
          return {
            success: true as const,
            assignmentId: active.id,
            action: "unchanged" as const,
          };
        }
        let assignmentId: number;
        if (active) {
          await tx
            .update(institutionDepartmentHeads)
            .set({
              assignmentStatus: "ended",
              activeAssignmentKey: null,
              endedAt: new Date(),
              updatedAt: new Date(),
              // The Deputy served this Head; a new Head starts without one rather than inheriting authority.
              ...endDeputyWithHeadValues(),
            })
            .where(eq(institutionDepartmentHeads.id, active.id));
          await tx.insert(institutionDepartmentHeadEvents).values({
            institutionalAccountId: input.institutionId,
            departmentId: input.departmentId,
            assignmentId: active.id,
            eventType: "reassigned",
            previousUserId: active.userId,
            currentUserId: input.userId,
            actorUserId: ctx.user.id,
            note: input.note ?? null,
          });
        }
        const [endedForUser] = await tx
          .select({ id: institutionDepartmentHeads.id })
          .from(institutionDepartmentHeads)
          .where(
            and(
              eq(
                institutionDepartmentHeads.institutionalAccountId,
                input.institutionId
              ),
              eq(institutionDepartmentHeads.departmentId, input.departmentId),
              eq(institutionDepartmentHeads.userId, input.userId),
              eq(institutionDepartmentHeads.assignmentStatus, "ended")
            )
          )
          .orderBy(desc(institutionDepartmentHeads.updatedAt))
          .limit(1);
        if (endedForUser) {
          assignmentId = endedForUser.id;
          await tx
            .update(institutionDepartmentHeads)
            .set({
              assignmentStatus: "pending_acceptance",
              activeAssignmentKey: activeAssignmentKey(
                input.institutionId,
                input.departmentId
              ),
              assignedByUserId: ctx.user.id,
              assignedAt: new Date(),
              acceptedAt: null,
              declinedAt: null,
              declineReason: null,
              endedAt: null,
              updatedAt: new Date(),
              ...endDeputyWithHeadValues(),
            })
            .where(eq(institutionDepartmentHeads.id, endedForUser.id));
        } else {
          try {
            const result = await tx.insert(institutionDepartmentHeads).values({
              institutionalAccountId: input.institutionId,
              departmentId: input.departmentId,
              userId: input.userId,
              assignmentStatus: "pending_acceptance",
              activeAssignmentKey: activeAssignmentKey(
                input.institutionId,
                input.departmentId
              ),
              assignedByUserId: ctx.user.id,
            });
            const insertedId = Number(insertIdOf(result));
            if (Number.isInteger(insertedId) && insertedId > 0) {
              assignmentId = insertedId;
            } else {
              const [created] = await tx
                .select({ id: institutionDepartmentHeads.id })
                .from(institutionDepartmentHeads)
                .where(and(
                  eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
                  eq(institutionDepartmentHeads.departmentId, input.departmentId),
                  eq(institutionDepartmentHeads.userId, input.userId),
                  eq(institutionDepartmentHeads.assignmentStatus, "pending_acceptance"),
                ))
                .orderBy(desc(institutionDepartmentHeads.id))
                .limit(1);
              if (!created?.id) {
                throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Departmental Head assignment was not created; no assignment ID was returned." });
              }
              assignmentId = created.id;
            }
          } catch (error) {
            if (!isDuplicateKeyError(error)) throw error;
            const [racedAssignment] = await tx
              .select({ id: institutionDepartmentHeads.id, userId: institutionDepartmentHeads.userId })
              .from(institutionDepartmentHeads)
              .where(and(
                eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
                eq(institutionDepartmentHeads.departmentId, input.departmentId),
                eq(institutionDepartmentHeads.assignmentStatus, "pending_acceptance"),
              ))
              .limit(1);
            if (racedAssignment?.userId === input.userId) {
              return {
                success: true as const,
                assignmentId: racedAssignment.id,
                action: "unchanged" as const,
                assignmentRole: "primary" as const,
              };
            }
            throw new TRPCError({
              code: "CONFLICT",
              message: "This department already has an active or pending Departmental Head. Refresh the roster before retrying.",
            });
          }
        }
        if (!Number.isInteger(assignmentId) || assignmentId <= 0) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Departmental Head assignment has no valid audit ID." });
        }
        await tx.insert(institutionDepartmentHeadEvents).values({
          institutionalAccountId: input.institutionId,
          departmentId: input.departmentId,
          assignmentId,
          eventType: active ? "reassigned" : "assigned",
          previousUserId: active?.userId ?? null,
          currentUserId: input.userId,
          actorUserId: ctx.user.id,
          note: input.note ?? null,
        });
        return {
          success: true as const,
          assignmentId,
          action: active ? ("reassigned" as const) : ("assigned" as const),
          assignmentRole: "primary" as const,
          replaced: active
            ? {
                assignmentId: active.id,
                headUserId: active.userId !== input.userId ? active.userId : null,
                deputyUserId: active.deputyUserId != null && active.deputyAssignmentStatus !== "ended" && active.deputyAssignmentStatus !== "declined" ? active.deputyUserId : null,
              }
            : null,
        };
      });
      if (result.action !== "unchanged") {
        const replaced = "replaced" in result ? result.replaced : null;
        if (replaced?.headUserId) {
          await notifyHeadRoleEnded(db, { userId: replaced.headUserId, institutionId: input.institutionId, departmentId: input.departmentId, assignmentId: replaced.assignmentId, deputy: false, reason: "A new Departmental Head has been appointed." });
        }
        if (replaced?.deputyUserId && replaced.deputyUserId !== input.userId) {
          await notifyHeadRoleEnded(db, { userId: replaced.deputyUserId, institutionId: input.institutionId, departmentId: input.departmentId, assignmentId: replaced.assignmentId, deputy: true, reason: "A new Departmental Head has been appointed, and a Deputy is appointed afresh for each Head." });
        }
        const headPlace = await departmentPlace(db, input.institutionId, input.departmentId);
        await db.insert(inAppNotifications).values({
          userId: input.userId,
          type: "institution_role_assignment",
          domain: "role",
          severity: "action_required",
          requiresAction: true,
          title: "Departmental Head role assigned — acceptance required",
          body: `You were appointed Departmental Head for ${headPlace}. Accept or decline it on Today in your member workspace at this hospital.`,
          actionUrl: memberWorkspacePath(input.institutionId, "role-offer"),
          relatedId: result.assignmentId,
          dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: input.departmentId, roleKey: "department_head", assignmentId: result.assignmentId, action: "accept_or_decline" }),
          dedupeKey: `institution-role:department-head:${result.assignmentId}:${input.userId}`,
          read: false,
        });
      }
      return result;
    }),

  getMyDepartmentHeadAssignments: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await requireDb();
      const rows = await db
        .select({
          id: institutionDepartmentHeads.id,
          institutionId: institutionDepartmentHeads.institutionalAccountId,
          departmentId: institutionDepartmentHeads.departmentId,
          departmentName: facilityDepartments.departmentName,
          userId: institutionDepartmentHeads.userId,
          deputyUserId: institutionDepartmentHeads.deputyUserId,
          assignmentStatus: institutionDepartmentHeads.assignmentStatus,
          deputyAssignmentStatus: institutionDepartmentHeads.deputyAssignmentStatus,
          assignedAt: institutionDepartmentHeads.assignedAt,
          acceptedAt: institutionDepartmentHeads.acceptedAt,
          declinedAt: institutionDepartmentHeads.declinedAt,
          declineReason: institutionDepartmentHeads.declineReason,
          deputyAssignedAt: institutionDepartmentHeads.deputyAssignedAt,
          deputyAcceptedAt: institutionDepartmentHeads.deputyAcceptedAt,
          deputyDeclinedAt: institutionDepartmentHeads.deputyDeclinedAt,
          deputyDeclineReason: institutionDepartmentHeads.deputyDeclineReason,
        })
        .from(institutionDepartmentHeads)
        .leftJoin(facilityDepartments, eq(facilityDepartments.id, institutionDepartmentHeads.departmentId))
        .where(and(
          or(
            and(eq(institutionDepartmentHeads.userId, ctx.user.id), inArray(institutionDepartmentHeads.assignmentStatus, ["pending_acceptance", "active", "declined"])),
            and(eq(institutionDepartmentHeads.deputyUserId, ctx.user.id), inArray(institutionDepartmentHeads.deputyAssignmentStatus, ["pending_acceptance", "active", "declined"])),
          ),
        ))
        .orderBy(desc(institutionDepartmentHeads.updatedAt));
      return rows.flatMap((row) => [
        ...(row.userId === ctx.user.id ? [{ ...row, roleKey: "department_head" as const, assignmentStatus: row.assignmentStatus, assignedAt: row.assignedAt, acceptedAt: row.acceptedAt, declinedAt: row.declinedAt, declineReason: row.declineReason }] : []),
        ...(row.deputyUserId === ctx.user.id ? [{ ...row, roleKey: "deputy_department_head" as const, assignmentStatus: row.deputyAssignmentStatus ?? "ended", assignedAt: row.deputyAssignedAt, acceptedAt: row.deputyAcceptedAt, declinedAt: row.deputyDeclinedAt, declineReason: row.deputyDeclineReason }] : []),
      ]);
    }),

  respondToDepartmentHeadAssignment: protectedProcedure
    .input(z.object({
      assignmentId: z.number().int().positive(),
      roleKey: z.enum(["department_head", "deputy_department_head"]).default("department_head"),
      response: z.enum(["accept", "decline"]),
      declineReason: z.string().trim().min(3).max(500).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [assignment] = await db.select().from(institutionDepartmentHeads).where(and(
        eq(institutionDepartmentHeads.id, input.assignmentId),
        input.roleKey === "deputy_department_head" ? eq(institutionDepartmentHeads.deputyUserId, ctx.user.id) : eq(institutionDepartmentHeads.userId, ctx.user.id),
      )).limit(1);
      if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "Departmental Head assignment not found." });
      const currentStatus = input.roleKey === "deputy_department_head" ? assignment.deputyAssignmentStatus : assignment.assignmentStatus;
      if (currentStatus !== "pending_acceptance") throw new TRPCError({ code: "BAD_REQUEST", message: "This Departmental Head assignment is not awaiting a response." });
      if (input.response === "decline" && !input.declineReason) throw new TRPCError({ code: "BAD_REQUEST", message: "Provide a reason when declining the role." });
      await db.update(institutionDepartmentHeads).set(input.roleKey === "deputy_department_head"
        ? (input.response === "accept" ? { deputyAssignmentStatus: "active" as const, deputyAcceptedAt: new Date(), deputyDeclinedAt: null, deputyDeclineReason: null, updatedAt: new Date() } : { deputyAssignmentStatus: "declined" as const, deputyAcceptedAt: null, deputyDeclinedAt: new Date(), deputyDeclineReason: input.declineReason, updatedAt: new Date() })
        : (input.response === "accept" ? { assignmentStatus: "active" as const, acceptedAt: new Date(), declinedAt: null, declineReason: null, updatedAt: new Date() } : { assignmentStatus: "declined" as const, acceptedAt: null, declinedAt: new Date(), declineReason: input.declineReason, activeAssignmentKey: null, updatedAt: new Date(), ...endDeputyWithHeadValues() })
      ).where(eq(institutionDepartmentHeads.id, assignment.id));
      if (input.roleKey === "department_head" && input.response === "decline" && assignment.deputyUserId != null && assignment.deputyAssignmentStatus !== "ended" && assignment.deputyAssignmentStatus !== "declined") {
        await notifyHeadRoleEnded(db, { userId: assignment.deputyUserId, institutionId: assignment.institutionalAccountId, departmentId: assignment.departmentId, assignmentId: assignment.id, deputy: true, reason: "The Departmental Head appointment was declined." });
      }
      const headDeputy = input.roleKey === "deputy_department_head";
      await notifyAppointerOfRoleResponse(db, {
        appointerUserId: headDeputy ? (assignment.deputyAssignedByUserId ?? assignment.assignedByUserId) : assignment.assignedByUserId,
        responderUserId: ctx.user.id,
        institutionId: assignment.institutionalAccountId,
        departmentId: assignment.departmentId,
        assignmentId: assignment.id,
        roleKey: input.roleKey,
        roleLabel: headDeputy ? "Deputy Departmental Head" : "Departmental Head",
        response: input.response,
        declineReason: input.declineReason,
        actionUrl: `/institution?institutionId=${assignment.institutionalAccountId}&section=accountability`,
      });
      return { success: true as const, assignmentStatus: input.response === "accept" ? "active" as const : "declined" as const };
    }),

  /** Institution administrator ends an appointment without deleting history. */
  /**
   * Away cover. The accepted Head (or an administrator, or the Nursing Division) sets the dates the
   * Head is away, or clears them. The Deputy works alongside the Head at all times; during these
   * dates the Deputy shows as acting head. The Deputy is told, and so is the Head when someone else sets it.
   */
  setDepartmentHeadAway: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      assignmentId: z.number().int().positive(),
      awayFrom: z.string().trim().max(10).nullable(),
      awayUntil: z.string().trim().max(10).nullable(),
      note: z.string().trim().max(200).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionScopedAccess(db, ctx.user, input.institutionId);
      const [assignment] = await db
        .select()
        .from(institutionDepartmentHeads)
        .where(and(
          eq(institutionDepartmentHeads.id, input.assignmentId),
          eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
        ))
        .limit(1);
      // Same authority as choosing the Deputy: the accepted Head of this department, an administrator or the Nursing Division.
      await assertCanManageDepartmentHead(db, ctx.user, input.institutionId, assignment?.departmentId ?? undefined, "deputy");
      if (!assignment || assignment.assignmentStatus !== "active") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Away dates can be set only for a Head who has accepted their appointment." });
      }
      const clearing = !input.awayFrom && !input.awayUntil;
      const today = nairobiToday();
      if (!clearing) {
        if (!input.awayFrom || !input.awayUntil) throw new TRPCError({ code: "BAD_REQUEST", message: "Give both the first day away and the last day away." });
        const problem = validateHeadAway(input.awayFrom, input.awayUntil, today);
        if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      }
      await db
        .update(institutionDepartmentHeads)
        .set(clearing
          ? { ...clearHeadAwayValues(), headAwaySetByUserId: ctx.user.id, headAwaySetAt: new Date(), updatedAt: new Date() }
          : { headAwayFrom: input.awayFrom, headAwayUntil: input.awayUntil, headAwayNote: input.note?.trim() || null, headAwaySetByUserId: ctx.user.id, headAwaySetAt: new Date(), updatedAt: new Date() })
        .where(eq(institutionDepartmentHeads.id, assignment.id));
      // Who set or cleared the dates, and when, is kept on the appointment (headAwaySetByUserId, headAwaySetAt).

      const wasAway = Boolean(assignment.headAwayFrom && assignment.headAwayUntil && headAwayState({ from: assignment.headAwayFrom, until: assignment.headAwayUntil }, today) !== "past");
      if (clearing && !wasAway) return { success: true as const, cleared: true as const };
      try {
        const place = await departmentPlace(db, input.institutionId, assignment.departmentId);
        const [headUser] = await db.select({ name: users.name, email: users.email }).from(users).where(eq(users.id, assignment.userId)).limit(1);
        const headName = headUser?.name?.trim() || headUser?.email || "Your Departmental Head";
        const period = clearing ? "" : `${formatAwayDate(input.awayFrom!)} to ${formatAwayDate(input.awayUntil!)}`;
        const recipients: Array<{ userId: number; title: string; body: string }> = [];
        if (assignment.deputyUserId && assignment.deputyAssignmentStatus === "active") {
          recipients.push(clearing
            ? { userId: assignment.deputyUserId, title: "Away cover cancelled", body: `${headName} is no longer marked away from ${place}, so you are not acting head. You still work alongside them as Deputy.` }
            : { userId: assignment.deputyUserId, title: "You will be acting head", body: `${headName} is away from ${place} ${period}. You show as acting head for those dates. You already have the same access to the department's team, rota, CPD sessions and drills.` });
        }
        if (ctx.user.id !== assignment.userId) {
          recipients.push({ userId: assignment.userId, title: clearing ? "Your away dates were cleared" : "Your away dates were set", body: clearing ? `Your away dates for ${place} were cleared.` : `You are marked away from ${place} ${period}. Your Deputy shows as acting head for those dates.` });
        }
        for (const recipient of recipients) {
          await db.insert(inAppNotifications).values({
            userId: recipient.userId,
            type: "institution_role_assignment",
            domain: "role",
            severity: "info",
            requiresAction: false,
            title: recipient.title,
            body: recipient.body.slice(0, 1000),
            actionUrl: "/my-shift?tab=team",
            relatedId: assignment.id,
            dataJson: JSON.stringify({ institutionId: input.institutionId, departmentId: assignment.departmentId, roleKey: "deputy_department_head", assignmentId: assignment.id, action: clearing ? "head_away_cleared" : "head_away_set" }),
            dedupeKey: `institution-role:head-away:${assignment.id}:${recipient.userId}:${clearing ? "cleared" : `${input.awayFrom}:${input.awayUntil}`}:${Date.now()}`,
            read: false,
          });
        }
      } catch (error) {
        console.error("[department-head] could not send the away-cover notice", error);
      }
      return { success: true as const, cleared: clearing };
    }),

  endDepartmentHead: protectedProcedure
    .input(
      z.object({
        institutionId: z.number().int().positive(),
        assignmentId: z.number().int().positive(),
        note: z.string().trim().min(3).max(500),
        role: z.enum(["primary", "deputy"]).default("primary"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await assertInstitutionScopedAccess(db, ctx.user, input.institutionId);
      const [assignment] = await db
        .select()
        .from(institutionDepartmentHeads)
        .where(
          and(
            eq(institutionDepartmentHeads.id, input.assignmentId),
            eq(
              institutionDepartmentHeads.institutionalAccountId,
              input.institutionId
            ),
          )
        )
        .limit(1);
      // Checked against the appointment's own department: a Head may end their Deputy, and only an
      // administrator may end the Nursing Division's Head. Unknown appointments fail the same way.
      await assertCanManageDepartmentHead(db, ctx.user, input.institutionId, assignment?.departmentId ?? undefined, input.role);
      if (!assignment || (input.role === "primary" && assignment.assignmentStatus === "ended"))
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Departmental Head appointment not found.",
        });
      if (input.role === "deputy") {
        if (assignment.deputyUserId == null || assignment.deputyAssignmentStatus === "ended") {
          throw new TRPCError({ code: "NOT_FOUND", message: "Active Deputy Departmental Head appointment not found." });
        }
        await db.update(institutionDepartmentHeads).set({
          deputyAssignmentStatus: "ended",
          deputyUserId: null,
          deputyAcceptedAt: null,
          deputyDeclinedAt: null,
          deputyDeclineReason: null,
          updatedAt: new Date(),
        }).where(and(eq(institutionDepartmentHeads.id, assignment.id), eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId)));
        await db.insert(institutionDepartmentHeadEvents).values({
          institutionalAccountId: input.institutionId,
          departmentId: assignment.departmentId,
          assignmentId: assignment.id,
          eventType: "ended",
          previousUserId: assignment.deputyUserId,
          currentUserId: null,
          actorUserId: ctx.user.id,
          note: `Deputy ended: ${input.note}`,
        });
        await notifyHeadRoleEnded(db, { userId: assignment.deputyUserId, institutionId: input.institutionId, departmentId: assignment.departmentId, assignmentId: assignment.id, deputy: true, reason: `Reason given: ${input.note}` });
        return { success: true as const };
      }
      await db.transaction(async tx => {
        await tx
          .update(institutionDepartmentHeads)
          .set({
            assignmentStatus: "ended",
            activeAssignmentKey: null,
            endedAt: new Date(),
            updatedAt: new Date(),
            // A Deputy holds authority only under a live Head appointment.
            ...endDeputyWithHeadValues(),
          })
          .where(and(
            eq(institutionDepartmentHeads.id, assignment.id),
            eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId),
            ne(institutionDepartmentHeads.assignmentStatus, "ended"),
          ));
        await tx.insert(institutionDepartmentHeadEvents).values({
          institutionalAccountId: input.institutionId,
          departmentId: assignment.departmentId,
          assignmentId: assignment.id,
          eventType: "ended",
          previousUserId: assignment.userId,
          currentUserId: null,
          actorUserId: ctx.user.id,
          note: input.note,
        });
      });
      await notifyHeadRoleEnded(db, { userId: assignment.userId, institutionId: input.institutionId, departmentId: assignment.departmentId, assignmentId: assignment.id, deputy: false, reason: `Reason given: ${input.note}` });
      if (assignment.deputyUserId != null && assignment.deputyAssignmentStatus !== "ended" && assignment.deputyAssignmentStatus !== "declined") {
        await notifyHeadRoleEnded(db, { userId: assignment.deputyUserId, institutionId: input.institutionId, departmentId: assignment.departmentId, assignmentId: assignment.id, deputy: true, reason: "The Departmental Head appointment it supported has ended." });
      }
      return { success: true as const };
    }),
});
