import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { facilityDepartments, institutionInternPlacements, institutionalStaffMembers } from "../../drizzle/schema";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { INTERN_DESIGNATIONS } from "../lib/institution-learning-analytics";
import { assertInstitutionScope, type InstitutionScope } from "../lib/institution-scope";
import { placementState, placementsOverlap, validatePlacementDates } from "../lib/intern-placements";

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
  return db;
}

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
const inScope = (scope: InstitutionScope, departmentId: number) => scope.departmentIds == null || scope.departmentIds.includes(departmentId);

/** Who may place or release an intern in a department: administrators, chairs, and that department's Head or Deputy. */
function assertCanPlace(scope: InstitutionScope, departmentId: number) {
  const allowed = scope.kind === "admin" || scope.kind === "chair" || (scope.head && inScope(scope, departmentId));
  if (!allowed) throw new TRPCError({ code: "FORBIDDEN", message: "Only an administrator, a chair, or this department's Head or Deputy can place interns here." });
}

export const institutionInternsRouter = router({
  /** Rotations the caller may see: everything for admins and chairs, their own department for department roles. */
  list: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), departmentId: z.number().int().positive().optional(), includePast: z.boolean().default(false) }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      const rows = await db.select().from(institutionInternPlacements).where(and(
        eq(institutionInternPlacements.institutionalAccountId, input.institutionId),
        ...(input.departmentId ? [eq(institutionInternPlacements.departmentId, input.departmentId)] : []),
      )).orderBy(asc(institutionInternPlacements.startDate));
      const visible = rows.filter(row => inScope(scope, row.departmentId));
      const staffIds = Array.from(new Set(visible.flatMap(row => [row.staffMemberId, row.supervisorStaffMemberId].filter((id): id is number => id != null))));
      const deptIds = Array.from(new Set(visible.map(row => row.departmentId)));
      const [staff, depts] = await Promise.all([
        staffIds.length ? db.select({ id: institutionalStaffMembers.id, name: institutionalStaffMembers.staffName, designation: institutionalStaffMembers.designation, certificationStatus: institutionalStaffMembers.certificationStatus, phaseStatus: institutionalStaffMembers.phaseStatus }).from(institutionalStaffMembers).where(inArray(institutionalStaffMembers.id, staffIds)) : [],
        deptIds.length ? db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments).where(inArray(facilityDepartments.id, deptIds)) : [],
      ]);
      const staffById = new Map(staff.map(row => [row.id, row]));
      const deptById = new Map(depts.map(row => [row.id, row.name]));
      const now = today();
      return visible
        .map(row => ({
          id: row.id,
          departmentId: row.departmentId,
          departmentName: deptById.get(row.departmentId) ?? "Department",
          staffMemberId: row.staffMemberId,
          internName: staffById.get(row.staffMemberId)?.name ?? "Intern",
          designation: staffById.get(row.staffMemberId)?.designation ?? null,
          lifeSupportStatus: staffById.get(row.staffMemberId)?.certificationStatus ?? null,
          startDate: row.startDate,
          endDate: row.endDate,
          supervisorStaffMemberId: row.supervisorStaffMemberId,
          supervisorName: row.supervisorStaffMemberId ? staffById.get(row.supervisorStaffMemberId)?.name ?? null : null,
          notes: row.notes,
          state: placementState(row, now),
        }))
        .filter(row => input.includePast || row.state === "current" || row.state === "upcoming");
    }),

  /** Interns and possible supervisors to pick from. */
  candidates: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), departmentId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      const staff = await db.select({ id: institutionalStaffMembers.id, name: institutionalStaffMembers.staffName, designation: institutionalStaffMembers.designation, departmentId: institutionalStaffMembers.facilityDepartmentId, role: institutionalStaffMembers.staffRole })
        .from(institutionalStaffMembers)
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), isNull(institutionalStaffMembers.removedAt)));
      const isIntern = (designation: string | null) => designation != null && (INTERN_DESIGNATIONS as readonly string[]).includes(designation);
      const interns = staff.filter(row => isIntern(row.designation)).map(({ id, name, designation }) => ({ id, name, designation }));
      const supervisors = staff
        .filter(row => !isIntern(row.designation) && (input.departmentId ? row.departmentId === input.departmentId : scope.departmentIds == null || (row.departmentId != null && scope.departmentIds.includes(row.departmentId))))
        .map(({ id, name, role }) => ({ id, name, role }));
      return { interns, supervisors };
    }),

  create: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      staffMemberId: z.number().int().positive(),
      departmentId: z.number().int().positive(),
      startDate: z.string(),
      endDate: z.string(),
      supervisorStaffMemberId: z.number().int().positive().optional(),
      notes: z.string().trim().max(1000).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      assertCanPlace(scope, input.departmentId);
      const dateError = validatePlacementDates(input.startDate, input.endDate);
      if (dateError) throw new TRPCError({ code: "BAD_REQUEST", message: dateError });
      const [dept] = await db.select({ id: facilityDepartments.id }).from(facilityDepartments).where(and(eq(facilityDepartments.id, input.departmentId), eq(facilityDepartments.institutionId, input.institutionId))).limit(1);
      if (!dept) throw new TRPCError({ code: "BAD_REQUEST", message: "That department does not belong to this institution." });
      const [intern] = await db.select({ id: institutionalStaffMembers.id, designation: institutionalStaffMembers.designation }).from(institutionalStaffMembers).where(and(eq(institutionalStaffMembers.id, input.staffMemberId), eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), isNull(institutionalStaffMembers.removedAt))).limit(1);
      if (!intern || !(INTERN_DESIGNATIONS as readonly string[]).includes(intern.designation ?? "")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a person on your roster whose designation is an intern (NOI, COI or MOI)." });
      }
      const existing = await db.select().from(institutionInternPlacements).where(and(eq(institutionInternPlacements.staffMemberId, input.staffMemberId), isNull(institutionInternPlacements.cancelledAt)));
      const clash = existing.find(row => placementsOverlap(row, input));
      if (clash) throw new TRPCError({ code: "CONFLICT", message: `This intern is already placed from ${clash.startDate} to ${clash.endDate}. Release that rotation first or choose different dates.` });
      const [created] = await db.insert(institutionInternPlacements).values({
        institutionalAccountId: input.institutionId,
        staffMemberId: input.staffMemberId,
        departmentId: input.departmentId,
        startDate: input.startDate,
        endDate: input.endDate,
        supervisorStaffMemberId: input.supervisorStaffMemberId ?? null,
        notes: input.notes ?? null,
        createdByUserId: ctx.user.id,
      }).$returningId();
      return { id: created.id };
    }),

  setSupervisor: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), placementId: z.number().int().positive(), supervisorStaffMemberId: z.number().int().positive().nullable() }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      const [row] = await db.select().from(institutionInternPlacements).where(and(eq(institutionInternPlacements.id, input.placementId), eq(institutionInternPlacements.institutionalAccountId, input.institutionId))).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Placement not found." });
      const mayEdit = scope.kind === "admin" || scope.kind === "chair" || ((scope.head || scope.erco) && inScope(scope, row.departmentId));
      if (!mayEdit) throw new TRPCError({ code: "FORBIDDEN", message: "Only this department's Head, Deputy or ERCo can choose the supervisor." });
      await db.update(institutionInternPlacements).set({ supervisorStaffMemberId: input.supervisorStaffMemberId }).where(eq(institutionInternPlacements.id, row.id));
      return { success: true };
    }),

  /** Release an intern early or cancel a planned rotation. The record is kept for history. */
  cancel: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), placementId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      const [row] = await db.select().from(institutionInternPlacements).where(and(eq(institutionInternPlacements.id, input.placementId), eq(institutionInternPlacements.institutionalAccountId, input.institutionId))).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Placement not found." });
      assertCanPlace(scope, row.departmentId);
      await db.update(institutionInternPlacements).set({ cancelledAt: new Date() }).where(eq(institutionInternPlacements.id, row.id));
      return { success: true };
    }),
});
