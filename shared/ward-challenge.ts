import { buildWardBoard, isClearedAttempt, type BoardAttempt, type BoardMember, type BoardTrack, type NextForTeam } from "./ward-board";

/**
 * The weekly ward challenge: one situation the whole team is asked to clear this week. Pure rules, no database and no clock.
 *
 * The pick is derived from how the team stood at the START of the week (Monday 00:00 Nairobi), by ignoring runs made since.
 * So it is the same situation all week for everyone, on the board and in the Monday note, without storing anything.
 * Order of choice: a situation nobody on the team has cleared (foundations first); once everything is cleared, the one
 * where the team's best score is lowest, and the challenge becomes "beat the team best".
 */
const NAIROBI_OFFSET_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Monday 00:00 Nairobi (UTC+3, no daylight saving) at or before this moment, as a UTC timestamp. */
export function nairobiWeekStartMs(nowMs: number): number {
  const local = nowMs + NAIROBI_OFFSET_MS;
  const dayStart = Math.floor(local / DAY_MS) * DAY_MS;
  const weekday = new Date(dayStart).getUTCDay(); // 0 = Sunday
  const sinceMonday = (weekday + 6) % 7;
  return dayStart - sinceMonday * DAY_MS - NAIROBI_OFFSET_MS;
}

/** A stable label for the week, e.g. "2026-12-14" (the Monday, Nairobi date). Used to make sure a note is sent once per week. */
export function weekKey(weekStartMs: number): string {
  return new Date(weekStartMs + NAIROBI_OFFSET_MS).toISOString().slice(0, 10);
}

export type WeeklyChallenge = {
  trackId: string;
  scenarioId: string;
  title: string;
  playPath: string;
  mode: "first_clear" | "beat_best";
  /** One plain line saying why this one. */
  reason: string;
  /** Only for beat_best: the score to beat and whose it is. */
  bestToBeat: { score: number; firstName: string } | null;
};

export type WeeklyChallengeView = WeeklyChallenge & {
  weekKey: string;
  /** Teammates who have cleared it since the week began, by first name. */
  clearedThisWeek: string[];
  memberCount: number;
  everyoneCleared: boolean;
};

function fromNext(next: NextForTeam): WeeklyChallenge {
  return { trackId: next.trackId, scenarioId: next.scenarioId, title: next.title, playPath: next.playPath, mode: "first_clear", reason: next.reason, bestToBeat: null };
}

export function pickWeeklyChallenge(input: { tracks: readonly BoardTrack[]; members: readonly BoardMember[]; attempts: readonly BoardAttempt[]; weekStartMs: number }): WeeklyChallenge | null {
  const before = input.attempts.filter((a) => a.createdAtMs < input.weekStartMs);
  const board = buildWardBoard({ tracks: input.tracks, members: input.members, attempts: before, nowMs: input.weekStartMs });
  if (board.next) return fromNext(board.next);
  let weakest: { trackId: string; s: (typeof board.tracks)[number]["situations"][number]; playPath: string } | null = null;
  for (const t of board.tracks) for (const s of t.situations) {
    if (!s.teamBest) continue;
    if (!weakest || s.teamBest.score < (weakest.s.teamBest?.score ?? 101)) weakest = { trackId: t.trackId, s, playPath: s.playPath };
  }
  if (!weakest || !weakest.s.teamBest) return null;
  return {
    trackId: weakest.trackId, scenarioId: weakest.s.id, title: weakest.s.title, playPath: weakest.playPath, mode: "beat_best",
    reason: `The team has cleared everything. This is where your best score is lowest, at ${weakest.s.teamBest.score}%.`,
    bestToBeat: weakest.s.teamBest,
  };
}

/** The challenge plus how the team is getting on with it this week. */
export function weeklyChallengeView(input: { tracks: readonly BoardTrack[]; members: readonly BoardMember[]; attempts: readonly BoardAttempt[]; nowMs: number }): WeeklyChallengeView | null {
  const weekStartMs = nairobiWeekStartMs(input.nowMs);
  const challenge = pickWeeklyChallenge({ ...input, weekStartMs });
  if (!challenge) return null;
  const track = input.tracks.find((t) => t.trackId === challenge.trackId);
  const best = challenge.bestToBeat?.score ?? 0;
  const done = new Set<number>();
  if (track) for (const a of input.attempts) {
    if (a.trackId !== challenge.trackId || a.scenarioId !== challenge.scenarioId || a.createdAtMs < weekStartMs || a.createdAtMs > input.nowMs) continue;
    if (!isClearedAttempt(a, track)) continue;
    if (challenge.mode === "beat_best" && a.score <= best) continue;
    done.add(a.userId);
  }
  const names = input.members.filter((m) => done.has(m.userId)).map((m) => m.firstName);
  return { ...challenge, weekKey: weekKey(weekStartMs), clearedThisWeek: names, memberCount: input.members.length, everyoneCleared: input.members.length > 0 && names.length === input.members.length };
}

/** The Monday note, in plain words. */
export function weeklyChallengeNote(c: WeeklyChallenge, teamName: string): { title: string; body: string } {
  return c.mode === "first_clear"
    ? { title: `This week's ward challenge: ${c.title}`, body: `${teamName}: ${c.reason} Can the whole team clear it by Sunday? Each of you only needs one run of 70% or more with no harmful action.` }
    : { title: `This week's ward challenge: beat ${c.bestToBeat?.firstName ?? "the team"}'s ${c.bestToBeat?.score ?? ""}% on ${c.title}`, body: `${teamName} has cleared every situation. ${c.reason} Who can beat it by Sunday?` };
}
