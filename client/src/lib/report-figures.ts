/**
 * Honest figures for Reports, Accountability and executive snapshots.
 *
 * Two rules, applied in one place so no screen has to remember them:
 *  1. A share with nothing to divide by is "no data", never "0%".
 *  2. A figure from a source that was unavailable at capture is "unavailable", never 0.
 *
 * The server stores 0 for an unavailable source so the stored snapshot keeps its shape; the source status
 * stored beside it is what says whether that 0 is real. Screens must read both.
 */

export type SourceStatus = "available" | "empty" | "unavailable" | string | undefined;

export const NO_DATA = "—";
export const UNAVAILABLE = "Unavailable";

/** Whole-number percentage, or null when the denominator is missing or zero (there is nothing to measure). */
export function shareValue(numerator: number | null | undefined, denominator: number | null | undefined): number | null {
  if (numerator == null || denominator == null || !Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) return null;
  return Math.round((numerator / denominator) * 100);
}

/** "63%" or "—". Use for every percentage whose denominator can be empty. */
export function shareLabel(numerator: number | null | undefined, denominator: number | null | undefined): string {
  const value = shareValue(numerator, denominator);
  return value == null ? NO_DATA : `${value}%`;
}

export function isUnavailable(status: SourceStatus): boolean {
  return status === "unavailable";
}

/** The stored figure, or null when its source was unavailable at capture (so the stored 0 is not a real zero). */
export function figureOrNull(value: number | null | undefined, status: SourceStatus): number | null {
  if (isUnavailable(status) || value == null) return null;
  return value;
}

/** "12", or "Unavailable" when the source was down, or "—" when no figure was stored. */
export function figureLabel(value: number | null | undefined, status: SourceStatus): string {
  if (isUnavailable(status)) return UNAVAILABLE;
  return value == null ? NO_DATA : String(value);
}

/**
 * Change between two stored figures, or null when it cannot be stated honestly:
 * either figure missing, or either source unavailable when its report was captured.
 */
export function changeBetween(
  current: number | null | undefined,
  currentStatus: SourceStatus,
  previous: number | null | undefined,
  previousStatus: SourceStatus,
): number | null {
  const a = figureOrNull(current, currentStatus);
  const b = figureOrNull(previous, previousStatus);
  return a == null || b == null ? null : a - b;
}

/** "+3", "-1", "0", or "not comparable". */
export function changeLabel(delta: number | null): string {
  if (delta == null) return "not comparable";
  return `${delta > 0 ? "+" : ""}${delta}`;
}

/** A capped list length is a floor, not a count: say "100+" when the query hit its limit. */
export function cappedCountLabel(count: number, limit: number): string {
  return count >= limit ? `${limit}+` : String(count);
}

/** Which stored source a snapshot metric comes from, so a metric can be marked unavailable when its source was down. */
export function metricSource(metricName: string): "credentials" | "cpd" | "quality" | "departments" | null {
  if (metricName === "departmentCount") return "departments";
  if (/^cpd/.test(metricName)) return "cpd";
  if (/^qi/.test(metricName)) return "quality";
  if (/^(verifiedCredentials|credentials|lifeSupport)/.test(metricName)) return "credentials";
  return null; // roster figures come from the roster itself, not one of the four sources
}

/** A stored metric as text for a CSV: "unavailable" when its source was down at capture, otherwise the number. */
export function metricCsvValue(metricName: string, value: unknown, sourceAvailability: Record<string, string> | undefined): string | number {
  const source = metricSource(metricName);
  if (source && isUnavailable(sourceAvailability?.[source])) return "unavailable";
  return typeof value === "number" || typeof value === "string" ? value : String(value ?? "");
}
