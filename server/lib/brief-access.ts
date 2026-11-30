import { TRPCError } from "@trpc/server";
import { and, eq, or } from "drizzle-orm";
import { institutionDepartmentHeads, institutionDepartmentResponseCoordinators, institutionEducationCoordinators } from "../../drizzle/schema";
import type { getDb } from "../db";
import { getRotaAccess } from "./duty-rota-service";
import { assertInstitutionProductRole } from "./institution-product-roles";
import type { BriefFocus } from "../../shared/readiness-brief";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type BriefUser = { id: number; role?: string | null; email?: string | null };

export interface BriefAccess {
  /** null means the whole institution. */
  departmentIds: number[] | null;
  focus: BriefFocus;
  /** The role the person holds, in words, for the top of the brief. */
  roleLabel: string;
}

/** Pure part, so the rule is testable: which view does this set of roles earn? */
export function resolveBriefAccess(r: {
  admin: boolean; institutionErco: boolean; institutionCpd: boolean;
  headDepartments: number[]; ercoDepartments: number[]; cpdDepartments: number[];
}): BriefAccess | null {
  if (r.admin) return { departmentIds: null, focus: "all", roleLabel: "Administrator" };
  const dept = [...new Set([...r.headDepartments, ...r.ercoDepartments, ...r.cpdDepartments])];
  // Someone who is both institution-wide and department-level keeps the narrower scope: never more data than their department role gives.
  if (dept.length) {
    const kinds = [r.headDepartments.length > 0, r.ercoDepartments.length > 0, r.cpdDepartments.length > 0];
    const focus: BriefFocus = r.headDepartments.length || kinds.filter(Boolean).length > 1 ? "all" : r.ercoDepartments.length ? "emergency" : "learning";
    const roleLabel = r.headDepartments.length ? "Department head or deputy" : r.ercoDepartments.length && r.cpdDepartments.length ? "Department ERCo and CPD coordinator" : r.ercoDepartments.length ? "Department ERCo or deputy" : "Department CPD coordinator or deputy";
    return { departmentIds: dept, focus, roleLabel };
  }
  if (r.institutionErco && r.institutionCpd) return { departmentIds: null, focus: "all", roleLabel: "Institution ERCo and CPD coordinator" };
  if (r.institutionErco) return { departmentIds: null, focus: "emergency", roleLabel: "Institution ERCo" };
  if (r.institutionCpd) return { departmentIds: null, focus: "learning", roleLabel: "Institution CPD coordinator" };
  return null;
}

async function hasProductRole(db: Db, user: BriefUser, institutionId: number, product: "iers" | "cpd_portal", keys: Array<"iers_chair" | "iers_governance" | "iers_coordinator" | "cpd_coordinator" | "cpd_education_coordinator">): Promise<boolean> {
  try {
    const role = await assertInstitutionProductRole(db, user as never, institutionId, product, keys);
    return role.roleKey !== "legacy_fallback";
  } catch (error) {
    if (error instanceof TRPCError && ["FORBIDDEN", "PRECONDITION_FAILED"].includes(error.code)) return false;
    throw error;
  }
}

/** Who may see a readiness brief for this institution, which departments, and which view. Never grants rota management. */
export async function getBriefAccess(db: Db, user: BriefUser, institutionId: number): Promise<BriefAccess | null> {
  const rota = await getRotaAccess(db, user, institutionId);
  if (rota?.role === "institution_admin") return resolveBriefAccess({ admin: true, institutionErco: false, institutionCpd: false, headDepartments: [], ercoDepartments: [], cpdDepartments: [] });

  const [institutionCpd, heads, ercos, educators] = await Promise.all([
    hasProductRole(db, user, institutionId, "cpd_portal", ["cpd_coordinator", "cpd_education_coordinator"]),
    db.select({ id: institutionDepartmentHeads.departmentId }).from(institutionDepartmentHeads).where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      or(
        and(eq(institutionDepartmentHeads.userId, user.id), eq(institutionDepartmentHeads.assignmentStatus, "active")),
        and(eq(institutionDepartmentHeads.deputyUserId, user.id), eq(institutionDepartmentHeads.deputyAssignmentStatus, "active")),
      ))),
    db.select({ id: institutionDepartmentResponseCoordinators.departmentId }).from(institutionDepartmentResponseCoordinators).where(and(
      eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
      eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"),
      or(
        eq(institutionDepartmentResponseCoordinators.coordinatorUserId, user.id),
        eq(institutionDepartmentResponseCoordinators.backupUserId, user.id),
        and(eq(institutionDepartmentResponseCoordinators.deputyUserId, user.id), eq(institutionDepartmentResponseCoordinators.deputyAssignmentStatus, "active")),
      ))),
    db.select({ id: institutionEducationCoordinators.departmentId }).from(institutionEducationCoordinators).where(and(
      eq(institutionEducationCoordinators.institutionalAccountId, institutionId),
      or(
        and(eq(institutionEducationCoordinators.userId, user.id), eq(institutionEducationCoordinators.assignmentStatus, "active")),
        and(eq(institutionEducationCoordinators.deputyUserId, user.id), eq(institutionEducationCoordinators.deputyAssignmentStatus, "active")),
      ))),
  ]);
  return resolveBriefAccess({
    admin: false,
    institutionErco: rota?.role === "iers_governance",
    institutionCpd,
    headDepartments: heads.map(r => r.id),
    ercoDepartments: ercos.map(r => r.id),
    cpdDepartments: educators.map(r => r.id),
  });
}
