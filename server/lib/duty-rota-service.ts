import { TRPCError } from "@trpc/server";
import { and, eq, inArray, isNull, or } from "drizzle-orm";
import {
  certificates,
  facilityDepartments,
  professionalCredentials,
  institutionDepartmentHeads,
  institutionDepartmentResponseCoordinators,
  institutionDutyNameAliases,
  institutionDutyShiftCodes,
  institutionalStaffMembers,
} from "../../drizzle/schema";
import {
  DEFAULT_SHIFT_CODES,
  type DirectoryPerson,
  type ShiftCodeDef,
} from "../../shared/duty-rota";
import type { AppDb } from "./institution-access";
import { isInstitutionAdmin } from "./institution-access";
import { activeStaffCondition } from "./institution-active-member";
import { assertInstitutionProductRole } from "./institution-product-roles";
import { resolveInstitutionScope } from "./institution-scope";
import { getWorkspaceLens } from "./workspace-lens";

export interface RotaAccess {
  role: "institution_admin" | "iers_governance" | "department_lead";
  /** null = every department in the institution. */
  departmentIds: number[] | null;
}

/**
 * Who may upload rotas and see who is on duty: account admins and IERS governance see every
 * department; a department head, deputy, or active ERCo/backup sees only their own department.
 * Returns null for everyone else (they only ever see their own shifts).
 */
import { isNursingDivisionAdministrator } from "./nursing-division";

export async function getRotaAccess(db: AppDb, user: { id: number; role?: string | null; email?: string | null }, institutionId: number): Promise<RotaAccess | null> {
  const full = await getFullRotaAccess(db, user, institutionId);
  const lens = getWorkspaceLens();
  if (!full || !lens || lens.i !== institutionId) return full;
  // The workspace the person chose narrows what they see: an ERCo working as ERCo sees her own department, not every rota.
  const scope = await resolveInstitutionScope(db, { ...user, email: user.email ?? null } as never, institutionId);
  if (scope.kind === "admin") return full;
  if (scope.kind === "chair") return scope.iersChair ? { role: "iers_governance", departmentIds: null } : null;
  if (scope.kind === "department" && (scope.head || scope.erco)) {
    const own = scope.departmentIds ?? [];
    const ids = full.departmentIds == null ? own : own.filter(id => full.departmentIds!.includes(id));
    return ids.length ? { role: "department_lead", departmentIds: ids } : null;
  }
  return null;
}

async function getFullRotaAccess(db: AppDb, user: { id: number; role?: string | null; email?: string | null }, institutionId: number): Promise<RotaAccess | null> {
  if (user.role === "admin" || (await isInstitutionAdmin(db, user.id, institutionId))) {
    return { role: "institution_admin", departmentIds: null };
  }
  try {
    const role = await assertInstitutionProductRole(db, user as any, institutionId, "iers", ["iers_chair", "iers_governance", "iers_coordinator"]);
    if (role.roleKey !== "legacy_fallback") return { role: "iers_governance", departmentIds: null };
  } catch (error) {
    if (!(error instanceof TRPCError) || !["FORBIDDEN", "PRECONDITION_FAILED"].includes(error.code)) throw error;
  }

  if (await isNursingDivisionAdministrator(db, user.id, institutionId)) return { role: "iers_governance", departmentIds: null };

  const heads = await db
    .select({ departmentId: institutionDepartmentHeads.departmentId })
    .from(institutionDepartmentHeads)
    .where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      or(
        and(eq(institutionDepartmentHeads.userId, user.id), eq(institutionDepartmentHeads.assignmentStatus, "active")),
        and(eq(institutionDepartmentHeads.deputyUserId, user.id), eq(institutionDepartmentHeads.deputyAssignmentStatus, "active")),
      ),
    ));
  const ercos = await db
    .select({ departmentId: institutionDepartmentResponseCoordinators.departmentId })
    .from(institutionDepartmentResponseCoordinators)
    .where(and(
      eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
      eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"),
      or(
        eq(institutionDepartmentResponseCoordinators.coordinatorUserId, user.id),
        eq(institutionDepartmentResponseCoordinators.backupUserId, user.id),
        and(eq(institutionDepartmentResponseCoordinators.deputyUserId, user.id), eq(institutionDepartmentResponseCoordinators.deputyAssignmentStatus, "active")),
      ),
    ));
  const ids = [...new Set([...heads, ...ercos].map(row => row.departmentId))];
  return ids.length ? { role: "department_lead", departmentIds: ids } : null;
}

export function assertCanManageDepartmentRota(access: RotaAccess | null, departmentId: number): asserts access is RotaAccess {
  if (!access || (access.departmentIds && !access.departmentIds.includes(departmentId))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the department head, its ERCo, or an institution administrator can manage this department's rota." });
  }
}

export async function loadDirectory(db: AppDb, institutionId: number): Promise<DirectoryPerson[]> {
  const rows = await db
    .select({ id: institutionalStaffMembers.id, userId: institutionalStaffMembers.userId, name: institutionalStaffMembers.staffName, departmentId: institutionalStaffMembers.facilityDepartmentId })
    .from(institutionalStaffMembers)
    .where(and(eq(institutionalStaffMembers.institutionalAccountId, institutionId), isNull(institutionalStaffMembers.removedAt), activeStaffCondition()));
  return rows.map(row => ({ staffMemberId: row.id, userId: row.userId, name: row.name, departmentId: row.departmentId }));
}

export async function loadAliases(db: AppDb, institutionId: number): Promise<Map<string, number>> {
  const rows = await db
    .select({ key: institutionDutyNameAliases.aliasKey, id: institutionDutyNameAliases.staffMemberId })
    .from(institutionDutyNameAliases)
    .where(eq(institutionDutyNameAliases.institutionId, institutionId));
  return new Map(rows.map(row => [row.key, row.id]));
}

/** The institution's saved legend, or the starting legend before anyone has customised it. */
export async function loadLegend(db: AppDb, institutionId: number): Promise<{ legend: ShiftCodeDef[]; isDefault: boolean }> {
  const rows = await db.select().from(institutionDutyShiftCodes).where(eq(institutionDutyShiftCodes.institutionId, institutionId));
  if (rows.length === 0) return { legend: DEFAULT_SHIFT_CODES, isDefault: true };
  return {
    isDefault: false,
    legend: rows.map(row => ({
      code: row.code,
      label: row.label,
      kind: row.kind,
      startTime: row.startTime ?? undefined,
      endTime: row.endTime ?? undefined,
      endDayOffset: (row.endDayOffset ? 1 : 0) as 0 | 1,
    })),
  };
}

export async function loadActiveDepartments(db: AppDb, institutionId: number, only: number[] | null) {
  const rows = await db
    .select({ id: facilityDepartments.id, name: facilityDepartments.departmentName, requirement: facilityDepartments.lifeSupportRequirement })
    .from(facilityDepartments)
    .where(and(eq(facilityDepartments.institutionId, institutionId), eq(facilityDepartments.isActive, true), only ? inArray(facilityDepartments.id, only) : undefined));
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

export type LifeSupportFamily = "bls" | "acls" | "pals" | "nrp";
const FAMILIES: LifeSupportFamily[] = ["bls", "acls", "pals", "nrp"];

/**
 * Which life-support courses each person holds on a date: certificates earned here plus uploaded
 * certificates a reviewer has verified. Expired or unverified ones do not count.
 */
export async function loadLifeSupportHolders(db: AppDb, userIds: number[], date: string): Promise<Map<number, Set<LifeSupportFamily>>> {
  const holders = new Map<number, Set<LifeSupportFamily>>();
  if (userIds.length === 0) return holders;
  const day = new Date(`${date}T00:00:00Z`).getTime();
  const valid = (expiry: Date | null) => !expiry || expiry.getTime() >= day;
  const add = (userId: number, family: LifeSupportFamily) => {
    if (!holders.has(userId)) holders.set(userId, new Set());
    holders.get(userId)!.add(family);
  };
  const earned = await db.select({ userId: certificates.userId, programType: certificates.programType, expiryDate: certificates.expiryDate }).from(certificates)
    .where(and(inArray(certificates.userId, userIds), inArray(certificates.programType, ["bls", "acls", "pals", "nrp", "paeds_resus_bls_provider", "paeds_resus_acls_provider", "paeds_resus_pals_provider", "paeds_resus_nrp_provider"])));
  for (const row of earned) {
    if (!valid(row.expiryDate)) continue;
    const family = FAMILIES.find(f => row.programType === f || row.programType.startsWith(`paeds_resus_${f}_`));
    if (family) add(row.userId, family);
  }
  const uploaded = await db.select({ userId: professionalCredentials.userId, credentialType: professionalCredentials.credentialType, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.status, "verified"),
      inArray(professionalCredentials.credentialType, ["external_aha_bls", "external_aha_acls", "external_aha_pals", "external_aha_nrp", "paeds_resus_bls_provider", "paeds_resus_acls_provider", "paeds_resus_pals_provider", "paeds_resus_nrp_provider"])));
  for (const row of uploaded) {
    if (!valid(row.expiresAt)) continue;
    const family = FAMILIES.find(f => row.credentialType.includes(`_${f}`));
    if (family) add(row.userId, family);
  }
  return holders;
}
