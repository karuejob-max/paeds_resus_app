/** The Nursing Division is the hospital's nursing leadership: Director of Nursing, Deputy, and Hospital Covers. */
export const NURSING_DIVISION_NAME = "Nursing Division";

/** Older names for the same thing ("Nursing Administration", "Administration Nursing", "Nursing Admin"). */
export function isNursingDivisionName(
  value: string | null | undefined
): boolean {
  const v = (value ?? "").trim().toLowerCase();
  if (!v) return false;
  if (v === "nursing division") return true;
  return (
    v.includes("nursing") &&
    (v.includes("administration") || /\badmin\b/.test(v))
  );
}

export const NURSING_DIVISION_ROLE_LABELS = {
  head: "Division Head: Director of Nursing",
  headHint: "Director of Nursing (NSM, CNO, Matron)",
  deputy: "Deputy Director of Nursing (Deputy DNS)",
  cover: "Hospital Cover",
} as const;

/** Role label for a slot: the Nursing Division uses its own titles for head and deputy. */
export function divisionAwareLabel(
  kind: string,
  baseLabel: string,
  departmentLabel?: string | null
): string {
  if (!isNursingDivisionName(departmentLabel)) return baseLabel;
  if (kind === "dept_head")
    return `${NURSING_DIVISION_ROLE_LABELS.head} (NSM, CNO, Matron)`;
  if (kind === "dept_head_deputy") return NURSING_DIVISION_ROLE_LABELS.deputy;
  return baseLabel;
}
