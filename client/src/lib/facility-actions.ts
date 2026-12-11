/** Display helpers for the per-facility action list (server: server/lib/facility-actions.ts). */
const SOURCE_LABELS: Record<string, string> = {
  evidence: "Evidence gap",
  activation: "Activation",
  equipment: "Equipment",
  care_signal: "Care Signal",
  code_signal: "Code Signal",
  incident: "Incident",
  drill: "Drill / debrief",
  manual: "Raised manually",
  qi_report: "QI report",
};

export function sourceLabel(sourceType: string): string {
  return SOURCE_LABELS[sourceType] ?? sourceType.replace(/_/g, " ");
}

export function formatDue(due: string | Date | null | undefined): string {
  if (!due) return "not set";
  const d = new Date(due);
  return Number.isNaN(d.getTime()) ? "not set" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Overdue first (most overdue on top), then open work by due date, then finished work. */
export function sortActionsForList<T extends { status: string; overdue?: boolean; daysOverdue?: number; effectiveDueDate?: string | Date | null }>(actions: T[]): T[] {
  const done = (a: T) => a.status === "closed" || a.status === "cancelled";
  const due = (a: T) => (a.effectiveDueDate ? new Date(a.effectiveDueDate).getTime() : Number.MAX_SAFE_INTEGER);
  return [...actions].sort((a, b) => Number(done(a)) - Number(done(b)) || Number(Boolean(b.overdue)) - Number(Boolean(a.overdue)) || (b.daysOverdue ?? 0) - (a.daysOverdue ?? 0) || due(a) - due(b));
}
