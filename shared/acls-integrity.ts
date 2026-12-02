/** Fair-play signals for ACLS quizzes. They prompt a human look; they never fail or block a learner. */
export type AttemptRow = { userId: number; kind: "drill" | "role_run"; role: string; total: number; passed: boolean; startedAt: number; completedAt: number };
export type IntegritySignal = { userId: number; type: "too_fast" | "rapid_retries"; detail: string; at: number };

export const MIN_SECONDS_PER_QUESTION = 3;
export const RETRY_WINDOW_MS = 60 * 60 * 1000;
export const RETRY_LIMIT = 5;

/** Role runs include scripted steps with server round trips, so the floor there is lower. */
const floorFor = (a: AttemptRow) => (a.kind === "role_run" ? 2 : MIN_SECONDS_PER_QUESTION);

export function integritySignals(attempts: readonly AttemptRow[]): IntegritySignal[] {
  const out: IntegritySignal[] = [];
  for (const a of attempts) {
    if (a.total <= 0) continue;
    const secs = Math.max(0, (a.completedAt - a.startedAt) / 1000);
    if (a.passed && secs / a.total < floorFor(a)) out.push({ userId: a.userId, type: "too_fast", at: a.completedAt, detail: `Passed ${a.total} questions in ${Math.round(secs)}s (${a.role}); a person reading them would take longer.` });
  }
  const byUser = new Map<number, AttemptRow[]>();
  for (const a of attempts) { const l = byUser.get(a.userId) ?? []; l.push(a); byUser.set(a.userId, l); }
  for (const [userId, list] of byUser) {
    const times = list.map((a) => a.completedAt).sort((x, y) => x - y);
    for (let i = 0; i + RETRY_LIMIT <= times.length; i++) {
      if (times[i + RETRY_LIMIT - 1] - times[i] <= RETRY_WINDOW_MS) { out.push({ userId, type: "rapid_retries", at: times[i + RETRY_LIMIT - 1], detail: `${RETRY_LIMIT} quiz attempts within an hour; may be guessing through the bank.` }); break; }
    }
  }
  return out.sort((a, b) => b.at - a.at);
}
