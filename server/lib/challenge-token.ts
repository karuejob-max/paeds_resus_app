import { createHmac, timingSafeEqual } from "node:crypto";
import { ENV } from "../_core/env";
import { ADULT_ACLS_SCENARIOS } from "../../shared/adult-acls-simulation-world";
import { encodeReferralCode } from "./referral-code";

/**
 * A "Run my code" challenge. The token carries the case, the score and the time of a REAL saved run and is signed by the
 * server, so a link can only show numbers the learner actually earned. Nothing personal is in it: no name, no user id.
 */
const VERSION = "c1";
const secret = () => ENV.cookieSecret || "paeds-resus-challenge-dev";
const sign = (payload: string) => createHmac("sha256", secret()).update(`challenge:${payload}`).digest("base64url").slice(0, 22);

export type ChallengeClaim = { scenarioId: string; score: number; seconds: number };

export function createChallengeToken(claim: ChallengeClaim): string {
  const payload = `${VERSION}.${claim.scenarioId}.${Math.round(claim.score)}.${Math.round(claim.seconds)}`;
  return `${payload}.${sign(payload)}`;
}

export function parseChallengeToken(token: string): ChallengeClaim | null {
  const parts = String(token ?? "").trim().split(".");
  if (parts.length !== 5 || parts[0] !== VERSION) return null;
  const [, scenarioId, scoreRaw, secondsRaw, signature] = parts;
  const score = Number(scoreRaw);
  const seconds = Number(secondsRaw);
  if (!Number.isInteger(score) || score < 0 || score > 100 || !Number.isInteger(seconds) || seconds < 0 || seconds > 3600) return null;
  if (!ADULT_ACLS_SCENARIOS.some((s) => s.id === scenarioId)) return null;
  const expected = Buffer.from(sign(`${VERSION}.${scenarioId}.${score}.${seconds}`));
  const given = Buffer.from(signature ?? "");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { scenarioId, score, seconds };
}

/** Path (not full URL) so the client uses its own origin. The invite code lets a colleague who joins count for the sharer. */
export function challengePath(claim: ChallengeClaim, userId: number): string {
  return `/challenge/${createChallengeToken(claim)}?ref=${encodeReferralCode(userId)}`;
}
