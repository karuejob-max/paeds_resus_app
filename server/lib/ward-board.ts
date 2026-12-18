import { and, inArray } from "drizzle-orm";
import { ahaPracticeLabAttempts } from "../../drizzle/schema";
import { buildWardBoard, boardHeadline, type BoardAttempt } from "../../shared/ward-board";
import { boardTracks } from "../../shared/ward-board-tracks";
import { teamFillLine, seatsLeft } from "../../shared/code-ready-teams";
import { myTeamView } from "./code-ready-teams";
import { encodeReferralCode } from "./referral-code";
import { weeklyChallengeView } from "../../shared/ward-challenge";

/**
 * The ward board for the team the signed-in learner is in, or null when they are in none. Read-only. Teammates are
 * shown by first name only, and only to each other: the caller must be an active member (it is read from their own
 * membership, never from an id the client sends).
 */
export async function wardBoardFor(db: any, userId: number, now: Date = new Date()) {
  const view = await myTeamView(db, userId);
  if (!view) return null;
  const ids = view.members.map((m) => m.userId);
  const rows = ids.length
    ? await db.select({
        userId: ahaPracticeLabAttempts.userId, trackId: ahaPracticeLabAttempts.trackId, scenarioId: ahaPracticeLabAttempts.scenarioId,
        score: ahaPracticeLabAttempts.score, passed: ahaPracticeLabAttempts.passed, criticalFailure: ahaPracticeLabAttempts.criticalFailure,
        scenarioVersion: ahaPracticeLabAttempts.scenarioVersion, createdAt: ahaPracticeLabAttempts.createdAt,
      }).from(ahaPracticeLabAttempts).where(and(inArray(ahaPracticeLabAttempts.userId, ids), inArray(ahaPracticeLabAttempts.trackId, boardTracks.map((t) => t.trackId))))
    : [];
  const attempts: BoardAttempt[] = rows.map((r: any) => ({
    userId: Number(r.userId), trackId: String(r.trackId), scenarioId: String(r.scenarioId), score: Number(r.score ?? 0),
    passed: Boolean(r.passed), criticalFailure: Boolean(r.criticalFailure), scenarioVersion: r.scenarioVersion ?? null, createdAtMs: new Date(r.createdAt).getTime(),
  }));
  const board = buildWardBoard({
    tracks: boardTracks,
    members: view.members.map((m) => ({ userId: m.userId, firstName: m.firstName, isYou: m.isYou })),
    attempts,
    nowMs: now.getTime(),
  });
  return {
    team: { name: view.team.name, code: view.team.code, memberCount: view.members.length, seatsLeft: seatsLeft(view.members.length), fillLine: teamFillLine(view.members.length) },
    headline: boardHeadline(board, view.team.name),
    board,
    /** This week's ward challenge and how the team is getting on with it. */
    challenge: weeklyChallengeView({ tracks: boardTracks, members: view.members.map((m) => ({ userId: m.userId, firstName: m.firstName, isYou: m.isYou })), attempts, nowMs: now.getTime() }),
    /** The learner's own invite code: any link or message that carries it brings a colleague into this team. */
    inviteCode: encodeReferralCode(userId),
  };
}
