import { memberWorkspacePath } from "./member-workspace-link";
import { niceDate } from "./alert-reasons";
import { nextDay } from "./duty-rota";

/** Evening-before reminder for tomorrow's shift, and a short-notice one for people holding an emergency role. */
export type ShiftReminderKind = "evening_before" | "before_start";

export const BEFORE_START_MINUTES = 90;

/** Minutes from `now` until the shift starts, in Nairobi time (UTC+3, no daylight saving). Null when the start time is unknown. */
export function minutesUntilStart(now: Date, dutyDate: string, startTime: string | null): number | null {
  if (!startTime || !/^\d{2}:\d{2}$/.test(startTime)) return null;
  const [y, m, d] = dutyDate.slice(0, 10).split("-").map(Number);
  const [hh, mm] = startTime.split(":").map(Number);
  const startUtc = Date.UTC(y, m - 1, d, hh - 3, mm);
  return Math.round((startUtc - now.getTime()) / 60000);
}

/** Short-notice reminder is due in the window from 90 minutes before the start until the start. */
export function beforeStartDue(minutes: number | null): boolean {
  return minutes != null && minutes > 0 && minutes <= BEFORE_START_MINUTES;
}

export function tomorrowNairobi(now: Date): string {
  const nairobi = new Date(now.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  return nextDay(nairobi);
}

export function shiftReminderText(input: { kind: ShiftReminderKind; dutyDate: string; label: string; startTime: string | null; endTime: string | null; department?: string | null; ertRole?: string | null }): { title: string; body: string } {
  const times = input.startTime && input.endTime ? ` ${input.startTime}–${input.endTime}` : "";
  const where = input.department ? ` · ${input.department}` : "";
  const role = input.ertRole ? ` You are ${input.ertRole} on the emergency team.` : "";
  if (input.kind === "before_start") {
    return { title: "Your shift starts soon", body: `${input.label}${times}${where}.${role}` };
  }
  return { title: `Tomorrow: ${input.label} shift`, body: `${niceDate(input.dutyDate)}${times}${where}.${role}` };
}

/**
 * Where a shift reminder sends the person: the member workspace of the hospital the shift is at, where Today shows
 * the shift, the team and any duty waiting for an answer. Without a hospital, the individual My Shift page.
 */
export function shiftReminderPath(_utlStatus?: string | null, institutionId?: number | null): string {
  return institutionId ? memberWorkspacePath(institutionId) : "/my-shift";
}
