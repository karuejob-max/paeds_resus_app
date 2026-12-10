/** The speed challenge: a learner competes with their own earlier time, never with other people. */
export function formatMinSec(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * One line for the end of a case in which the patient was saved. `previousBest` is the learner's fastest earlier passing run of the same case (null if none).
 * The simulated clock is what counts, so time spent reading and thinking is not punished more than the case itself demands.
 */
export function speedChallengeLine(input: { phase: string; score: number | undefined; seconds: number; previousBest: number | null }): string | null {
  const { phase, score, seconds, previousBest } = input;
  if (phase === "failed" || (score ?? 0) < 70 || !Number.isFinite(seconds) || seconds <= 0) return null;
  const now = formatMinSec(seconds);
  if (previousBest == null || previousBest <= 0) return `Patient saved in ${now}. That is your time to beat (your own decision time on the simulated clock).`;
  if (Math.round(seconds) < Math.round(previousBest)) return `Patient saved in ${now}: a new personal best, ${formatMinSec(previousBest - seconds)} faster than your last best of ${formatMinSec(previousBest)}.`;
  if (Math.round(seconds) === Math.round(previousBest)) return `Patient saved in ${now}, level with your personal best.`;
  return `Patient saved in ${now}. Your best is ${formatMinSec(previousBest)}: ${formatMinSec(seconds - previousBest)} to beat.`;
}
