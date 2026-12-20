import { BASE_VARIANT, BLS_ACTION_LABELS, BLS_SCENARIOS, isBlsVariant, replayBlsRun, scoreBlsSimulation, type BlsAction, type BlsScenarioId } from "../../shared/bls-simulation-world";
import { parseBlsChallengeToken } from "./challenge-token";
import { decodeReferralCode } from "./referral-code";
import { CHALLENGE_NOTES_MAX_PER_HOUR, noteSharer } from "./challenge-sharer-note";

export const BLS_ATTEMPT_NOTIFICATION = "bls_challenge_attempt";
/** Kept for the tests; the cap itself is shared by every programme in challenge-sharer-note. */
export const BLS_ATTEMPT_MAX_PER_HOUR = CHALLENGE_NOTES_MAX_PER_HOUR;

export type BlsAttemptResult = { recorded: boolean; reason?: "invalid_link" | "no_sharer" | "own_link" | "not_finished" | "rate_limited" | "failed"; beatSharer?: boolean };

/**
 * A colleague finished a shared BLS challenge in their browser. The server replays their actions through the same engine, so
 * the score in the note is earned, not claimed. The sharer is told that someone tried it and how they did: never who.
 * Best effort: the visitor's own result never depends on this.
 */
export async function recordBlsChallengeAttempt(
  db: any,
  input: { token: string; ref?: string | null; actions: readonly string[]; /** Which patient the visitor was given; absent means the original script. */ variant?: string | null; viewerUserId?: number | null },
  now: Date = new Date(),
): Promise<BlsAttemptResult> {
  const claim = parseBlsChallengeToken(input.token);
  if (!claim) return { recorded: false, reason: "invalid_link" };
  const sharerId = decodeReferralCode(input.ref);
  if (!sharerId) return { recorded: false, reason: "no_sharer" };
  if (input.viewerUserId && input.viewerUserId === sharerId) return { recorded: false, reason: "own_link" };
  const valid = (a: string): a is BlsAction | "wait" => a === "wait" || a in BLS_ACTION_LABELS;
  if (!input.actions.every(valid)) return { recorded: false, reason: "not_finished" };
  const variant = input.variant ?? BASE_VARIANT;
  if (!isBlsVariant(claim.scenarioId as BlsScenarioId, variant)) return { recorded: false, reason: "not_finished" };
  const state = replayBlsRun(claim.scenarioId as BlsScenarioId, input.actions as (BlsAction | "wait")[], variant);
  if (!state.finished) return { recorded: false, reason: "not_finished" };
  const mine = scoreBlsSimulation(state).score;
  const beatSharer = mine > claim.score;
  const title = BLS_SCENARIOS.find((s) => s.id === claim.scenarioId)?.title ?? "your BLS situation";
  const sent = await noteSharer(db, sharerId, {
    type: BLS_ATTEMPT_NOTIFICATION,
    title: beatSharer ? "A colleague beat your BLS score" : "A colleague tried your BLS challenge",
    body: beatSharer
      ? `They scored ${mine}% on "${title}" and you scored ${claim.score}%. Play it again and take it back.`
      : `They scored ${mine}% on "${title}" and you scored ${claim.score}%. Your link is working: share it with one more colleague.`,
    actionUrl: `/bls-practice?situation=${claim.scenarioId}`,
  }, now);
  if (sent === "rate_limited") return { recorded: false, reason: "rate_limited" };
  if (sent === "failed") return { recorded: false, reason: "failed" };
  return { recorded: true, beatSharer };
}
