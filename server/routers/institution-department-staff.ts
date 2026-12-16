import { TRPCError } from "@trpc/server";
import { and, asc, eq, isNull, like, notInArray, or, ne } from "drizzle-orm";
import { z } from "zod";
import { facilityDepartments, institutionalStaffMembers } from "../../drizzle/schema";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { assertInstitutionScope } from "../lib/institution-scope";
import { INTERN_DESIGNATIONS } from "../lib/intern-placements";
import { recordStaffDeparture } from "../lib/department-departure";

const notIntern = or(isNull(institutionalStaffMembers.designation), notInArray(institutionalStaffMembers.designation, [...INTERN_DESIGNATIONS]));
/** Someone whose institution link was ended (they left, or were removed) is not part of a department any more, even if the roster row was kept. */
const stillLinked = or(isNull(institutionalStaffMembers.facilityLinkStatus), ne(institutionalStaffMembers.facilityLinkStatus, "rejected"));

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
  return db;
}

/** Department people lists for the leaders who look after them. Interns are never listed here: they are placed, not assigned. */
export const institutionDepartmentStaffRouter = router({
  list: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), departmentId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      if (scope.departmentIds != null && !scope.departmentIds.includes(input.departmentId)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "That department is outside your appointed scope." });
      }
      return db.select({ id: institutionalStaffMembers.id, name: institutionalStaffMembers.staffName, role: institutionalStaffMembers.staffRole, hasAccount: institutionalStaffMembers.userId, userId: institutionalStaffMembers.userId })
        .from(institutionalStaffMembers)
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), eq(institutionalStaffMembers.facilityDepartmentId, input.departmentId), isNull(institutionalStaffMembers.removedAt), stillLinked, notIntern))
        .orderBy(asc(institutionalStaffMembers.staffName))
        .then(rows => rows.map(row => ({ id: row.id, name: row.name, role: row.role, hasAccount: row.hasAccount != null, userId: row.userId })));
    }),

  /** Find someone registered in another department, to bring into this one. Names and current department only. */
  findElsewhere: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), departmentId: z.number().int().positive(), query: z.string().trim().min(2).max(80) }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      const leads = scope.kind === "admin" || scope.kind === "chair" || (scope.head && scope.departmentIds?.includes(input.departmentId));
      if (!leads) throw new TRPCError({ code: "FORBIDDEN", message: "Only the Head or Deputy of this department can bring someone in." });
      const q = `%${input.query.replace(/[%_]/g, "")}%`;
      return db.select({ id: institutionalStaffMembers.id, name: institutionalStaffMembers.staffName, role: institutionalStaffMembers.staffRole, department: facilityDepartments.departmentName, labelDepartment: institutionalStaffMembers.department })
        .from(institutionalStaffMembers)
        .leftJoin(facilityDepartments, eq(facilityDepartments.id, institutionalStaffMembers.facilityDepartmentId))
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), isNull(institutionalStaffMembers.removedAt), stillLinked, notIntern, like(institutionalStaffMembers.staffName, q), or(isNull(institutionalStaffMembers.facilityDepartmentId), ne(institutionalStaffMembers.facilityDepartmentId, input.departmentId))))
        .orderBy(asc(institutionalStaffMembers.staffName))
        .limit(15)
        .then(rows => rows.map(row => ({ id: row.id, name: row.name, role: row.role, currentDepartment: row.department ?? row.labelDepartment ?? "No department" })));
    }),
  /**
   * A Head or Deputy records that someone has resigned or left the hospital. Ends their access, appointments and future duties
   * and keeps all history. Moving someone to another department is a different action (reallocate), not this one.
   */
  recordDeparture: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      staffMemberId: z.number().int().positive(),
      reason: z.string().trim().min(10, "Say why, in at least 10 characters. For example: resigned, last day 30 November.").max(1000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const scope = await assertInstitutionScope(db, ctx.user, input.institutionId, "any");
      return recordStaffDeparture(db, scope, ctx.user, input);
    }),
});
