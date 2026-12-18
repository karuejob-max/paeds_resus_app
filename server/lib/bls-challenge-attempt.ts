import { and, count, eq, gt } from "drizzle-orm";
import { inAppNotifications } from "../../drizzle/schema";
import { BLS_ACTION_LABELS, BLS_SCENARIOS, replayBlsRun, scoreBlsSimulation, type BlsAction } from "../../shared/bls-simulation-world";
import { parseBlsChallengeToken } from "./challenge-token";
import { decodeReferralCode } from "./referral-code";

export const BLS_ATTEMPT_NOTIFICATION = "bls_challenge_attempt";
/** At most this many "a colleague tried it" notes per person per hour, so a shared link can never flood anyone's inbox. */
export const BLS_ATTEMPT_MAX_PER_HOUR = 5;

export type BlsAttemptResult = { recorded: boolean; reason?: "invalid_link" | "no_sharer" | "own_link" | "not_finished" | "rate_limited" | "failed"; beatSharer?: boolean };

/**
 * A colleague finished a shared BLS challenge in their browser. The server replays their actions through the same engine, so
 * the score in the note is earned, not claimed. The sharer is told that someone tried it and how they did: never who.
 * Best effort: the visitor's own result never depends on this.
 */
export async function recordBlsChallengeAttempt(
  db: any,
  input: { token: string; ref?: string | null; actions: readonly string[]; viewerUserId?: number | null },
  now: Date = new Date(),
): Promise<BlsAttemptResult> {
  const claim = parseBlsChallengeToken(input.token);
  if (!claim) return { recorded: false, reason: "invalid_link" };
  const sharerId = decodeReferralCode(input.ref);
  if (!sharerId) return { recorded: false, reason: "no_sharer" };
  if (input.viewerUserId && input.viewerUserId === sharerId) return { recorded: false, reason: "own_link" };
  const valid = (a: string): a is BlsAction | "wait" => a === "wait" || a in BLS_ACTION_LABELS;
  if (!input.actions.every(valid)) return { recorded: false, reason: "not_finished" };
  const state = replayBlsRun(claim.scenarioId as never, input.actions as (BlsAction | "wait")[]);
  if (!state.finished) return { recorded: false, reason: "not_finished" };
  const mine = scoreBlsSimulation(state).score;
  const beatSharer = mine > claim.score;
  if (!db) return { recorded: false, reason: "failed" };
  try {
    const since = new Date(now.getTime() - 60 * 60 * 1000);
    const [row] = await db.select({ n: count() }).from(inAppNotifications)
      .where(and(eq(inAppNotifications.userId, sharerId), eq(inAppNotifications.type, BLS_ATTEMPT_NOTIFICATION), gt(inAppNotifications.createdAt, since)));
    if (Number(row?.n ?? 0) >= BLS_ATTEMPT_MAX_PER_HOUR) return { recorded: false, reason: "rate_limited" };
    const title = BLS_SCENARIOS.find((s) => s.id === claim.scenarioId)?.title ?? "your BLS situation";
    await db.insert(inAppNotifications).values({
      userId: sharerId,
      type: BLS_ATTEMPT_NOTIFICATION,
      domain: "training",
      title: beatSharer ? "A colleague beat your BLS score" : "A colleague tried your BLS challenge",
      body: beatSharer
        ? `They scored ${mine}% on "${title}" and you scored ${claim.score}%. Play it again and take it back.`
        : `They scored ${mine}% on "${title}" and you scored ${claim.score}%. Your link is working: share it with one more colleague.`,
      actionUrl: `/bls-practice?situation=${claim.scenarioId}`,
      read: false,
    });
    return { recorded: true, beatSharer };
  } catch (error) {
    console.warn("[BLS challenge] attempt note skipped:", error instanceof Error ? error.message : error);
    return { recorded: false, reason: "failed" };
  }
}
