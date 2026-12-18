import { describe, expect, it, vi } from "vitest";

let membership: any = { teamId: 9 };
let mates = [1, 2, 3];
vi.mock("./code-ready-teams", () => ({ getActiveMembership: async () => membership, memberIds: async () => mates }));
import { notifyTeammatesOfFirstClear } from "./teammate-cleared";
import { boardTracks } from "../../shared/ward-board-tracks";

const scenarioId = boardTracks[0].scenarios[0].id;
const run = { userId: 1, trackId: "bls_world", scenarioId, score: 88, criticalFailure: false };

/** A db whose selects answer from a queue, in the order the code asks: own clears, teammates' clears, already told, recent notes, name. */
function fakeDb(answers: unknown[][]) {
  const inserted: any[] = [];
  const next = () => { const rows = answers.shift() ?? []; const chain: any = { from: () => chain, where: () => chain, groupBy: () => chain, limit: () => chain, then: (res: any) => res(rows) }; return chain; };
  return { inserted, select: () => next(), insert: () => ({ values: async (v: any) => { inserted.push(v); } }) };
}

describe("notifyTeammatesOfFirstClear", () => {
  it("tells the teammates who have not cleared it, by first name, once", async () => {
    membership = { teamId: 9 }; mates = [1, 2, 3];
    const db = fakeDb([[{ userId: 1, n: 1 }], [{ userId: 3, n: 1 }], [], [], [{ name: "Brian Otieno" }]]);
    expect(await notifyTeammatesOfFirstClear(db, run)).toEqual({ sent: 1 });
    expect(db.inserted[0]).toMatchObject({ userId: 2, type: "teammate_cleared", domain: "learning", title: "Brian cleared a situation on your team", relatedId: 1, read: false });
    expect(db.inserted[0].dedupeKey).toBe(`teammate_cleared:2:1:bls_world:${scenarioId}`);
    expect(db.inserted[0].body).not.toContain("Otieno");
  });
  it("says nothing when it was not their first clear, or the run did not clear", async () => {
    const again = fakeDb([[{ userId: 1, n: 2 }]]);
    expect(await notifyTeammatesOfFirstClear(again, run)).toEqual({ sent: 0 });
    expect(await notifyTeammatesOfFirstClear(fakeDb([]), { ...run, score: 69 })).toEqual({ sent: 0 });
    expect(await notifyTeammatesOfFirstClear(fakeDb([]), { ...run, criticalFailure: true })).toEqual({ sent: 0 });
    expect(await notifyTeammatesOfFirstClear(fakeDb([]), { ...run, trackId: "unknown_track" })).toEqual({ sent: 0 });
  });
  it("says nothing for someone in no team, or alone in one", async () => {
    membership = null;
    expect(await notifyTeammatesOfFirstClear(fakeDb([[{ userId: 1, n: 1 }]]), run)).toEqual({ sent: 0 });
    membership = { teamId: 9 }; mates = [1];
    expect(await notifyTeammatesOfFirstClear(fakeDb([[{ userId: 1, n: 1 }]]), run)).toEqual({ sent: 0 });
  });
  it("never throws, even when the database fails", async () => {
    mates = [1, 2];
    const broken = { select: () => { throw new Error("down"); } };
    expect(await notifyTeammatesOfFirstClear(broken, run)).toEqual({ sent: 0 });
    expect(await notifyTeammatesOfFirstClear(null, run)).toEqual({ sent: 0 });
  });
});
