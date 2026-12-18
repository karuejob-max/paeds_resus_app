import { CODE_READY_FIRST_PAYMENT_KES, CODE_READY_TOTAL_KES } from "./code-ready-pricing";

/**
 * Code Ready teams (stage 2). Pure rules: no database, no clock, so they are easy to test and to reuse on the
 * server and in the page. A team is a ward's group of 6 to 8 who train together. Billing stays per person.
 *
 * Decisions from the brief (14 Dec 2026): anyone can start a team once they have paid the first KES 1,000;
 * colleagues join by link and pay their own KES 1,000; payments stay with the person, never the seat; a team
 * can start with 2 (the minimum a simulation room needs); solo learners join an open team; moves are allowed
 * until the team's hands-on day is locked; the hands-on day is booked once 4 members have paid in full.
 */

export const TEAM_MIN_FOR_ROOM = 2;
export const TEAM_RECOMMENDED_MIN = 6;
export const TEAM_MAX_MEMBERS = 8;
export const TEAM_HANDS_ON_MIN_PAID_IN_FULL = 4;
export const TEAM_CODE_LENGTH = 8;
/** Same alphabet as simulation rooms: no 0/O/1/I so a code read aloud or typed from WhatsApp is not misread. */
export const TEAM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type TeamVisibility = "private" | "open";
export type TeamMode = "ward" | "open_local" | "open_online";

export type TeamSnapshot = {
  status: "forming" | "closed";
  visibility: TeamVisibility;
  memberCount: number;
  /** Set when the hands-on day is booked; after that people can no longer move in or out. */
  handsOnLocked: boolean;
};

export type TeamBlock =
  | "needs_first_payment"
  | "already_in_a_team"
  | "team_closed"
  | "team_full"
  | "hands_on_locked"
  | "same_team";

export const TEAM_BLOCK_MESSAGES: Record<TeamBlock, string> = {
  needs_first_payment: `Pay your first KES ${CODE_READY_FIRST_PAYMENT_KES.toLocaleString("en-KE")} to start or join a team.`,
  already_in_a_team: "You are already in a team. Move to another team instead of joining a second one.",
  team_closed: "This team is closed.",
  team_full: `This team already has ${TEAM_MAX_MEMBERS} members. An open team nearby or online may have a seat.`,
  hands_on_locked: "This team's hands-on day is booked, so seats can no longer change.",
  same_team: "You are already in this team.",
};

/** Can this learner start a new team? */
export function canStartTeam(input: { paidKes: number; inActiveTeam: boolean }): { ok: true } | { ok: false; block: TeamBlock } {
  if (input.paidKes < CODE_READY_FIRST_PAYMENT_KES) return { ok: false, block: "needs_first_payment" };
  if (input.inActiveTeam) return { ok: false, block: "already_in_a_team" };
  return { ok: true };
}

/** Can this learner take a seat in this team? (Used for both joining and moving.) */
export function canTakeSeat(input: {
  paidKes: number;
  currentTeamId: number | null;
  targetTeamId: number;
  target: TeamSnapshot;
  /** True when this is a move out of another team rather than a first join. */
  moving: boolean;
}): { ok: true } | { ok: false; block: TeamBlock } {
  if (input.paidKes < CODE_READY_FIRST_PAYMENT_KES) return { ok: false, block: "needs_first_payment" };
  if (input.currentTeamId === input.targetTeamId) return { ok: false, block: "same_team" };
  if (input.currentTeamId !== null && !input.moving) return { ok: false, block: "already_in_a_team" };
  if (input.target.status === "closed") return { ok: false, block: "team_closed" };
  if (input.target.handsOnLocked) return { ok: false, block: "hands_on_locked" };
  if (input.target.memberCount >= TEAM_MAX_MEMBERS) return { ok: false, block: "team_full" };
  return { ok: true };
}

/** Moving out is blocked once the team's hands-on day is locked. */
export function canLeaveTeam(team: Pick<TeamSnapshot, "handsOnLocked">): { ok: true } | { ok: false; block: TeamBlock } {
  return team.handsOnLocked ? { ok: false, block: "hands_on_locked" } : { ok: true };
}

export type TeamFill = "forming" | "can_simulate" | "recommended" | "full";
export function teamFill(memberCount: number): TeamFill {
  if (memberCount >= TEAM_MAX_MEMBERS) return "full";
  if (memberCount >= TEAM_RECOMMENDED_MIN) return "recommended";
  if (memberCount >= TEAM_MIN_FOR_ROOM) return "can_simulate";
  return "forming";
}
export const seatsLeft = (memberCount: number) => Math.max(0, TEAM_MAX_MEMBERS - memberCount);

/** One plain line about where the team stands. Only says what is true. */
export function teamFillLine(memberCount: number): string {
  const left = seatsLeft(memberCount);
  switch (teamFill(memberCount)) {
    case "forming":
      return `Your team has ${memberCount}. A simulation room needs at least ${TEAM_MIN_FOR_ROOM}. Bring a colleague into your cohort.`;
    case "can_simulate":
      return `Your team has ${memberCount}. You can run simulations now; ${TEAM_RECOMMENDED_MIN} to ${TEAM_MAX_MEMBERS} lets everyone play every role.`;
    case "recommended":
      return `Your team has ${memberCount}. ${left} ${left === 1 ? "seat is" : "seats are"} left.`;
    case "full":
      return `Your team is full at ${TEAM_MAX_MEMBERS}.`;
  }
}

/** The hands-on day is booked as a team once at least 4 members have paid the full fee. */
export function handsOnBookable(paidKesByMember: readonly number[]): { ready: boolean; paidInFull: number; stillNeeded: number } {
  const paidInFull = paidKesByMember.filter((p) => p >= CODE_READY_TOTAL_KES).length;
  return { ready: paidInFull >= TEAM_HANDS_ON_MIN_PAID_IN_FULL, paidInFull, stillNeeded: Math.max(0, TEAM_HANDS_ON_MIN_PAID_IN_FULL - paidInFull) };
}

/**
 * When the organiser leaves, the longest-standing remaining member takes over. Returns null when nobody is left,
 * in which case the team closes. Members are given oldest first by join date (ties by id).
 */
export function nextOrganiser(remaining: readonly { userId: number; joinedAtMs: number; id: number }[]): number | null {
  if (!remaining.length) return null;
  return [...remaining].sort((a, b) => a.joinedAtMs - b.joinedAtMs || a.id - b.id)[0].userId;
}

/**
 * Open-team choice for someone with no colleagues. Prefers a team in the learner's county, then online teams;
 * within each, the fullest team with a seat, so teams reach a workable size instead of staying at 1 each.
 */
export function pickOpenTeam<T extends { id: number; county: string | null; mode: TeamMode; memberCount: number; createdAtMs: number }>(
  teams: readonly T[],
  learnerCounty: string | null,
): T | null {
  const norm = (s: string | null) => (s ?? "").trim().toLowerCase();
  const seat = teams.filter((t) => t.memberCount < TEAM_MAX_MEMBERS);
  const order = (a: T, b: T) => b.memberCount - a.memberCount || a.createdAtMs - b.createdAtMs || a.id - b.id;
  const local = learnerCounty ? seat.filter((t) => t.mode === "open_local" && norm(t.county) === norm(learnerCounty)).sort(order) : [];
  if (local.length) return local[0];
  const online = seat.filter((t) => t.mode === "open_online").sort(order);
  return online[0] ?? null;
}

/** A random team code from an injected random source (so tests are deterministic). */
export function makeTeamCode(randomIndex: (max: number) => number): string {
  return Array.from({ length: TEAM_CODE_LENGTH }, () => TEAM_CODE_ALPHABET[randomIndex(TEAM_CODE_ALPHABET.length)]).join("");
}
/** Everyone starts with a team named after them: "Rachel's team". The founder may rename it. */
export function autoTeamName(fullName: string | null | undefined): string {
  const first = String(fullName ?? "").trim().split(/\s+/)[0].slice(0, 30);
  return first ? `${first}'s team` : "My team";
}
/** A name the founder typed: trimmed, one line, 2 to 40 characters, or null when it is not usable. */
export function cleanTeamName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 40 ? name : null;
}
export const normaliseTeamCode = (raw: string) => raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
export const isTeamCode = (raw: string) => new RegExp(`^[${TEAM_CODE_ALPHABET}]{${TEAM_CODE_LENGTH}}$`).test(raw);

export function teamShareLink(origin: string, code: string, sharerCode?: string): string {
  // The sharer's code rides along so the colleague bonus counts a team-link joiner and the sharer is placed with them.
  return `${origin.replace(/\/+$/, "")}/code-ready/join/${code}${sharerCode ? `?ref=${encodeURIComponent(sharerCode)}` : ""}`;
}
/** WhatsApp message with the link ready to send. Says the next step and its price, never the total first. */
export function teamShareMessage(input: { teamName: string; organiserFirstName: string; link: string }): string {
  return `${input.organiserFirstName} is getting ${input.teamName} Code Ready with Paeds Resus. Join our team, starting with KES ${CODE_READY_FIRST_PAYMENT_KES.toLocaleString("en-KE")}: ${input.link}`;
}
/** One link per person: it leads to the sharer's own team, so it carries only their code. */
export function founderLink(origin: string, sharerCode: string): string {
  return `${origin.replace(/\/+$/, "")}/code-ready?ref=${encodeURIComponent(sharerCode)}`;
}
export function founderShareMessage(input: { firstName: string; link: string }): string {
  return `${input.firstName} is getting colleagues Code Ready (BLS and ACLS) with Paeds Resus. Join ${input.firstName}'s team, starting with KES ${CODE_READY_FIRST_PAYMENT_KES.toLocaleString("en-KE")}: ${input.link}`;
}
export const whatsappShareUrl = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`;
