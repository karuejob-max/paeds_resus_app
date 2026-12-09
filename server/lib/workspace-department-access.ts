import { TRPCError } from "@trpc/server";
import type { AppDb } from "./institution-access";
import { resolveInstitutionScope } from "./institution-scope";
import { getWorkspaceLens } from "./workspace-lens";

/**
 * Narrows a department-aware access result to the workspace the person chose. Someone who is an administrator and also a CPD
 * Coordinator, working as the coordinator, sees their own department, not the whole institution. Without a workspace it changes nothing.
 */
export async function applyLensToDepartmentAccess<T extends { departmentIds: number[] | null }>(
  db: AppDb,
  user: { id: number; role?: string | null; email?: string | null },
  institutionId: number,
  access: T,
): Promise<T> {
  const lens = getWorkspaceLens();
  if (!lens || lens.i !== institutionId) return access;
  const scope = await resolveInstitutionScope(db, { ...user, email: user.email ?? null } as never, institutionId);
  if (scope.kind === "none") {
    throw new TRPCError({ code: "FORBIDDEN", message: "This is not part of the Institution member workspace. Switch to the workspace for your role under Working as." });
  }
  if (scope.kind === "department" && scope.departmentIds) {
    const own = scope.departmentIds;
    return { ...access, departmentIds: access.departmentIds == null ? own : own.filter(id => access.departmentIds!.includes(id)) };
  }
  return access;
}
