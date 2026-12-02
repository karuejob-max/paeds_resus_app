import { describe, expect, it } from "vitest";
import { buildTeamBoard, MIN_TEAM_SIZE, type TeamRun } from "./acls-team-board";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const run = (o: Partial<TeamRun>): TeamRun => ({ userId: 1, scenarioId: "pea", score: 90, criticalFailures: 0, createdAtMs: NOW - 3_600_000, ...o });

describe("team board", () => {
  it("is withheld for teams too small to stay anonymous", () => {
    expect(buildTeamBoard([1, 2, 3, 4], [run({})], NOW)).toBeNull();
    expect(MIN_TEAM_SIZE).toBe(5);
  });
  it("counts weekly runs against a goal that scales with team size", () => {
    const b = buildTeamBoard([1, 2, 3, 4, 5, 6], [run({}), run({ userId: 2 }), run({ createdAtMs: NOW - 10 * 86_400_000 })], NOW)!;
    expect(b.weeklyGoal).toBe(12);
    expect(b.weeklyRuns).toBe(2);
    expect(b.activeThisWeek).toBe(2);
    expect(b.goalPercent).toBe(17);
  });
  it("ignores runs from people outside the team and critical-failure passes", () => {
    const b = buildTeamBoard([1, 2, 3, 4, 5], [run({ userId: 99 }), run({ criticalFailures: 1 })], NOW)!;
    expect(b.averageCleared).toBe(0);
    expect(b.weeklyRuns).toBe(1);
  });
  it("names the scenario the team struggles with once it has enough runs", () => {
    const runs = [run({ scenarioId: "asystole", score: 40 }), run({ scenarioId: "asystole", score: 50, userId: 2 }), run({ scenarioId: "asystole", score: 80, userId: 3 }), run({ scenarioId: "pea" })];
    expect(buildTeamBoard([1, 2, 3, 4, 5], runs, NOW)!.focus).toEqual({ scenarioId: "asystole", passRatePercent: 33 });
  });
  it("counts a team streak in Nairobi days", () => {
    const runs = [run({}), run({ userId: 2, createdAtMs: NOW - 86_400_000 }), run({ userId: 3, createdAtMs: NOW - 2 * 86_400_000 })];
    expect(buildTeamBoard([1, 2, 3, 4, 5], runs, NOW)!.streakDays).toBe(3);
  });
});
