import { afterEach, describe, expect, it } from "vitest";
import { runWeeklyWardChallenge } from "./ward-challenge-sweep";

const MONDAY = new Date(Date.UTC(2026, 11, 14, 5, 20, 0)); // Monday 08:20 Nairobi
/** Answers the sweep's selects in order: seats, attempts, already-sent notes. */
function fakeDb(seats: unknown[], attempts: unknown[] = [], already: unknown[] = []) {
  const queue = [seats, attempts, already];
  const inserted: any[] = [];
  const next = () => { const rows = queue.shift() ?? []; const c: any = { from: () => c, innerJoin: () => c, where: () => c, then: (res: any) => res(rows) }; return c; };
  return { inserted, select: () => next(), insert: () => ({ values: async (v: any) => { inserted.push(v); } }) };
}
const seat = (teamId: number, userId: number, name: string) => ({ teamId, userId, name, teamName: `Team ${teamId}` });

afterEach(() => { delete process.env.CODE_READY_TEAMS_ENABLED; delete process.env.WARD_CHALLENGE_ENABLED; });

describe("runWeeklyWardChallenge", () => {
  it("sends nothing unless Code Ready teams are switched on, or the challenge is switched off", async () => {
    const db = fakeDb([seat(1, 1, "A B"), seat(1, 2, "C D")]);
    expect(await runWeeklyWardChallenge(db, MONDAY)).toEqual({ teams: 0, sent: 0 });
    process.env.CODE_READY_TEAMS_ENABLED = "true"; process.env.WARD_CHALLENGE_ENABLED = "false";
    expect(await runWeeklyWardChallenge(fakeDb([seat(1, 1, "A B"), seat(1, 2, "C D")]), MONDAY)).toEqual({ teams: 0, sent: 0 });
  });
  it("sends each member of a team of two or more this week's challenge once, and skips one-person teams", async () => {
    process.env.CODE_READY_TEAMS_ENABLED = "true";
    const db = fakeDb([seat(1, 1, "Amina Otieno"), seat(1, 2, "Brian K"), seat(2, 3, "Solo S")]);
    expect(await runWeeklyWardChallenge(db, MONDAY)).toEqual({ teams: 1, sent: 2 });
    expect(db.inserted.map((r) => r.userId).sort()).toEqual([1, 2]);
    expect(db.inserted[0]).toMatchObject({ type: "ward_challenge", domain: "learning", actionUrl: "/code-ready/board", read: false });
    expect(db.inserted[0].title).toContain("This week's ward challenge");
    expect(db.inserted[0].dedupeKey).toMatch(/^ward_challenge:\d+:1:2026-12-14$/);
  });
  it("sends nothing twice for the same week", async () => {
    process.env.CODE_READY_TEAMS_ENABLED = "true";
    const db = fakeDb([seat(1, 1, "A"), seat(1, 2, "B")], [], [{ k: "ward_challenge:1:1:2026-12-14" }, { k: "ward_challenge:2:1:2026-12-14" }]);
    expect(await runWeeklyWardChallenge(db, MONDAY)).toEqual({ teams: 1, sent: 0 });
  });
  it("never throws", async () => {
    process.env.CODE_READY_TEAMS_ENABLED = "true";
    expect(await runWeeklyWardChallenge({ select: () => { throw new Error("down"); } }, MONDAY)).toEqual({ teams: 0, sent: 0 });
  });
});
