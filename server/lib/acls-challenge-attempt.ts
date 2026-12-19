import { ADULT_ACLS_SCENARIOS } from "../../shared/adult-acls-simulation-world";
import { parseChallengeToken } from "./challenge-token";
import { decodeReferralCode } from "./referral-code";
import { noteSharer } from "./challenge-sharer-note";

export type AclsAttemptResult = { recorded: boolean; reason?: "invalid_link" | "no_sharer" | "own_link" | "rate_limited" | "failed" };

/**
 * A colleague finished a shared ACLS "Run my code" link in their browser. Unlike BLS, an ACLS run is real-time and cannot be
 * replayed on the server, so no score is taken from the visitor: the sharer is told only that someone played their case.
 * The visitor is never identified. Best effort: their own result never depends on this.
 */
export async function recordAclsChallengeAttempt(
  db: any,
  input: { token: string; ref?: string | null; viewerUserId?: number | null },
  now: Date = new Date(),
): Promise<AclsAttemptResult> {
  const claim = parseChallengeToken(input.token);
  if (!claim) return { recorded: false, reason: "invalid_link" };
  const sharerId = decodeReferralCode(input.ref);
  if (!sharerId) return { recorded: false, reason: "no_sharer" };
  if (input.viewerUserId && input.viewerUserId === sharerId) return { recorded: false, reason: "own_link" };
  const title = ADULT_ACLS_SCENARIOS.find((s) => s.id === claim.scenarioId)?.title ?? "your ACLS case";
  const sent = await noteSharer(db, sharerId, {
    type: "acls_challenge_attempt",
    title: "A colleague tried your ACLS challenge",
    body: `They ran "${title}" from your link, where you scored ${claim.score}%. Run it again to stay ahead, and send the link to one more colleague.`,
    actionUrl: "/simulation-hub",
  }, now);
  if (sent === "rate_limited") return { recorded: false, reason: "rate_limited" };
  if (sent === "failed") return { recorded: false, reason: "failed" };
  return { recorded: true };
}
