/**
 * Away cover for a Departmental Head. The Head (or an administrator, or the Nursing Division)
 * sets the dates they are away. The Deputy works alongside the Head at all times; during
 * these dates the Deputy shows as acting head. Dates are facility-local (Africa/Nairobi) and inclusive.
 */
export type HeadAwayWindow = { from: string | null; until: string | null };
export type HeadAwayState = "away_now" | "upcoming" | "past" | "none";

/** Longest away period a Head can set in one go. */
export const MAX_AWAY_DAYS = 120;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function headAwayState(window: HeadAwayWindow, today: string): HeadAwayState {
  const { from, until } = window;
  if (!from || !until) return "none";
  if (today < from) return "upcoming";
  if (today > until) return "past";
  return "away_now";
}

/** Returns an error message for an away period that cannot be saved, or null when it is fine. */
export function validateHeadAway(from: string, until: string, today: string): string | null {
  if (!ISO_DATE.test(from) || !ISO_DATE.test(until)) return "Use real dates for when you leave and come back.";
  if (until < from) return "The return date must be on or after the first day away.";
  if (until < today) return "That period has already passed.";
  if (dayNumber(until) - dayNumber(from) + 1 > MAX_AWAY_DAYS) return `Set at most ${MAX_AWAY_DAYS} days at a time.`;
  return null;
}

/** "16 Dec 2026", from an ISO date, without shifting the day by time zone. */
export function formatAwayDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });
}
