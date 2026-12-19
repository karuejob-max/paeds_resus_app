import { and, count, eq, gt, inArray } from "drizzle-orm";
import { ahaPracticeLabAttempts, inAppNotifications, users } from "../../drizzle/schema";
import { boardTracks } from "../../shared/ward-board-tracks";
import { BOARD_PASS_MARK } from "../../shared/ward-board";
import { planTeammateNotes, TEAMMATE_NOTE_TYPE } from "../../shared/teammate-cleared";
import { getActiveMembership, memberIds } from "./code-ready-teams";

/**
 * Called right after a learner's run is saved. If it is the first time they have cleared that situation and they are in a
 * Code Ready team, the teammates who have not cleared it are told. Best effort: it never throws and never delays or changes
 * the learner's own result. Teammates see a first name only.
 */
export async function notifyTeammatesOfFirstClear(
  db: any,
  run: { userId: number; trackId: string; scenarioId: string; score: number; criticalFailure: boolean },
  now: Date = new Date(),
): Promise<{ sent: number }> {
  try {
    if (!db || run.score < BOARD_PASS_MARK || run.criticalFailure) return { sent: 0 };
    const track = boardTracks.find((t) => t.trackId === run.trackId);
    const scenario = track?.scenarios.find((s) => s.id === run.scenarioId);
    if (!track || !scenario) return { sent: 0 };

    const clearedRows = (userIds: number[]) => db.select({ userId: ahaPracticeLabAttempts.userId, n: count() }).from(ahaPracticeLabAttempts)
      .where(and(inArray(ahaPracticeLabAttempts.userId, userIds), eq(ahaPracticeLabAttempts.trackId, run.trackId), eq(ahaPracticeLabAttempts.scenarioId, run.scenarioId), eq(ahaPracticeLabAttempts.criticalFailure, false), gt(ahaPracticeLabAttempts.score, BOARD_PASS_MARK - 1)))
      .groupBy(ahaPracticeLabAttempts.userId);

    // The run is already saved, so exactly one clearing run means this was the first.
    const own = (await clearedRows([run.userId])) as { userId: number; n: number }[];
    if (Number(own[0]?.n ?? 0) !== 1) return { sent: 0 };

    const membership = await getActiveMembership(db, run.userId);
    if (!membership) return { sent: 0 };
    const mates = (await memberIds(db, membership.teamId)).filter((id: number) => id !== run.userId);
    if (!mates.length) return { sent: 0 };

    const cleared = new Set(((await clearedRows(mates)) as { userId: number }[]).map((r) => Number(r.userId)));
    const keyFor = (id: number) => `${TEAMMATE_NOTE_TYPE}:${id}:${run.userId}:${run.trackId}:${run.scenarioId}`;
    const told = new Set(((await db.select({ k: inAppNotifications.dedupeKey }).from(inAppNotifications).where(inArray(inAppNotifications.dedupeKey, mates.map(keyFor)))) as { k: string }[]).map((r) => r.k));
    const since = new Date(now.getTime() - 60 * 60 * 1000);
    const recent = (await db.select({ userId: inAppNotifications.userId, n: count() }).from(inAppNotifications)
      .where(and(inArray(inAppNotifications.userId, mates), eq(inAppNotifications.type, TEAMMATE_NOTE_TYPE), gt(inAppNotifications.createdAt, since))).groupBy(inAppNotifications.userId)) as { userId: number; n: number }[];
    const recentBy = new Map(recent.map((r) => [Number(r.userId), Number(r.n)]));
    const [me] = await db.select({ name: users.name }).from(users).where(eq(users.id, run.userId)).limit(1);

    const notes = planTeammateNotes({
      clearerUserId: run.userId,
      clearerFirstName: String(me?.name ?? "").trim().split(/\s+/)[0] ?? "",
      trackId: run.trackId, scenarioId: run.scenarioId, situationTitle: scenario.title, score: run.score, playPath: track.playPath(run.scenarioId),
      teammates: mates.map((id: number) => ({ userId: id, alreadyCleared: cleared.has(id), alreadyToldAbout: told.has(keyFor(id)), notesLastHour: recentBy.get(id) ?? 0 })),
    });
    for (const n of notes) {
      await db.insert(inAppNotifications).values({ userId: n.userId, type: TEAMMATE_NOTE_TYPE, domain: "learning", title: n.title, body: n.body, actionUrl: n.actionUrl, dedupeKey: n.dedupeKey, relatedId: run.userId, read: false });
    }
    return { sent: notes.length };
  } catch (error) {
    console.warn("[teammate-cleared] skipped:", error instanceof Error ? error.message : error);
    return { sent: 0 };
  }
}
