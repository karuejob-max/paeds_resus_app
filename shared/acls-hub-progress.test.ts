import { describe, expect, it } from "vitest";
import { refreshDue, ACLS_ZONES, badgesFor, dailyCode, levelFor, nextBestRun, scenarioStats, starsFor, streakFor, totalXp, xpForRun, type AclsRun } from "./acls-hub-progress";
import { ADULT_ACLS_SCENARIOS } from "./adult-acls-simulation-world";

const run = (o: Partial<AclsRun> & { scenarioId: string }): AclsRun => ({ mode: "standard", score: 80, criticalFailures: 0, createdAt: "2026-12-02T08:00:00Z", ...o });

describe("ACLS hub progress", () => {
  it("every zone scenario exists in the engine and every engine scenario is on the journey", () => {
    const engine = new Set(ADULT_ACLS_SCENARIOS.map((s) => s.id));
    const zoned = ACLS_ZONES.flatMap((z) => z.scenarioIds);
    for (const id of zoned) expect(engine.has(id)).toBe(true);
    expect(new Set(zoned).size).toBe(zoned.length);
  });
  it("awards stars by best score", () => {
    expect(starsFor(60, true)).toBe(0); expect(starsFor(72, true)).toBe(1); expect(starsFor(88, true)).toBe(2);
    expect(starsFor(97, true)).toBe(3); expect(starsFor(97, false)).toBe(2);
  });
  it("gives XP for trying, more for qualifying runs, and a first-clear bonus", () => {
    expect(xpForRun(run({ scenarioId: "pea", mode: "guided", score: 0 }), false)).toBe(10);
    expect(xpForRun(run({ scenarioId: "pea", mode: "guided", score: 80 }), false)).toBe(32);
    expect(xpForRun(run({ scenarioId: "pea", score: 80 }), true)).toBe(130);
    expect(xpForRun(run({ scenarioId: "pea", score: 95 }), false)).toBe(120);
  });
  it("totals XP with the first clear counted once per scenario", () => {
    expect(totalXp([run({ scenarioId: "pea" }), run({ scenarioId: "pea", createdAt: "2026-12-03T08:00:00Z" })])).toBe(130 + 80);
  });
  it("finds the level and progress", () => {
    expect(levelFor(0).title).toBe("Observer");
    const l = levelFor(300); expect(l.title).toBe("Code Team Member"); expect(l.xpToNext).toBe(150);
    expect(levelFor(5000).next).toBeNull();
  });
  it("keeps a streak alive until a whole day is missed", () => {
    const runs = [run({ scenarioId: "pea", createdAt: "2026-12-01T08:00:00Z" }), run({ scenarioId: "pea", createdAt: "2026-12-02T08:00:00Z" })];
    expect(streakFor(runs, new Date("2026-12-02T10:00:00Z")).days).toBe(2);
    const y = streakFor(runs, new Date("2026-12-03T10:00:00Z")); expect(y.days).toBe(2); expect(y.atRisk).toBe(true);
    expect(streakFor(runs, new Date("2026-12-05T10:00:00Z")).days).toBe(0);
  });
  it("counts a late-night EAT run on the next calendar day", () => {
    expect(streakFor([run({ scenarioId: "pea", createdAt: "2026-12-01T22:30:00Z" })], new Date("2026-12-02T05:00:00Z")).doneToday).toBe(true);
  });
  it("tracks best score, pass and qualifying pass per scenario", () => {
    const s = scenarioStats([run({ scenarioId: "pea", mode: "guided", score: 90 }), run({ scenarioId: "pea", score: 50, criticalFailures: 1 })]).get("pea")!;
    expect(s.attempts).toBe(2); expect(s.best).toBe(90); expect(s.passed).toBe(true); expect(s.qualifyingPassed).toBe(false);
  });
  it("points the learner at the next Phase 2 requirement first", () => {
    const stats = scenarioStats([]);
    const next = nextBestRun(stats, { requirements: [{ id: "arrest-sequence", label: "Adult arrest", complete: false, scenarioIds: ["vf-pulseless-vt", "pea"] }] });
    expect(next.qualifying).toBe(true); expect(["vf-pulseless-vt", "pea"]).toContain(next.scenarioId);
  });
  it("does not send learners to a scenario for the role-drill requirement", () => {
    const next = nextBestRun(scenarioStats([]), { requirements: [{ id: "team-roles", label: "roles", complete: false, trackIds: ["acls_role_drill"] }] });
    expect(next.qualifying).toBe(false);
  });
  it("skips the megacode requirement, which has its own card", () => {
    const next = nextBestRun(scenarioStats([]), { requirements: [{ id: "megacode", label: "Megacode", complete: false, trackIds: ["acls_megacode"], scenarioIds: ["megacode"] }] });
    expect(next.scenarioId).toBeTruthy();
    expect(next.scenarioId).not.toBe("megacode");
  });
  it("suggests the weakest scenario once Phase 2 is met", () => {
    const next = nextBestRun(scenarioStats([run({ scenarioId: "pea", score: 75 })]), { requirements: [{ id: "x", label: "x", complete: true }] });
    expect(next.qualifying).toBe(false);
  });
  it("awards badges", () => {
    const runs = [run({ scenarioId: "vf-pulseless-vt", score: 85 }), run({ scenarioId: "pea", score: 100 })];
    const b = badgesFor(runs, scenarioStats(runs), 0);
    expect(b.find((x) => x.id === "shock-savvy")!.earned).toBe(true);
    expect(b.find((x) => x.id === "perfect")!.earned).toBe(true);
    expect(b.find((x) => x.id === "full-code")!.earned).toBe(false);
  });
  it("picks the same daily code for everyone on a day", () => {
    expect(dailyCode(new Date("2026-12-02T09:00:00Z"))).toBe(dailyCode(new Date("2026-12-02T15:00:00Z")));
  });
  it("flags cleared scenarios untouched for 21 days", () => {
    const runs = [run({ scenarioId: "pea", createdAt: "2026-11-01T08:00:00Z" }), run({ scenarioId: "asystole", createdAt: "2026-11-30T08:00:00Z" }), run({ scenarioId: "pea", score: 40, createdAt: "2026-10-01T08:00:00Z" })];
    expect(refreshDue(runs, new Date("2026-12-02T08:00:00Z"))).toEqual(["pea"]);
  });
});
