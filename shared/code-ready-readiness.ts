/**
 * Team readiness: when can a Code Ready team say "we are Code Ready"? Pure rules, no database and no clock, so the
 * server and the page agree and the rules are easy to test. Rule agreed in docs/code-ready/DEFINITIONS.md:
 * at least 4 members, the ward board fully cleared by the team, every member has passed the BLS and ACLS exams,
 * and every member has been signed off on a hands-on day. It stays valid for 90 days from the latest sign-off.
 * The place the team works is declared by the team, never verified by Paeds Resus.
 */
export const TEAM_READY_MIN_MEMBERS = 4;
export const TEAM_READY_VALID_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReadinessInput = {
  memberIds: number[];
  boardTotal: number;
  boardNeedingAHand: number;
  /** Members who have passed both the BLS and ACLS final exams. */
  examPassedIds: number[];
  /** When each member was signed off on a hands-on day (ms), by user id. */
  signedOffAtMs: Record<number, number>;
  nowMs: number;
};

export type ReadinessCheck = { key: "members" | "board" | "exams" | "handson"; label: string; done: boolean; detail: string };
export type TeamReadiness = {
  ready: boolean;
  /** True when every check was met once but the 90 days have run out. */
  lapsed: boolean;
  validUntilMs: number | null;
  checks: ReadinessCheck[];
};

export function teamReadiness(i: ReadinessInput): TeamReadiness {
  const n = i.memberIds.length;
  const examDone = i.memberIds.filter((id) => i.examPassedIds.includes(id)).length;
  const signed = i.memberIds.filter((id) => i.signedOffAtMs[id] != null);
  const checks: ReadinessCheck[] = [
    { key: "members", label: `At least ${TEAM_READY_MIN_MEMBERS} on the team`, done: n >= TEAM_READY_MIN_MEMBERS, detail: `${n} of ${TEAM_READY_MIN_MEMBERS}` },
    { key: "board", label: "Every ward-board situation cleared by someone on the team", done: i.boardTotal > 0 && i.boardNeedingAHand === 0, detail: i.boardTotal === 0 ? "No situations yet" : `${i.boardTotal - i.boardNeedingAHand} of ${i.boardTotal}` },
    { key: "exams", label: "Everyone has passed the BLS and ACLS exams", done: n > 0 && examDone === n, detail: `${examDone} of ${n}` },
    { key: "handson", label: "Everyone signed off on a hands-on day", done: n > 0 && signed.length === n, detail: `${signed.length} of ${n}` },
  ];
  const allMet = checks.every((c) => c.done);
  const latest = allMet ? Math.max(...signed.map((id) => i.signedOffAtMs[id])) : null;
  const validUntilMs = latest == null ? null : latest + TEAM_READY_VALID_DAYS * DAY_MS;
  const expired = validUntilMs != null && i.nowMs > validUntilMs;
  return { ready: allMet && !expired, lapsed: allMet && expired, validUntilMs, checks };
}
