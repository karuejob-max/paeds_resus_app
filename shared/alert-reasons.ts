import { roleLabel } from "./role-outreach";

export type AlertRole = { roleKey: string; roleScope: string; status: string; shiftDate: string; shiftType: string };
export type AlertNextShift = { date: string; label: string; startTime: string | null; endTime: string | null } | null;

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function niceDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAY[dow]} ${d} ${MONTH[m - 1]}`;
}

/**
 * Personal reasons to turn alerts on, in the order that matters most: an emergency role first, then the next shift.
 * Only says what the platform really does: role requests and emergency calls reach a phone with the app closed.
 */
export function buildAlertReasons(input: { roles: AlertRole[]; nextShift: AlertNextShift }): string[] {
  const reasons: string[] = [];
  const ert = input.roles.find(r => r.roleScope === "ertl" || r.roleScope === "ert_member");
  if (ert) {
    reasons.push(`You are ${roleLabel(ert.roleKey)} on the ${ert.shiftType} shift on ${niceDate(ert.shiftDate)}. If there is a code, this is how you will be called, even when the app is closed.`);
  }
  const utl = input.roles.find(r => r.roleScope === "utl");
  if (utl) {
    reasons.push(`You were nominated ${roleLabel(utl.roleKey)} for ${niceDate(utl.shiftDate)}. Alerts let you answer from your phone in one tap.`);
  }
  if (input.nextShift) {
    const times = input.nextShift.startTime && input.nextShift.endTime ? ` (${input.nextShift.startTime}–${input.nextShift.endTime})` : "";
    reasons.push(`Your next shift: ${niceDate(input.nextShift.date)}, ${input.nextShift.label}${times}. We will remind you the evening before.`);
  }
  if (!reasons.length) reasons.push("Emergency calls and role requests from your ward reach you even when the app is closed.");
  return reasons;
}
