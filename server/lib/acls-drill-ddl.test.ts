import { describe, expect, it } from "vitest";
import { ACLS_DRILL_DDL } from "./acls-drill-ddl";

describe("ACLS drill DDL", () => {
  it("is a dense array of idempotent CREATE TABLE statements", () => {
    expect(ACLS_DRILL_DDL.length).toBe(2);
    for (const stmt of ACLS_DRILL_DDL) { expect(typeof stmt).toBe("string"); expect(stmt).toMatch(/^CREATE TABLE IF NOT EXISTS /); }
    expect(0 in ACLS_DRILL_DDL && 1 in ACLS_DRILL_DDL).toBe(true);
  });
});
