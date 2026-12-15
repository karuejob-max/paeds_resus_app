import { TRPCError } from "@trpc/server";
import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import {
  facilityDepartments,
  institutionDepartmentHeads,
  institutionDepartmentResponseCoordinators,
  institutionEducationCoordinators,
  institutionProductRoles,
} from "../../drizzle/schema";
import type { User } from "../../drizzle/schema";
import { hasInstitutionRelationship, isInstitutionAdmin, type AppDb } from "./institution-access";
import { assertInstitutionProductRole, userHoldsProductRole } from "./institution-product-roles";
import { isNursingDivisionAdministrator } from "./nursing-division";
import { getWorkspaceLens, narrowScopeToLens, type HeldDepartments } from "./workspace-lens";
import type { WorkspaceKind } from "../../shared/institution-workspaces";

/**
 * One answer to "what is this person's authority in this institution, and over which departments?"
 * - admin: institution administrators and platform admins (everything)
 * - chair: Emergency Readiness Chair and/or CPD Chairperson, or Nursing Division (institution-wide for their product)
 * - department: Departmental Head/Deputy, Departmental ERCo/Deputy/backup, Departmental CPD Coordinator/Deputy
 * Chairs and Heads hold the administrator's rights for their product, limited to their scope.
 */
export type InstitutionScope = {
  kind: "admin" | "chair" | "department" | "none";
  /** null = every department. */
  departmentIds: number[] | null;
  iersChair: boolean;
  cpdChair: boolean;
  head: boolean;
  erco: boolean;
  cpdDepartment: boolean;
};

type ScopeUser = Pick<User, "id" | "role" | "email">;
type Need = "iers" | "cpd" | "any";

async function productRole(db: AppDb, user: ScopeUser, institutionId: number, product: "iers" | "cpd_portal", roles: readonly string[]) {
  try {
    const role = await assertInstitutionProductRole(db, user as User, institutionId, product, roles as never);
    return role.roleKey !== "legacy_fallback" && role.roleKey !== "institution_admin";
  } catch (error) {
    if (error instanceof TRPCError && ["FORBIDDEN", "PRECONDITION_FAILED"].includes(error.code)) return false;
    throw error;
  }
}

export async function resolveFullInstitutionScope(db: AppDb, user: ScopeUser, institutionId: number): Promise<InstitutionScope> {
  if (user.role === "admin" || (await isInstitutionAdmin(db, user.id, institutionId))) {
    // An administrator who is also a Chair keeps that role, so it shows up as a workspace of their own.
    const [iersChair, cpdChair] = await Promise.all([
      userHoldsProductRole(db, user as User, institutionId, "iers", ["iers_chair", "iers_governance", "iers_coordinator"]),
      userHoldsProductRole(db, user as User, institutionId, "cpd_portal", ["cpd_coordinator"]),
    ]);
    return { kind: "admin", departmentIds: null, iersChair, cpdChair, head: false, erco: false, cpdDepartment: false };
  }
  const [iersChair, cpdChair, division] = await Promise.all([
    productRole(db, user, institutionId, "iers", ["iers_chair", "iers_governance", "iers_coordinator"]),
    productRole(db, user, institutionId, "cpd_portal", ["cpd_coordinator"]),
    isNursingDivisionAdministrator(db, user.id, institutionId),
  ]);
  const [heads, ercos, cpds] = await Promise.all([
    db.select({ departmentId: institutionDepartmentHeads.departmentId }).from(institutionDepartmentHeads).where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      or(
        and(eq(institutionDepartmentHeads.userId, user.id), eq(institutionDepartmentHeads.assignmentStatus, "active")),
        and(eq(institutionDepartmentHeads.deputyUserId, user.id), eq(institutionDepartmentHeads.deputyAssignmentStatus, "active")),
      ),
    )),
    db.select({ departmentId: institutionDepartmentResponseCoordinators.departmentId }).from(institutionDepartmentResponseCoordinators).where(and(
      eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
      eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"),
      or(
        eq(institutionDepartmentResponseCoordinators.coordinatorUserId, user.id),
        eq(institutionDepartmentResponseCoordinators.backupUserId, user.id),
        and(eq(institutionDepartmentResponseCoordinators.deputyUserId, user.id), ne(institutionDepartmentResponseCoordinators.deputyAssignmentStatus, "ended")),
      ),
    )),
    db.select({ departmentId: institutionEducationCoordinators.departmentId }).from(institutionEducationCoordinators).where(and(
      eq(institutionEducationCoordinators.institutionalAccountId, institutionId),
      or(
        and(eq(institutionEducationCoordinators.userId, user.id), eq(institutionEducationCoordinators.assignmentStatus, "active")),
        and(eq(institutionEducationCoordinators.deputyUserId, user.id), eq(institutionEducationCoordinators.deputyAssignmentStatus, "active")),
      ),
    )),
  ]);
  const ids = Array.from(new Set([...heads, ...ercos, ...cpds].map(row => row.departmentId).filter((id): id is number => id != null)));
  const base = { iersChair: iersChair || division, cpdChair: cpdChair || division, head: heads.length > 0, erco: ercos.length > 0, cpdDepartment: cpds.length > 0 };
  if (iersChair || cpdChair || division) return { kind: "chair", departmentIds: null, ...base };
  if (ids.length) return { kind: "department", departmentIds: ids, ...base };
  return { kind: "none", departmentIds: [], ...base };
}

/** Department ids this person really holds for each department role (active or pending acceptance excluded). */
export async function heldDepartmentIds(db: AppDb, user: ScopeUser, institutionId: number): Promise<HeldDepartments> {
  const [heads, ercos, cpds] = await Promise.all([
    db.select({ departmentId: institutionDepartmentHeads.departmentId }).from(institutionDepartmentHeads).where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      or(
        and(eq(institutionDepartmentHeads.userId, user.id), eq(institutionDepartmentHeads.assignmentStatus, "active")),
        and(eq(institutionDepartmentHeads.deputyUserId, user.id), eq(institutionDepartmentHeads.deputyAssignmentStatus, "active")),
      ),
    )),
    db.select({ departmentId: institutionDepartmentResponseCoordinators.departmentId }).from(institutionDepartmentResponseCoordinators).where(and(
      eq(institutionDepartmentResponseCoordinators.institutionId, institutionId),
      eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"),
      or(
        eq(institutionDepartmentResponseCoordinators.coordinatorUserId, user.id),
        eq(institutionDepartmentResponseCoordinators.backupUserId, user.id),
        and(eq(institutionDepartmentResponseCoordinators.deputyUserId, user.id), ne(institutionDepartmentResponseCoordinators.deputyAssignmentStatus, "ended")),
      ),
    )),
    db.select({ departmentId: institutionEducationCoordinators.departmentId }).from(institutionEducationCoordinators).where(and(
      eq(institutionEducationCoordinators.institutionalAccountId, institutionId),
      or(
        and(eq(institutionEducationCoordinators.userId, user.id), eq(institutionEducationCoordinators.assignmentStatus, "active")),
        and(eq(institutionEducationCoordinators.deputyUserId, user.id), eq(institutionEducationCoordinators.deputyAssignmentStatus, "active")),
      ),
    )),
  ]);
  const ids = (rows: { departmentId: number | null }[]) => Array.from(new Set(rows.map(r => r.departmentId).filter((id): id is number => id != null)));
  return { head: ids(heads), erco: ids(ercos), cpd_dept: ids(cpds) };
}

/**
 * The scope every portal route uses. It is the person's full authority, narrowed to the workspace they chose for this request
 * (see workspace-lens.ts). Narrowing only ever removes access.
 */
export async function resolveInstitutionScope(db: AppDb, user: ScopeUser, institutionId: number): Promise<InstitutionScope> {
  const full = await resolveFullInstitutionScope(db, user, institutionId);
  const lens = getWorkspaceLens();
  if (!lens || lens.i !== institutionId) return full;
  const dept = lens.k === "head" || lens.k === "erco" || lens.k === "cpd_dept";
  const held = dept && !lens.p ? await heldDepartmentIds(db, user, institutionId) : { head: [], erco: [], cpd_dept: [] };
  return narrowScopeToLens(full, lens, institutionId, held, user.role === "admin");
}

/** True when the scope may use the given product area (admins and matching chairs/department roles). */
export function scopeAllows(scope: InstitutionScope, need: Need): boolean {
  if (scope.kind === "admin") return true;
  if (scope.kind === "none") return false;
  if (need === "any") return true;
  if (need === "iers") return scope.iersChair || scope.head || scope.erco;
  return scope.cpdChair || scope.head || scope.cpdDepartment;
}

export async function assertInstitutionScope(db: AppDb, user: ScopeUser, institutionId: number, need: Need = "any"): Promise<InstitutionScope> {
  const scope = await resolveInstitutionScope(db, user, institutionId);
  if (scopeAllows(scope, need)) return scope;
  const belongs = scope.kind !== "none" || (await hasInstitutionRelationship(db, user, institutionId));
  const waiting = belongs && scope.kind === "none" ? (await describeMyRoles(db, user, institutionId)).roles.some(role => role.pending) : false;
  throw new TRPCError({
    code: "FORBIDDEN",
    message: waiting
      ? "You have an appointment waiting for your answer. Accept it from the banner at the top of Today or the institution Home, then try again."
      : belongs
      ? "Your appointed role does not include this. Ask an institution administrator if you expected access."
      : "You are not linked to this institution. Ask an institution administrator to add you.",
  });
}

/** Pole ids of the departments in scope (null = all). Used to scope activation records. */
export async function polesForScope(db: AppDb, scope: InstitutionScope): Promise<number[] | null> {
  if (scope.departmentIds == null) return null;
  if (!scope.departmentIds.length) return [];
  const rows = await db.select({ poleId: facilityDepartments.poleId }).from(facilityDepartments).where(inArray(facilityDepartments.id, scope.departmentIds));
  return Array.from(new Set(rows.map(row => row.poleId).filter((id): id is number => id != null)));
}

/** Names of the departments in scope (null = all). */
export async function departmentNamesForScope(db: AppDb, scope: InstitutionScope): Promise<string[] | null> {
  if (scope.departmentIds == null) return null;
  if (!scope.departmentIds.length) return [];
  const rows = await db.select({ name: facilityDepartments.departmentName }).from(facilityDepartments).where(inArray(facilityDepartments.id, scope.departmentIds));
  return rows.map(row => row.name);
}

export type MyRoleLine = { key: string; label: string; scope: string; pending?: boolean; departmentId?: number | null; workspace?: WorkspaceKind };

/** Plain-language list of everything this person holds in an institution, for the "My roles" strip. */
export async function describeMyRoles(db: AppDb, user: ScopeUser, institutionId: number): Promise<{ scope: InstitutionScope; roles: MyRoleLine[] }> {
  const scope = await resolveFullInstitutionScope(db, user, institutionId);
  const roles: MyRoleLine[] = [];
  if (scope.kind === "admin") roles.push({ key: "institution_admin", label: "Institution Administrator", scope: "Whole institution", workspace: "admin" });
  if (await isNursingDivisionAdministrator(db, user.id, institutionId)) {
    roles.push({ key: "nursing_division", label: "Nursing Division", scope: "Whole institution", workspace: "nursing_division" });
  }
  if (scope.iersChair) roles.push({ key: "iers_chair", label: "Emergency Readiness Chair", scope: "Whole institution", workspace: "iers_chair" });
  if (scope.cpdChair) roles.push({ key: "cpd_chair", label: "CPD Chairperson", scope: "Whole institution", workspace: "cpd_chair" });
  const deputyRows = await db
    .select({ id: institutionProductRoles.id, roleKey: institutionProductRoles.roleKey, roleStatus: institutionProductRoles.roleStatus })
    .from(institutionProductRoles)
    .where(and(
      eq(institutionProductRoles.institutionalAccountId, institutionId),
      inArray(institutionProductRoles.roleKey, ["iers_deputy_chair", "cpd_deputy_coordinator"]),
      inArray(institutionProductRoles.roleStatus, ["invited", "active"]),
      or(eq(institutionProductRoles.userId, user.id), user.email ? eq(institutionProductRoles.invitedEmail, user.email.trim().toLowerCase()) : sql`1 = 0`),
    ));
  for (const r of deputyRows) {
    roles.push({
      key: `${r.roleKey}-${r.id}`,
      label: r.roleKey === "iers_deputy_chair" ? "Deputy Emergency Readiness Chair" : "Deputy CPD Chairperson",
      scope: "Whole institution",
      workspace: r.roleKey === "iers_deputy_chair" ? "iers_chair" : "cpd_chair",
      pending: r.roleStatus === "invited",
    });
  }
  const names = new Map<number, string>();
  const ids = scope.departmentIds ?? [];
  if (ids.length) {
    const rows = await db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments).where(inArray(facilityDepartments.id, ids));
    rows.forEach(row => names.set(row.id, row.name));
  }
  const nameOf = (id: number | null) => (id != null ? names.get(id) ?? "Department" : "Department");
  const [heads, ercos, cpds] = await Promise.all([
    db.select().from(institutionDepartmentHeads).where(and(eq(institutionDepartmentHeads.institutionalAccountId, institutionId), or(eq(institutionDepartmentHeads.userId, user.id), eq(institutionDepartmentHeads.deputyUserId, user.id)))),
    db.select().from(institutionDepartmentResponseCoordinators).where(and(eq(institutionDepartmentResponseCoordinators.institutionId, institutionId), or(eq(institutionDepartmentResponseCoordinators.coordinatorUserId, user.id), eq(institutionDepartmentResponseCoordinators.backupUserId, user.id), eq(institutionDepartmentResponseCoordinators.deputyUserId, user.id)))),
    db.select().from(institutionEducationCoordinators).where(and(eq(institutionEducationCoordinators.institutionalAccountId, institutionId), or(eq(institutionEducationCoordinators.userId, user.id), eq(institutionEducationCoordinators.deputyUserId, user.id)))),
  ]);
  const missing = Array.from(new Set([...heads, ...ercos, ...cpds].map(r => r.departmentId).filter((id): id is number => id != null && !names.has(id))));
  if (missing.length) {
    const rows = await db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments).where(inArray(facilityDepartments.id, missing));
    rows.forEach(row => names.set(row.id, row.name));
  }
  for (const r of heads) {
    if (r.userId === user.id && r.assignmentStatus !== "ended" && r.assignmentStatus !== "declined") roles.push({ key: `head-${r.id}`, label: "Departmental Head", scope: nameOf(r.departmentId), departmentId: r.departmentId, workspace: "head", pending: r.assignmentStatus === "pending_acceptance" });
    if (r.deputyUserId === user.id && r.deputyAssignmentStatus !== "ended" && r.deputyAssignmentStatus !== "declined") roles.push({ key: `dhead-${r.id}`, label: "Deputy Departmental Head", scope: nameOf(r.departmentId), departmentId: r.departmentId, workspace: "head", pending: r.deputyAssignmentStatus === "pending_acceptance" });
  }
  for (const r of ercos) {
    if (r.assignmentStatus === "ended" || r.assignmentStatus === "declined") continue;
    const label = r.coordinatorUserId === user.id ? "Departmental ERCo" : r.deputyUserId === user.id ? "Deputy Departmental ERCo" : "Backup Departmental ERCo";
    roles.push({ key: `erco-${r.id}`, label, scope: nameOf(r.departmentId), departmentId: r.departmentId, workspace: "erco", pending: r.assignmentStatus === "pending_acceptance" });
  }
  for (const r of cpds) {
    if (r.userId === user.id && r.assignmentStatus !== "ended" && r.assignmentStatus !== "declined") roles.push({ key: `cpd-${r.id}`, label: "Departmental CPD Coordinator", scope: nameOf(r.departmentId), departmentId: r.departmentId, workspace: "cpd_dept", pending: r.assignmentStatus === "pending_acceptance" });
    if (r.deputyUserId === user.id && r.deputyAssignmentStatus !== "ended" && r.deputyAssignmentStatus !== "declined") roles.push({ key: `dcpd-${r.id}`, label: "Deputy Departmental CPD Coordinator", scope: nameOf(r.departmentId), departmentId: r.departmentId, workspace: "cpd_dept", pending: r.deputyAssignmentStatus === "pending_acceptance" });
  }
  return { scope, roles };
}
