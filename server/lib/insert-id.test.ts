import { describe, expect, it } from "vitest";
import { insertIdOf } from "./insert-id";

describe("insertIdOf", () => {
  it("reads the id from the mysql2 tuple, a bare header, or nothing", () => {
    expect(insertIdOf([{ insertId: 42, affectedRows: 1 }, []])).toBe(42);
    expect(insertIdOf({ insertId: 7 })).toBe(7);
    expect(insertIdOf({ insertId: "9" })).toBe(9);
    expect(insertIdOf([{}, []])).toBe(0);
    expect(insertIdOf(undefined)).toBe(0);
  });
});
