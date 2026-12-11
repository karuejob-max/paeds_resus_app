import { resolveFullInstitutionScope } from "./institution-scope";
import { userHoldsProductRole } from "./institution-product-roles";

/**
 * Who may run CPD sessions (owner decision, 2026-12-07 and 2026-12-11):
 * institution administrators, the Chairs (CPD, Emergency Readiness, Nursing
 * Division), Departmental Heads, Departmental CPD Coordinators, ERCos, and all
 * their deputies, plus anyone holding a CPD Portal coordinator/reviewer role.
 *
 * Any of them may run a session for ANY department. A session's department is the
 * department hosting it; it is not a boundary on who may create, present, attend,
 * verify or request codes for it. Scoping by department here caused people with
 * real roles to be refused ordinary session work.
 *
 * Department scoping still applies elsewhere (staff development, appraisal-style
 * analytics, People & targets). This only answers "may this person run sessions?".
 * The person's full authority is used, not the workspace they are currently
 * viewing, so switching "Working as" never makes a session action fail.
 */
export type CpdSessionOperator = { roleKey: "cpd_coordinator"; departmentIds: null };

export async function resolveCpdSessionOperator(
  db: any,
  user: { id: number; role?: string | null; email?: string | null },
  institutionId: number,
): Promise<CpdSessionOperator | null> {
  const scope = await resolveFullInstitutionScope(db, user as any, institutionId);
  if (scope.kind === "admin" || scope.kind === "chair" || scope.kind === "department") {
    return { roleKey: "cpd_coordinator", departmentIds: null };
  }
  const holdsCpdRole = await userHoldsProductRole(db, user as any, institutionId, "cpd_portal", [
    "cpd_coordinator",
    "cpd_education_coordinator",
    "cpd_reviewer",
  ]);
  return holdsCpdRole ? { roleKey: "cpd_coordinator", departmentIds: null } : null;
}
