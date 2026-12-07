/** Pure rules for intern rotations, kept separate so they are easy to test. */
export type PlacementState = "cancelled" | "upcoming" | "current" | "completed";

export function placementState(
  placement: { startDate: string; endDate: string; cancelledAt: Date | string | null },
  today: string,
): PlacementState {
  if (placement.cancelledAt) return "cancelled";
  if (today < placement.startDate) return "upcoming";
  if (today > placement.endDate) return "completed";
  return "current";
}

/** Two rotations of the same intern may not overlap (inclusive dates, cancelled ones ignored). */
export function placementsOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

export function validatePlacementDates(startDate: string, endDate: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return "Use dates in the form YYYY-MM-DD.";
  if (endDate < startDate) return "The end date cannot be before the start date.";
  const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000;
  if (days > 366) return "A single rotation cannot be longer than a year.";
  return null;
}

/** Rotating interns (NOI / COI / MOI): reported on their own, never counted as a department's permanent staff. */
export const INTERN_DESIGNATIONS = ["noi", "coi_bsc", "coi_diploma", "moi"] as const;
export function isRotatingIntern(staff: { designation?: string | null }): boolean {
  return staff.designation != null && (INTERN_DESIGNATIONS as readonly string[]).includes(staff.designation);
}
