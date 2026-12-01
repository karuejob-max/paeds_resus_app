import { and, eq, or } from "drizzle-orm";
import {
  facilityDepartments,
  institutionDepartmentHeads,
  institutionHospitalCovers,
} from "../../drizzle/schema";
import { isNursingDivisionName } from "../../shared/nursing-division";
import type { AppDb } from "./institution-access";

/** The institution's Nursing Division department, if it has one. */
export async function findNursingDivisionDepartment(
  db: AppDb,
  institutionId: number
): Promise<{ id: number; departmentName: string } | null> {
  const rows = await db
    .select({
      id: facilityDepartments.id,
      departmentName: facilityDepartments.departmentName,
    })
    .from(facilityDepartments)
    .where(
      and(
        eq(facilityDepartments.institutionId, institutionId),
        eq(facilityDepartments.isActive, true)
      )
    );
  return rows.find(r => isNursingDivisionName(r.departmentName)) ?? null;
}

/**
 * Division administrators (the Director of Nursing, the Deputy DNS and Hospital Covers) can read and write every nursing role and
 * record in the institution, the same as a head would for their own ward.
 */
export async function isNursingDivisionAdministrator(
  db: AppDb,
  userId: number,
  institutionId: number
): Promise<boolean> {
  const division = await findNursingDivisionDepartment(db, institutionId);
  if (division) {
    const [head] = await db
      .select({ id: institutionDepartmentHeads.id })
      .from(institutionDepartmentHeads)
      .where(
        and(
          eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
          eq(institutionDepartmentHeads.departmentId, division.id),
          or(
            and(
              eq(institutionDepartmentHeads.userId, userId),
              eq(institutionDepartmentHeads.assignmentStatus, "active")
            ),
            and(
              eq(institutionDepartmentHeads.deputyUserId, userId),
              eq(institutionDepartmentHeads.deputyAssignmentStatus, "active")
            )
          )
        )
      )
      .limit(1);
    if (head) return true;
  }
  try {
    const [cover] = await db
      .select({ id: institutionHospitalCovers.id })
      .from(institutionHospitalCovers)
      .where(
        and(
          eq(institutionHospitalCovers.institutionId, institutionId),
          eq(institutionHospitalCovers.userId, userId),
          eq(institutionHospitalCovers.status, "active")
        )
      )
      .limit(1);
    return Boolean(cover);
  } catch {
    return false; // table not migrated yet
  }
}
