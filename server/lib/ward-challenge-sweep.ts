import { and, eq, inArray, sql } from "drizzle-orm";
import { ahaPracticeLabAttempts, codeReadyTeamMembers, codeReadyTeams, inAppNotifications, users } from "../../drizzle/schema";
import { boardTracks } from "../../shared/ward-board-tracks";
import type { BoardAttempt } from "../../shared/ward-board";
import { nairobiWeekStartMs, pickWeeklyChallenge, weekKey, weeklyChallengeNote } from "../../shared/ward-challenge";

export const WARD_CHALLENGE_NOTE_TYPE = "ward_challenge";

/** Rows of the attempts the board counts, for these people. Shared by the board and the Monday sweep so they cannot disagree. */
export async function boardAttemptsFor(db: any, userIds: number[]): Promise<BoardAttempt[]> {
  if (!userIds.length) return [];
  const rows = await db.select({
    userId: ahaPracticeLabAttempts.userId, trackId: ahaPracticeLabAttempts.trackId, scenarioId: ahaPracticeLabAttempts.scenarioId,
    score: ahaPracticeLabAttempts.score, passed: ahaPracticeLabAttempts.passed, criticalFailure: ahaPracticeLabAttempts.criticalFailure,
    scenarioVersion: ahaPracticeLabAttempts.scenarioVersion, createdAt: ahaPracticeLabAttempts.createdAt,
  }).from(ahaPracticeLabAttempts).where(and(inArray(ahaPracticeLabAttempts.userId, userIds), inArray(ahaPracticeLabAttempts.trackId, boardTracks.map((t) => t.trackId))));
  return rows.map((r: any) => ({
    userId: Number(r.userId), trackId: String(r.trackId), scenarioId: String(r.scenarioId), score: Number(r.score ?? 0),
    passed: Boolean(r.passed), criticalFailure: Boolean(r.criticalFailure), scenarioVersion: r.scenarioVersion ?? null, createdAtMs: new Date(r.createdAt).getTime(),
  }));
}

const firstName = (n: unknown, fallback: string) => String(n ?? fallback).trim().split(/\s+/)[0] || fallback;

/**
 * Monday: every Code Ready team with at least two active members gets this week's ward challenge as an in-app note to each
 * member. Once per person per week (the dedupe key carries the week), so running it twice, or late, sends nothing extra.
 * Off unless CODE_READY_TEAMS_ENABLED=true (learners cannot see teams otherwise) and WARD_CHALLENGE_ENABLED is not "false".
 * Never throws.
 */
export async function runWeeklyWardChallenge(db: any, now: Date = new Date()): Promise<{ teams: number; sent: number }> {
  try {
    if (!db || process.env.CODE_READY_TEAMS_ENABLED !== "true" || process.env.WARD_CHALLENGE_ENABLED === "false") return { teams: 0, sent: 0 };
    const weekStartMs = nairobiWeekStartMs(now.getTime());
    const wk = weekKey(weekStartMs);

    const seats = await db.select({ teamId: codeReadyTeamMembers.teamId, userId: codeReadyTeamMembers.userId, name: users.name, teamName: codeReadyTeams.name })
      .from(codeReadyTeamMembers)
      .innerJoin(codeReadyTeams, eq(codeReadyTeams.id, codeReadyTeamMembers.teamId))
      .innerJoin(users, eq(users.id, codeReadyTeamMembers.userId))
      .where(and(eq(codeReadyTeamMembers.status, "active"), eq(codeReadyTeams.status, "forming")));
    const byTeam = new Map<number, { teamName: string; members: { userId: number; firstName: string }[] }>();
    for (const s of seats as any[]) {
      const t = byTeam.get(Number(s.teamId)) ?? { teamName: String(s.teamName), members: [] };
      t.members.push({ userId: Number(s.userId), firstName: firstName(s.name, "Teammate") });
      byTeam.set(Number(s.teamId), t);
    }
    const teams = [...byTeam.entries()].filter(([, t]) => t.members.length >= 2);
    if (!teams.length) return { teams: 0, sent: 0 };

    const allIds = teams.flatMap(([, t]) => t.members.map((m) => m.userId));
    const attempts = await boardAttemptsFor(db, allIds);
    const keyFor = (userId: number, teamId: number) => `${WARD_CHALLENGE_NOTE_TYPE}:${userId}:${teamId}:${wk}`;
    const already = new Set(((await db.select({ k: inAppNotifications.dedupeKey }).from(inAppNotifications)
      .where(and(eq(inAppNotifications.type, WARD_CHALLENGE_NOTE_TYPE), sql`${inAppNotifications.dedupeKey} LIKE ${`%:${wk}`}`))) as { k: string }[]).map((r) => r.k));

    let sent = 0;
    for (const [teamId, team] of teams) {
      const ids = new Set(team.members.map((m) => m.userId));
      const challenge = pickWeeklyChallenge({
        tracks: boardTracks,
        members: team.members.map((m) => ({ userId: m.userId, firstName: m.firstName, isYou: false })),
        attempts: attempts.filter((a) => ids.has(a.userId)),
        weekStartMs,
      });
      if (!challenge) continue;
      const note = weeklyChallengeNote(challenge, team.teamName);
      for (const m of team.members) {
        const dedupeKey = keyFor(m.userId, teamId);
        if (already.has(dedupeKey)) continue;
        await db.insert(inAppNotifications).values({ userId: m.userId, type: WARD_CHALLENGE_NOTE_TYPE, domain: "learning", title: note.title, body: note.body, actionUrl: "/code-ready/board", dedupeKey, read: false });
        sent += 1;
      }
    }
    return { teams: teams.length, sent };
  } catch (error) {
    console.warn("[ward-challenge] sweep skipped:", error instanceof Error ? error.message : error);
    return { teams: 0, sent: 0 };
  }
}
