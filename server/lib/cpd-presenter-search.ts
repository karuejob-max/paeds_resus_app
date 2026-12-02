import { departmentLabelsMatch } from "../../shared/clinical-departments";

export type CpdPresenterSearchScope = "department" | "platform";

/**
 * Full-access CPD roles have a null department assignment and may browse all
 * platform accounts. Department-scoped coordinators have an array (including
 * an empty array) and must remain limited to their department directory.
 */
export function getCpdPresenterSearchScope(
  departmentIds: readonly number[] | null,
): CpdPresenterSearchScope {
  return departmentIds === null ? "platform" : "department";
}

export function matchesScopedPresenterDepartment(
  row: { facilityDepartmentId: number | null; department: string | null },
  departmentIds: readonly number[] | null,
  departmentNames: readonly string[],
) {
  if (departmentIds === null) return true;
  if (row.facilityDepartmentId != null) return departmentIds.includes(row.facilityDepartmentId);
  return departmentNames.some(name => matchesLegacyDepartmentLabel(row.department, name));
}

/**
 * A staff row can pre-date canonical facility department links and retain a
 * local label such as "Male surgical ward" while the facility directory uses
 * "Male Surgical". Match only after removing neutral organisational suffixes;
 * directional terms remain significant so Male and Female wards cannot cross
 * into one another's CPD scope.
 */
export function matchesLegacyDepartmentLabel(
  rowDepartment: string | null | undefined,
  canonicalDepartment: string,
): boolean {
  if (departmentLabelsMatch(rowDepartment, canonicalDepartment)) return true;
  const normalize = (value: string | null | undefined) => value
    ?.trim()
    .toLowerCase()
    .replace(/[,:/()]+/g, " ")
    .split(/\s+/)
    .filter((word) => word && !["ward", "unit", "department", "dept"].includes(word))
    .join(" ") ?? "";
  const rowLabel = normalize(rowDepartment);
  const canonicalLabel = normalize(canonicalDepartment);
  return Boolean(rowLabel && canonicalLabel && rowLabel === canonicalLabel);
}
