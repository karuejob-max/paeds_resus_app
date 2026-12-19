import { describe, expect, it } from "vitest";
import { nairobiWeekStartMs, pickWeeklyChallenge, weekKey, weeklyChallengeNote, weeklyChallengeView } from "./ward-challenge";
import type { BoardAttempt, BoardTrack } from "./ward-board";

const track: BoardTrack = { trackId: "t1", programme: "BLS", label: "BLS", currentVersion: "2", playPath: (id) => `/play/${id}`, scenarios: [{ id: "a", title: "A" }, { id: "b", title: "B" }] };
const members = [{ userId: 1, firstName: "Amina", isYou: true }, { userId: 2, firstName: "Brian", isYou: false }];
// Wednesday 16 Dec 2026, 10:00 Nairobi. The week began Monday 14 Dec 00:00 Nairobi = Sunday 13 Dec 21:00 UTC.
const WED = Date.UTC(2026, 11, 16, 7, 0, 0);
const MON_START = Date.UTC(2026, 11, 13, 21, 0, 0);
const run = (userId: number, scenarioId: string, score: number, createdAtMs: number): BoardAttempt => ({ userId, trackId: "t1", scenarioId, score, passed: score >= 70, criticalFailure: false, scenarioVersion: "2", createdAtMs });

describe("week boundaries (Nairobi)", () => {
  it("starts the week on Monday 00:00 Nairobi, including late Sunday UTC", () => {
    expect(nairobiWeekStartMs(WED)).toBe(MON_START);
    expect(nairobiWeekStartMs(MON_START)).toBe(MON_START);
    expect(nairobiWeekStartMs(MON_START - 1)).toBe(MON_START - 7 * 86_400_000);
    expect(nairobiWeekStartMs(Date.UTC(2026, 11, 20, 20, 59, 59))).toBe(MON_START); // Sunday 23:59 Nairobi
    expect(weekKey(MON_START)).toBe("2026-12-14");
  });
});

describe("pickWeeklyChallenge", () => {
  it("picks a situation nobody had cleared at the start of the week, and keeps it all week", () => {
    const before = [run(1, "a", 90, MON_START - 1000)];
    const during = [...before, run(2, "b", 80, MON_START + 1000)]; // clearing B this week must not change the pick
    const monday = pickWeeklyChallenge({ tracks: [track], members, attempts: before, weekStartMs: MON_START });
    const friday = pickWeeklyChallenge({ tracks: [track], members, attempts: during, weekStartMs: MON_START });
    expect(monday).toMatchObject({ scenarioId: "b", mode: "first_clear", playPath: "/play/b" });
    expect(friday?.scenarioId).toBe("b");
  });
  it("turns into beat-the-best once everything is cleared, aimed at the lowest team best", () => {
    const all = [run(1, "a", 95, 1), run(2, "b", 72, 2)];
    const c = pickWeeklyChallenge({ tracks: [track], members, attempts: all, weekStartMs: MON_START });
    expect(c).toMatchObject({ scenarioId: "b", mode: "beat_best", bestToBeat: { score: 72, firstName: "Brian" } });
  });
  it("has nothing to pick when the team has no situations", () => {
    expect(pickWeeklyChallenge({ tracks: [], members, attempts: [], weekStartMs: MON_START })).toBeNull();
  });
});

describe("weeklyChallengeView", () => {
  it("counts only clears made this week, and is done when everyone has cleared", () => {
    const attempts = [run(1, "a", 90, MON_START - 5), run(1, "b", 75, MON_START + 5000)];
    const v = weeklyChallengeView({ tracks: [track], members, attempts, nowMs: WED });
    expect(v).toMatchObject({ scenarioId: "b", weekKey: "2026-12-14", clearedThisWeek: ["Amina"], memberCount: 2, everyoneCleared: false });
    const all = weeklyChallengeView({ tracks: [track], members, attempts: [...attempts, run(2, "b", 71, MON_START + 9000)], nowMs: WED });
    expect(all?.everyoneCleared).toBe(true);
  });
  it("in beat-the-best mode only a higher score counts", () => {
    const base = [run(1, "a", 95, 1), run(2, "b", 72, 2)];
    expect(weeklyChallengeView({ tracks: [track], members, attempts: [...base, run(1, "b", 72, MON_START + 10)], nowMs: WED })?.clearedThisWeek).toEqual([]);
    expect(weeklyChallengeView({ tracks: [track], members, attempts: [...base, run(1, "b", 80, MON_START + 10)], nowMs: WED })?.clearedThisWeek).toEqual(["Amina"]);
  });
  it("ignores runs from the future and other tracks", () => {
    const v = weeklyChallengeView({ tracks: [track], members, attempts: [run(1, "a", 90, WED + 1000), { ...run(2, "a", 90, MON_START + 1), trackId: "other" }], nowMs: WED });
    expect(v?.clearedThisWeek).toEqual([]);
  });
});

describe("weeklyChallengeNote", () => {
  it("says what to do and by when, and only what is true", () => {
    const c = pickWeeklyChallenge({ tracks: [track], members, attempts: [], weekStartMs: MON_START })!;
    const n = weeklyChallengeNote(c, "Amina's team");
    expect(n.title).toBe("This week's ward challenge: A");
    expect(n.body).toContain("by Sunday");
    expect(n.body).toContain("70% or more with no harmful action");
  });
});
