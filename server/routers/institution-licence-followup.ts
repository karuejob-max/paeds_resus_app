import { z } from "zod";
import { and, asc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { institutionalStaffMembers, professionalCredentials } from "../../drizzle/schema";
import { certificateReviewFlags, courseLabel } from "../../shared/life-support-courses";
import { activeStaffCondition } from "../lib/institution-active-member";
import { getCredentialAccess } from "./institution-accountability";
import {
  buildLicenceFollowUp,
  getInstitutionLicenceDeadline,
  getMyLicenceTasks,
  loadStaffLicenceRows,
  remindMissingLicences,
  setLicenceDeadline,
} from "../lib/institution-licence-followup";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
  return db;
}

const institutionInput = z.object({ institutionId: z.number().int().positive() });

export const institutionLicenceFollowupRouter = router({
  /** The signed-in provider's own licence to-do, one entry per institution that needs something. */
  myTasks: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    return getMyLicenceTasks(db, ctx.user.id);
  }),

  /** Null when the caller has no credential responsibility here, so the panel can hide itself. */
  summary: protectedProcedure.input(institutionInput).query(async ({ ctx, input }) => {
    const db = await requireDb();
    let access;
    try {
      access = await getCredentialAccess(db, ctx.user, input.institutionId);
    } catch (error) {
      if (error instanceof TRPCError && error.code === "FORBIDDEN") return null;
      throw error;
    }
    const deadline = await getInstitutionLicenceDeadline(db, input.institutionId);
    const rows = await loadStaffLicenceRows(db, input.institutionId, access.departmentIds);
    const { counts, people } = buildLicenceFollowUp(rows, deadline);
    return {
      role: access.role,
      canSetDeadline: access.role === "institution_admin",
      deadline,
      counts,
      people: people
        .filter((person) => person.mustAct || person.identityMissing || person.state === "expiring" || person.state === "pending_review")
        .sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.name.localeCompare(b.name))
        .slice(0, 300),
    };
  }),

  /** Pending licences the caller may review, oldest first. Empty when the caller cannot review evidence. */
  pendingLicences: protectedProcedure.input(institutionInput).query(async ({ ctx, input }) => {
    const db = await requireDb();
    let access;
    try {
      access = await getCredentialAccess(db, ctx.user, input.institutionId);
    } catch (error) {
      if (error instanceof TRPCError && error.code === "FORBIDDEN") return [];
      throw error;
    }
    if (!access.canViewEvidence) return [];
    const rows = await db
      .select({
        credentialId: professionalCredentials.id,
        name: institutionalStaffMembers.staffName,
        department: institutionalStaffMembers.department,
        departmentId: institutionalStaffMembers.facilityDepartmentId,
        cadre: professionalCredentials.cadre,
        issuer: professionalCredentials.issuer,
        jurisdiction: professionalCredentials.jurisdiction,
        credentialNumber: professionalCredentials.credentialNumber,
        issuedAt: professionalCredentials.issuedAt,
        expiresAt: professionalCredentials.expiresAt,
        submittedAt: professionalCredentials.createdAt,
        evidenceUploaded: professionalCredentials.evidenceKey,
        credentialType: professionalCredentials.credentialType,
        courseCode: professionalCredentials.courseCode,
        courseName: professionalCredentials.courseName,
      })
      .from(professionalCredentials)
      .innerJoin(institutionalStaffMembers, eq(institutionalStaffMembers.userId, professionalCredentials.userId))
      .where(
        and(
          eq(institutionalStaffMembers.institutionalAccountId, input.institutionId),
          activeStaffCondition(),
          inArray(professionalCredentials.credentialType, ["regulatory_license", "external_aha_bls", "external_aha_acls", "external_aha_pals", "external_aha_nrp", "external_aha_other"]),
          eq(professionalCredentials.status, "pending"),
        ),
      )
      .orderBy(asc(professionalCredentials.createdAt))
      .limit(400);
    const seen = new Set<number>();
    return rows
      .filter((row) => !access.departmentIds || (row.departmentId != null && access.departmentIds.includes(row.departmentId)))
      .filter((row) => (seen.has(row.credentialId) ? false : (seen.add(row.credentialId), true)))
      .map(({ evidenceUploaded, departmentId: _departmentId, ...row }) => {
        const isLicence = row.credentialType === "regulatory_license";
        const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
        return {
          ...row,
          evidenceUploaded: evidenceUploaded != null,
          kind: isLicence ? ("licence" as const) : ("certificate" as const),
          courseLabel: isLicence ? null : courseLabel(row.credentialType, row.courseCode, row.courseName),
          flags: isLicence ? [] : certificateReviewFlags({ credentialType: row.credentialType, courseCode: row.courseCode, issuedAt: iso(row.issuedAt), expiresAt: iso(row.expiresAt) }, new Date().toISOString().slice(0, 10)),
        };
      });
  }),

  setDeadline: protectedProcedure
    .input(institutionInput.extend({ deadline: z.coerce.date().nullable(), notifyStaff: z.boolean().default(true) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getCredentialAccess(db, ctx.user, input.institutionId);
      if (access.role !== "institution_admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution administrator can set the licence deadline." });
      }
      return setLicenceDeadline(db, { institutionId: input.institutionId, actorUserId: ctx.user.id, deadline: input.deadline, notifyStaff: input.notifyStaff });
    }),

  remindMissing: protectedProcedure.input(institutionInput).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await getCredentialAccess(db, ctx.user, input.institutionId);
    return remindMissingLicences(db, { institutionId: input.institutionId, departmentIds: access.departmentIds });
  }),
});
