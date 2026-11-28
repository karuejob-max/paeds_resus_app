import { describe, expect, it } from "vitest";
import { collectExpectedColumns, diffSchema, planColumnRepair, runSchemaDriftCheck } from "./schema-drift";

describe("schema drift", () => {
  const expected = collectExpectedColumns();

  it("reads every Drizzle table, including codeSignalEvents review columns", () => {
    const cols = expected.filter(c => c.table === "codeSignalEvents").map(c => c.column);
    expect(cols).toEqual(expect.arrayContaining(["review_outcome", "reviewer_notes", "reviewed_at", "reviewed_by"]));
    expect(expected.length).toBeGreaterThan(500);
  });

  it("finds missing columns and missing tables separately", () => {
    const live = expected.filter(c => c.table === "codeSignalEvents" && c.column !== "review_outcome").map(c => ({ table: c.table, column: c.column }));
    const { missing, missingTables } = diffSchema(expected.filter(c => ["codeSignalEvents", "certificates"].includes(c.table)), live);
    expect(missing.map(m => m.column)).toEqual(["review_outcome"]);
    expect(missingTables).toEqual(["certificates"]);
  });

  it("plans only additive, safe repairs", () => {
    const base = { table: "t", column: "c", sqlType: "varchar(32)", notNull: false, defaultLiteral: null, hasComplexDefault: false, autoIncrement: false, primary: false };
    expect(planColumnRepair(base)).toEqual({ sql: "ALTER TABLE `t` ADD COLUMN `c` varchar(32) NULL" });
    expect(planColumnRepair({ ...base, notNull: true, defaultLiteral: "'x'" })).toEqual({ sql: "ALTER TABLE `t` ADD COLUMN `c` varchar(32) NOT NULL DEFAULT 'x'" });
    expect("reason" in planColumnRepair({ ...base, notNull: true })).toBe(true);
    expect("reason" in planColumnRepair({ ...base, primary: true })).toBe(true);
    expect("reason" in planColumnRepair({ ...base, hasComplexDefault: true, notNull: true })).toBe(true);
  });

  it("repairs a missing nullable column and reports the rest, never throwing", async () => {
    const live = expected.map(c => ({ t: c.table, c: c.column })).filter(r => !(r.t === "codeSignalEvents" && r.c === "review_outcome"));
    const executed: string[] = [];
    const db = {
      execute: async (q: any) => {
        const text = q?.queryChunks ? q.queryChunks.map((x: any) => (typeof x === "string" ? x : x?.value?.join?.("") ?? "")).join("") : String(q);
        if (/INFORMATION_SCHEMA/i.test(text)) return [live];
        executed.push(text);
        return [{}];
      },
    };
    const report = await runSchemaDriftCheck(db);
    expect(report.repaired).toEqual([{ table: "codeSignalEvents", column: "review_outcome" }]);
    expect(executed[0]).toMatch(/ADD COLUMN `review_outcome`/);
    const broken = await runSchemaDriftCheck({ execute: async () => { throw new Error("db down"); } });
    expect(broken.error).toBe("db down");
  });
});
