import { z } from "zod";

/**
 * Structured debrief for IERS drills and real activations.
 *
 * IERMS Standard v1.0 asks that every response is reviewed against the
 * < 3 minute time-to-responder target (Domain 1.5) and that every system gap
 * found gets an owned action closed within 30 days (Domain 3.3). Before this,
 * a debrief was one free-text note saved as evidence, so nothing found in a
 * debrief reached the action queue. These helpers are pure so the rules are
 * unit-tested without a database.
 */

/** IERMS 1.5: Code Blue activation to first qualified responder at bedside. */
export const IERMS_RESPONSE_TARGET_SECONDS = 180;

/** IERMS 3.3: system gaps are closed within 30 days. Critical gaps sooner. */
export const DEBRIEF_DUE_DAYS_BY_PRIORITY = {
  critical: 7,
  high: 14,
  medium: 30,
  low: 30,
} as const;

export type DebriefPriority = keyof typeof DEBRIEF_DUE_DAYS_BY_PRIORITY;

export const debriefImprovementSchema = z.object({
  title: z.string().trim().min(3).max(255),
  detail: z.string().trim().max(2000).optional(),
  priority: z.enum(["critical", "high", "medium", "low"]).default("medium"),
  /** Team member who owns the fix. Defaults to the person closing the debrief. */
  ownerUserId: z.number().int().positive().optional(),
});

export const structuredDebriefSchema = z.object({
  wentWell: z.array(z.string().trim().min(2).max(500)).max(10).default([]),
  improvements: z.array(debriefImprovementSchema).max(10).default([]),
});

export type StructuredDebrief = z.infer<typeof structuredDebriefSchema>;

export type ResponseTiming = {
  targetSeconds: number;
  /** Null when no responder arrival was recorded. */
  responseSeconds: number | null;
  /** Null when it cannot be judged (no start or no arrival). */
  metTarget: boolean | null;
};

export function computeResponseTiming(
  startedAt: Date | null | undefined,
  firstArrivalAt: Date | null | undefined,
  targetSeconds: number = IERMS_RESPONSE_TARGET_SECONDS
): ResponseTiming {
  if (!startedAt || !firstArrivalAt) {
    return { targetSeconds, responseSeconds: null, metTarget: null };
  }
  const responseSeconds = Math.max(
    0,
    Math.round((firstArrivalAt.getTime() - startedAt.getTime()) / 1000)
  );
  return { targetSeconds, responseSeconds, metTarget: responseSeconds <= targetSeconds };
}

/** Earliest non-null date, or null. */
export function earliestDate(dates: Array<Date | null | undefined>): Date | null {
  let earliest: Date | null = null;
  for (const date of dates) {
    if (date && (!earliest || date.getTime() < earliest.getTime())) earliest = date;
  }
  return earliest;
}

export function formatSeconds(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

export function describeTiming(timing: ResponseTiming): string {
  const target = formatSeconds(timing.targetSeconds);
  if (timing.responseSeconds === null) {
    return `Response time not recorded (target ${target}).`;
  }
  const actual = formatSeconds(timing.responseSeconds);
  return timing.metTarget
    ? `First responder in ${actual}, within the ${target} target.`
    : `First responder in ${actual}, missed the ${target} target.`;
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export type DebriefActionRow = {
  institutionId: number;
  sourceType: "drill" | "activation";
  sourceId: number;
  title: string;
  gapDescription: string;
  ownerUserId: number;
  priority: DebriefPriority;
  dueDate: Date;
  createdByUserId: number;
};

/**
 * One action per improvement the team named. When the response missed the
 * target, or no arrival was recorded, an extra action is added so a slow
 * response can never be closed without someone owning it.
 */
export function buildDebriefActions(input: {
  institutionId: number;
  sourceType: "drill" | "activation";
  sourceId: number;
  sourceLabel: string;
  debrief: StructuredDebrief;
  timing: ResponseTiming;
  /** Default owner (the person closing the debrief), used when a fix names no owner. */
  ownerUserId: number;
  createdByUserId: number;
  now: Date;
}): DebriefActionRow[] {
  const base = {
    institutionId: input.institutionId,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    ownerUserId: input.ownerUserId,
    createdByUserId: input.createdByUserId,
  };
  const rows: DebriefActionRow[] = input.debrief.improvements.map(item => ({
    ...base,
    ownerUserId: item.ownerUserId ?? input.ownerUserId,
    title: item.title,
    gapDescription: `${item.detail?.trim() || item.title} (from the debrief of ${input.sourceLabel})`,
    priority: item.priority,
    dueDate: addDays(input.now, DEBRIEF_DUE_DAYS_BY_PRIORITY[item.priority]),
  }));

  if (input.timing.metTarget !== true) {
    const missed = input.timing.metTarget === false;
    rows.push({
      ...base,
      title: missed
        ? `Response time over target in ${input.sourceLabel}`
        : `Response time not recorded in ${input.sourceLabel}`,
      gapDescription: missed
        ? `${describeTiming(input.timing)} Find what delayed the first responder (activation call, roster, location, access) and fix it.`
        : `${describeTiming(input.timing)} Responders did not record arrival, so the response cannot be measured. Make sure responders mark arrival or scan the case QR.`,
      priority: "high",
      dueDate: addDays(input.now, DEBRIEF_DUE_DAYS_BY_PRIORITY.high),
    });
  }
  return rows;
}

/** Text saved on the evidence record, so the reviewer sees the full debrief. */
export function formatDebriefEvidence(input: {
  summary: string;
  timing: ResponseTiming;
  debrief: StructuredDebrief;
  actionCount: number;
  lessonsLearned?: string;
}): string {
  const lines = [input.summary.trim(), describeTiming(input.timing)];
  if (input.lessonsLearned?.trim()) lines.push(`Lessons learned: ${input.lessonsLearned.trim()}`);
  if (input.debrief.wentWell.length) {
    lines.push(`Went well: ${input.debrief.wentWell.join("; ")}.`);
  }
  if (input.debrief.improvements.length) {
    lines.push(`To fix: ${input.debrief.improvements.map(item => item.title).join("; ")}.`);
  }
  lines.push(
    input.actionCount === 1 ? "1 action item created." : `${input.actionCount} action items created.`
  );
  return lines.join(" ");
}

/** Every distinct owner a debrief names, other than the default owner. */
export function namedDebriefOwners(debrief: StructuredDebrief, defaultOwnerUserId: number): number[] {
  const ids = new Set<number>();
  for (const item of debrief.improvements) {
    if (item.ownerUserId && item.ownerUserId !== defaultOwnerUserId) ids.add(item.ownerUserId);
  }
  return Array.from(ids);
}
