/**
 * Workspaces: one working view for each capacity a person holds in an institution.
 * A workspace is a lens on access the person already has. It can narrow what they see and what the server returns, never widen it.
 * Platform admins can also act in any workspace without holding the role; what they do is recorded under their own name.
 */
export type WorkspaceKind = "admin" | "iers_chair" | "cpd_chair" | "nursing_division" | "head" | "erco" | "cpd_dept" | "member";

export const WORKSPACE_ORDER: readonly WorkspaceKind[] = ["admin", "iers_chair", "cpd_chair", "nursing_division", "head", "erco", "cpd_dept", "member"];

export const WORKSPACE_LABEL: Record<WorkspaceKind, string> = {
  admin: "Institution Administrator",
  iers_chair: "Emergency Readiness Chair",
  cpd_chair: "CPD Chairperson",
  nursing_division: "Nursing Division",
  head: "Departmental Head",
  erco: "Departmental ERCo",
  cpd_dept: "Departmental CPD Coordinator",
  member: "Institution member",
};

export const WORKSPACE_BLURB: Record<WorkspaceKind, string> = {
  admin: "People, roles, billing and everything in the institution.",
  iers_chair: "Emergency readiness for the whole institution. Deputies work here too.",
  cpd_chair: "CPD sessions and learning for the whole institution. Deputies work here too.",
  nursing_division: "Nursing leadership across the whole institution. The Division Head and deputies work here.",
  head: "Your department: its team, readiness and learning.",
  erco: "Your department's emergency readiness, duties and drills.",
  cpd_dept: "Your department's CPD sessions and attendance.",
  member: "Your own duties, learning and acceptances. No management tools.",
};

export const DEPARTMENT_WORKSPACES: readonly WorkspaceKind[] = ["head", "erco", "cpd_dept"];

export type WorkspaceRoleLine = { key: string; label: string; scope: string; pending?: boolean; departmentId?: number | null; workspace?: WorkspaceKind };

export type WorkspaceOption = {
  kind: WorkspaceKind;
  label: string;
  /** Plain-language scope, e.g. "Paeds, NBU" or "Whole institution". */
  scopeText: string;
  /** Departments this workspace covers. null = whole institution. */
  departmentIds: number[] | null;
  /** True when the person does not hold this role and is previewing it as a platform admin. */
  preview: boolean;
  /** Preview of a department role needs one department to be chosen. */
  needsDepartment: boolean;
};

export type DerivedWorkspaces = { options: WorkspaceOption[]; waiting: { label: string; scope: string }[] };

export function deriveWorkspaces(input: { roles: readonly WorkspaceRoleLine[]; isInstitutionAdmin: boolean; isPlatformAdmin: boolean }): DerivedWorkspaces {
  const held = new Map<WorkspaceKind, { depts: Map<number, string>; wholeInstitution: boolean }>();
  const waiting: { label: string; scope: string }[] = [];
  const note = (kind: WorkspaceKind) => held.get(kind) ?? (held.set(kind, { depts: new Map(), wholeInstitution: false }), held.get(kind)!);
  if (input.isInstitutionAdmin) note("admin").wholeInstitution = true;
  for (const role of input.roles) {
    if (!role.workspace) continue;
    if (role.pending) { waiting.push({ label: role.label, scope: role.scope }); continue; }
    const entry = note(role.workspace);
    if (DEPARTMENT_WORKSPACES.includes(role.workspace)) { if (role.departmentId != null) entry.depts.set(role.departmentId, role.scope); }
    else entry.wholeInstitution = true;
  }
  note("member").wholeInstitution = true;
  const options: WorkspaceOption[] = [];
  for (const kind of WORKSPACE_ORDER) {
    const entry = held.get(kind);
    const isDept = DEPARTMENT_WORKSPACES.includes(kind);
    if (entry) {
      options.push({
        kind, label: WORKSPACE_LABEL[kind], preview: false, needsDepartment: false,
        departmentIds: isDept ? Array.from(entry.depts.keys()) : null,
        scopeText: isDept ? Array.from(new Set(entry.depts.values())).join(", ") || "Your department" : kind === "member" ? "Your own work" : "Whole institution",
      });
    } else if (input.isPlatformAdmin || input.isInstitutionAdmin) {
      options.push({ kind, label: WORKSPACE_LABEL[kind], preview: true, needsDepartment: isDept, departmentIds: isDept ? [] : null, scopeText: isDept ? "Choose a department" : "Whole institution" });
    }
  }
  return { options, waiting };
}

export type WorkspaceAccessBase = { isInstitutionAdmin: boolean; roleKeys: string[]; canViewAccountability: boolean; canManageDepartmentRoles: boolean };

const KIND_ROLE_KEYS: Record<WorkspaceKind, string[]> = {
  admin: [], iers_chair: ["iers_chair"], cpd_chair: ["cpd_coordinator"], nursing_division: ["iers_chair", "cpd_coordinator"], head: ["department_head"], erco: ["department_erco"], cpd_dept: ["cpd_education_coordinator"], member: [],
};

/** What the portal pages may show in a workspace. Only ever narrows real access; a preview takes the shape of the role. */
export function applyWorkspaceToAccess(base: WorkspaceAccessBase, kind: WorkspaceKind, preview: boolean): WorkspaceAccessBase {
  const accountability = kind === "admin" || kind === "iers_chair" || kind === "cpd_chair" || kind === "nursing_division" || kind === "head";
  return {
    isInstitutionAdmin: base.isInstitutionAdmin,
    roleKeys: KIND_ROLE_KEYS[kind],
    canViewAccountability: base.isInstitutionAdmin || (accountability && base.canViewAccountability),
    canManageDepartmentRoles: base.isInstitutionAdmin || (kind === "head" && (preview || base.canManageDepartmentRoles)),
  };
}

export type WorkspaceSectionKey = "overview" | "iers" | "learning" | "reports" | "accountability" | "administration" | "connected" | "team";

/** Where a workspace opens. */
export function landingSection(kind: WorkspaceKind): WorkspaceSectionKey {
  // Every workspace opens on its own Home: what needs you today. The activation form and the other lanes are one click away.
  void kind;
  return "overview";
}

/** The lens sent with every request while a workspace is active. */
export type WorkspaceLens = { k: WorkspaceKind; i: number; d?: number[]; p?: boolean };
export const WORKSPACE_LENS_HEADER = "x-institution-workspace";

export function encodeWorkspaceLens(lens: WorkspaceLens): string {
  return JSON.stringify({ k: lens.k, i: lens.i, ...(lens.d ? { d: lens.d } : {}), ...(lens.p ? { p: true } : {}) });
}

export function parseWorkspaceLens(raw: unknown): WorkspaceLens | null {
  if (typeof raw !== "string" || raw.length > 400) return null;
  try {
    const v = JSON.parse(raw) as Record<string, unknown>;
    if (!WORKSPACE_ORDER.includes(v.k as WorkspaceKind)) return null;
    if (!Number.isInteger(v.i) || (v.i as number) <= 0) return null;
    const d = Array.isArray(v.d) ? v.d : undefined;
    if (d && (d.length > 50 || !d.every(x => Number.isInteger(x) && (x as number) > 0))) return null;
    return { k: v.k as WorkspaceKind, i: v.i as number, ...(d ? { d: d as number[] } : {}), ...(v.p === true ? { p: true } : {}) };
  } catch { return null; }
}
