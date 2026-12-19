import { describe, expect, it } from "vitest";
import { tellSharerColleagueJoined } from "./code-ready-teams";

/** A tiny stand-in for the database: records inserts, answers selects in the order the function asks. */
function fakeDb(answers: any[][], existing = false) {
  const inserted: any[] = [];
  let i = 0;
  const chain = (rows: any[]) => ({ from: () => ({ where: () => ({ limit: async () => rows, then: (f: any) => f(rows) }), then: (f: any) => f(rows) }) });
  const db: any = {
    select: () => chain(existing && i === 2 ? [{ id: 1 }] : answers[Math.min(i++, answers.length - 1)] ?? []),
    insert: () => ({ values: async (v: any) => { inserted.push(v); } }),
  };
  return { db, inserted };
}

describe("colleague joined note", () => {
  it("names the colleague by first name and says how many more unlock PALS", async () => {
    const { db, inserted } = fakeDb([[{ name: "Mary Wanjiku Kamau" }], [{ n: 1 }], []]);
    await tellSharerColleagueJoined(db, 10, 20);
    expect(inserted).toHaveLength(1);
    expect(inserted[0].title).toBe("Mary joined your team");
    expect(inserted[0].body).toContain("1 more");
    expect(inserted[0].body).not.toContain("Wanjiku");
    expect(inserted[0].userId).toBe(10);
    expect(inserted[0].dedupeKey).toBe("code-ready-joined:10:20");
  });
  it("never throws when the database fails", async () => {
    const db: any = { select: () => { throw new Error("down"); } };
    await expect(tellSharerColleagueJoined(db, 1, 2)).resolves.toBeUndefined();
  });
});
