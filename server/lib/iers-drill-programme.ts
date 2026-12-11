import { IERMS_RESPONSE_TARGET_SECONDS } from "./iers-debrief";

/**
 * Scheduled drill programme and time-to-responder trends.
 *
 * A drill schedule is a standing rhythm for one unit (facility department)
 * and one scenario, such as "PICU, Code Blue, monthly". Each schedule keeps
 * exactly one open (planned or in progress) drill; when that drill is
 * completed or cancelled the next one is created on the same rhythm.
 *
 * Trends compare drills with real activations using the same measure as the
 * structured debrief: start (drill) or trigger (activation) to the first
 * responder. These helpers are pure so the rules are unit-tested without a
 * database.
 */

export const DRILL_CADENCES = ["weekly", "fortnightly", "monthly", "quarterly"] as const;
export type DrillCadence = (typeof DRILL_CADENCES)[number];

export const DRILL_SCENARIOS = [
  "code_blue",
  "code_yellow",
  "neonatal",
  "sepsis",
  "anaphylaxis",
  "trauma",
  "other",
] as const;
export type DrillScenario = (typeof DRILL_SCENARIOS)[number];

/** A drill due within this many days is shown as "due soon". */
export const DRILL_DUE_SOON_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The due date one cadence step after `from`. Month steps keep the day of month where possible. */
export function addCadence(from: Date, cadence: DrillCadence): Date {
  const next = new Date(from.getTime());
  switch (cadence) {
    case "weekly":
      next.setUTCDate(next.getUTCDate() + 7);
      return next;
    case "fortnightly":
      next.setUTCDate(next.getUTCDate() + 14);
      return next;
    case "monthly":
    case "quarterly": {
      const months = cadence === "monthly" ? 1 : 3;
      const day = next.getUTCDate();
      next.setUTCDate(1);
      next.setUTCMonth(next.getUTCMonth() + months);
      const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(day, lastDay));
      return next;
    }
  }
}

/**
 * Next due date after a drill that was due at `previousDueAt`.
 * The rhythm stays anchored to the original due dates, so a late drill does
 * not push every later drill back. Steps that already lie in the past are
 * skipped: a unit that missed three monthly drills gets one drill next month,
 * not three overdue ones today.
 */
export function nextDrillDueAt(previousDueAt: Date, cadence: DrillCadence, now: Date): Date {
  let next = addCadence(previousDueAt, cadence);
  let guard = 0;
  while (next.getTime() <= now.getTime() && guard < 520) {
    next = addCadence(next, cadence);
    guard += 1;
  }
  return next;
}

export type DrillScheduleStatus = "paused" | "overdue" | "due_soon" | "on_track" | "no_open_drill";

export function classifyDrillSchedule(input: {
  isActive: boolean;
  openDrill: { status: string; scheduledAt: Date } | null;
  now: Date;
}): DrillScheduleStatus {
  if (!input.isActive) return "paused";
  if (!input.openDrill) return "no_open_drill";
  if (input.openDrill.status === "in_progress") return "on_track";
  const dueMs = input.openDrill.scheduledAt.getTime();
  if (dueMs < input.now.getTime()) return "overdue";
  if (dueMs - input.now.getTime() <= DRILL_DUE_SOON_DAYS * DAY_MS) return "due_soon";
  return "on_track";
}

export function cadenceLabel(cadence: DrillCadence): string {
  return { weekly: "Weekly", fortnightly: "Every 2 weeks", monthly: "Monthly", quarterly: "Every 3 months" }[cadence];
}

export function scenarioLabel(scenario: string): string {
  return scenario.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
}

export function scheduledDrillTitle(departmentName: string, scenario: DrillScenario): string {
  return `${departmentName}: ${scenarioLabel(scenario)} drill`.slice(0, 255);
}

// ---------------------------------------------------------------------------
// Time-to-responder trends
// ---------------------------------------------------------------------------

export type ResponseSource = "drill" | "activation";

/**
 * Activation statuses left out of trends: never a real response (cancelled,
 * false alarm, draft) or not yet reconciled (downtime).
 */
export const ACTIVATION_STATUSES_EXCLUDED_FROM_TRENDS = [
  "draft",
  "cancelled",
  "false_alarm",
  "downtime_pending_sync",
] as const;

export type ResponseSample = {
  source: ResponseSource;
  /** Drill start or activation trigger. */
  occurredAt: Date;
  /** Null when no responder arrival was recorded. */
  responseSeconds: number | null;
  targetSeconds: number;
  departmentId: number | null;
  scenario: string;
};

export type ResponseStats = {
  events: number;
  /** Events with a recorded first responder. */
  measured: number;
  medianSeconds: number | null;
  p90Seconds: number | null;
  /** Share of measured events within target, 0..100, rounded. */
  withinTargetPct: number | null;
};

/** Nearest-rank percentile on a sorted copy. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length, Math.max(1, rank)) - 1];
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

export function summariseResponses(samples: ResponseSample[]): ResponseStats {
  const measured = samples.filter(sample => sample.responseSeconds !== null);
  const seconds = measured.map(sample => sample.responseSeconds as number);
  const within = measured.filter(sample => (sample.responseSeconds as number) <= sample.targetSeconds).length;
  return {
    events: samples.length,
    measured: measured.length,
    medianSeconds: median(seconds),
    p90Seconds: percentile(seconds, 90),
    withinTargetPct: measured.length ? Math.round((within / measured.length) * 100) : null,
  };
}

/** UTC month key, e.g. "2026-12". */
export function monthKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** The last `months` month keys ending with the month of `now`, oldest first. */
export function trendMonths(now: Date, months: number): string[] {
  const keys: string[] = [];
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    keys.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - offset, 1))));
  }
  return keys;
}

/** First instant of the oldest month in the window. */
export function trendWindowStart(now: Date, months: number): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1));
}

export type ResponseTrendMonth = {
  month: string;
  drill: ResponseStats;
  activation: ResponseStats;
};

export type ResponseTrendUnitRow = {
  departmentId: number | null;
  scenario: string;
  drill: ResponseStats;
  activation: ResponseStats;
};

export type ResponseTrends = {
  targetSeconds: number;
  months: ResponseTrendMonth[];
  overall: { drill: ResponseStats; activation: ResponseStats };
  /** Unit × scenario breakdown across the whole window, slowest median first. */
  byUnit: ResponseTrendUnitRow[];
};

export function buildResponseTrends(samples: ResponseSample[], now: Date, months: number): ResponseTrends {
  const keys = trendMonths(now, months);
  const keySet = new Set(keys);
  const inWindow = samples.filter(sample => keySet.has(monthKey(sample.occurredAt)));
  const bySource = (rows: ResponseSample[], source: ResponseSource) => rows.filter(row => row.source === source);

  const monthRows = keys.map(month => {
    const rows = inWindow.filter(sample => monthKey(sample.occurredAt) === month);
    return {
      month,
      drill: summariseResponses(bySource(rows, "drill")),
      activation: summariseResponses(bySource(rows, "activation")),
    };
  });

  const groups = new Map<string, ResponseSample[]>();
  for (const sample of inWindow) {
    const key = `${sample.departmentId ?? "none"}|${sample.scenario}`;
    const list = groups.get(key) ?? [];
    list.push(sample);
    groups.set(key, list);
  }
  const byUnit = [...groups.values()].map(rows => ({
    departmentId: rows[0].departmentId,
    scenario: rows[0].scenario,
    drill: summariseResponses(bySource(rows, "drill")),
    activation: summariseResponses(bySource(rows, "activation")),
  }));
  const slowest = (row: ResponseTrendUnitRow) =>
    Math.max(row.drill.medianSeconds ?? -1, row.activation.medianSeconds ?? -1);
  byUnit.sort((a, b) => slowest(b) - slowest(a));

  return {
    targetSeconds: IERMS_RESPONSE_TARGET_SECONDS,
    months: monthRows,
    overall: {
      drill: summariseResponses(bySource(inWindow, "drill")),
      activation: summariseResponses(bySource(inWindow, "activation")),
    },
    byUnit,
  };
}

/**
 * Match a free-text activation department to a configured facility
 * department. Returns null when nothing matches, or when more than one does:
 * an ambiguous label is never guessed.
 */
export function matchDepartmentId(
  label: string | null | undefined,
  departments: Array<{ id: number; departmentName: string }>,
  labelsMatch: (left: string, right: string) => boolean
): number | null {
  if (!label?.trim()) return null;
  const matches = departments.filter(department => labelsMatch(label, department.departmentName));
  return matches.length === 1 ? matches[0].id : null;
}
