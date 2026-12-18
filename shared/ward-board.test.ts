import { describe, expect, it } from "vitest";
import { boardHeadline, buildWardBoard, isClearedAttempt, type BoardAttempt, type BoardTrack } from "./ward-board";
import { boardTracks } from "./ward-board-tracks";

const track: BoardTrack = {
  trackId: "t1", programme: "BLS", label: "BLS", currentVersion: "2",
  playPath: (id) => `/play/${id}`, scenarios: [{ id: "a", title: "A" }, { id: "b", title: "B" }, { id: "c", title: "C" }],
};
const members = [{ userId: 1, firstName: "Amina", isYou: true }, { userId: 2, firstName: "Brian", isYou: false }];
const NOW = 1_800_000_000_000;
const run = (userId: number, scenarioId: string, score: number, over: Partial<BoardAttempt> = {}): BoardAttempt =>
  ({ userId, trackId: "t1", scenarioId, score, passed: score >= 70, criticalFailure: false, scenarioVersion: "2", createdAtMs: NOW - 1000, ...over });

describe("isClearedAttempt", () => {
  it("needs 70 or more, no critical failure, and the current version", () => {
    expect(isClearedAttempt(run(1, "a", 70), track)).toBe(true);
    expect(isClearedAttempt(run(1, "a", 69), track)).toBe(false);
    expect(isClearedAttempt(run(1, "a", 95, { criticalFailure: true }), track)).toBe(false);
    expect(isClearedAttempt(run(1, "a", 95, { scenarioVersion: "1" }), track)).toBe(false);
  });
});

describe("buildWardBoard", () => {
  const board = buildWardBoard({ tracks: [track], members, nowMs: NOW, attempts: [
    run(1, "a", 90), run(2, "a", 75), run(1, "b", 50), run(2, "b", 60, { scenarioVersion: "1" }),
  ] });

  it("counts a situation as cleared for the team when anyone has cleared it", () => {
    expect(board.team).toMatchObject({ cleared: 1, total: 3, percent: 33, needsHand: 2 });
    expect(board.tracks[0].situations.map((s) => s.clearedBy)).toEqual([2, 0, 0]);
  });
  it("shows who holds the team best, by first name", () => {
    expect(board.tracks[0].situations[0].teamBest).toEqual({ score: 90, firstName: "Amina" });
  });
  it("ignores runs on an older version of the situation", () => {
    expect(board.tracks[0].situations[1].cells.find((c) => c.userId === 2)?.bestScore).toBeNull();
  });
  it("lists situations nobody has cleared as needing a hand, and suggests the first one", () => {
    expect(board.tracks[0].situations[1].needsHand).toBe(true);
    expect(board.next).toMatchObject({ scenarioId: "b", playPath: "/play/b" });
    expect(board.next?.reason).toContain("Someone has tried it");
    expect(board.tracks[0].situations[2].cells.every((c) => c.bestScore === null)).toBe(true);
  });
  it("ranks members by situations cleared and counts this week's runs", () => {
    expect(board.members.map((m) => [m.firstName, m.cleared, m.total])).toEqual([["Amina", 1, 3], ["Brian", 1, 3]]);
    expect(board.team.runsThisWeek).toBe(4);
  });
  it("never counts people who are not on the team, or other tracks", () => {
    const b = buildWardBoard({ tracks: [track], members, nowMs: NOW, attempts: [run(99, "a", 100), { ...run(1, "a", 100), trackId: "other" }] });
    expect(b.team.cleared).toBe(0);
    expect(b.next?.reason).toContain("Nobody on the team has played it yet");
  });
  it("has no next situation once everything is cleared", () => {
    const all = buildWardBoard({ tracks: [track], members, nowMs: NOW, attempts: [run(1, "a", 80), run(2, "b", 80), run(1, "c", 80)] });
    expect(all.next).toBeNull();
    expect(boardHeadline(all, "Amina's team")).toContain("cleared every situation");
  });
});

describe("boardHeadline", () => {
  it("states only what is true", () => {
    const b = buildWardBoard({ tracks: [track], members, nowMs: NOW, attempts: [run(1, "a", 80)] });
    expect(boardHeadline(b, "Amina's team")).toBe("Amina's team has cleared 1 of 3 situations. 2 are still waiting for someone on the team, and the team played 1 run this week.");
    expect(boardHeadline(buildWardBoard({ tracks: [track], members, nowMs: NOW, attempts: [] }), "X")).toContain("has not cleared a situation yet");
  });
});

describe("boardTracks", () => {
  it("covers BLS first, then ACLS, with real situations and play paths", () => {
    expect(boardTracks.map((t) => t.trackId)).toEqual(["bls_world", "adult_acls_world"]);
    for (const t of boardTracks) { expect(t.scenarios.length).toBeGreaterThan(0); expect(t.playPath(t.scenarios[0].id)).toMatch(/^\//); }
  });
});
