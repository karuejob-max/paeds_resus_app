import { ACLS_ZONES, PASS_SCORE } from "./acls-hub-progress";

/**
 * Anonymous team progress for an institution. Peers never see one another's names or scores:
 * the board is about the team's shared goal, not a ranking of colleagues.
 */
export type TeamRun = { userId: number; scenarioId: string; score: number; criticalFailures: number; createdAtMs: number };
export type TeamBoard = {
  members: number; activeThisWeek: number; weeklyRuns: number; weeklyGoal: number; goalPercent: number;
  clearedAll: number; averageCleared: number; scenarioCount: number;
  focus: { scenarioId: string; passRatePercent: number } | null;
  streakDays: number;
};

/** Five, not three: with three people each viewer could subtract their own data and learn the other two's. */
export const MIN_TEAM_SIZE = 5;
const DAY = 86_400_000;
const EAT_MS = 3 * 3_600_000;
const day = (ms: number) => new Date(ms + EAT_MS).toISOString().slice(0, 10);
const prev = (d: string) => new Date(new Date(`${d}T00:00:00Z`).getTime() - DAY).toISOString().slice(0, 10);

const ALL_SCENARIOS = ACLS_ZONES.flatMap((z) => z.scenarioIds as readonly string[]);

export function buildTeamBoard(memberIds: readonly number[], runs: readonly TeamRun[], nowMs: number): TeamBoard | null {
  const ids = new Set(memberIds);
  if (ids.size < MIN_TEAM_SIZE) return null;
  const mine = runs.filter((r) => ids.has(r.userId));
  const week = mine.filter((r) => nowMs - r.createdAtMs <= 7 * DAY);
  const cleared = new Map<number, Set<string>>();
  for (const r of mine) if (r.score >= PASS_SCORE && r.criticalFailures === 0) { const s = cleared.get(r.userId) ?? new Set(); s.add(r.scenarioId); cleared.set(r.userId, s); }
  const clearedCounts = [...ids].map((id) => cleared.get(id)?.size ?? 0);
  const weeklyGoal = Math.max(5, ids.size * 2);
  // Team focus: the scenario with the lowest pass rate among scenarios the team has actually attempted at least 3 times.
  const perScenario = new Map<string, { runs: number; passes: number }>();
  for (const r of mine) { const p = perScenario.get(r.scenarioId) ?? { runs: 0, passes: 0 }; p.runs++; if (r.score >= PASS_SCORE && r.criticalFailures === 0) p.passes++; perScenario.set(r.scenarioId, p); }
  const focus = [...perScenario].filter(([, p]) => p.runs >= 3).map(([scenarioId, p]) => ({ scenarioId, passRatePercent: Math.round((p.passes / p.runs) * 100) })).sort((a, b) => a.passRatePercent - b.passRatePercent)[0] ?? null;
  const days = new Set(mine.map((r) => day(r.createdAtMs)));
  const today = day(nowMs);
  let cursor = days.has(today) ? today : prev(today); let streakDays = 0;
  while (days.has(cursor)) { streakDays++; cursor = prev(cursor); }
  return {
    members: ids.size, activeThisWeek: new Set(week.map((r) => r.userId)).size, weeklyRuns: week.length, weeklyGoal,
    goalPercent: Math.min(100, Math.round((week.length / weeklyGoal) * 100)),
    clearedAll: clearedCounts.filter((n) => n >= ALL_SCENARIOS.length).length,
    averageCleared: Math.round((clearedCounts.reduce((a, b) => a + b, 0) / ids.size) * 10) / 10,
    scenarioCount: ALL_SCENARIOS.length, focus, streakDays,
  };
}
