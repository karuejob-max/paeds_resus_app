import { describe, expect, it } from "vitest";
import { ACLS_TEAM_DDL } from "./acls-team-ddl";

describe("ACLS team DDL", () => {
  it("is a dense array of idempotent CREATE TABLE statements", () => {
    expect(ACLS_TEAM_DDL.length).toBe(3);
    for (let i = 0; i < ACLS_TEAM_DDL.length; i++) { expect(i in ACLS_TEAM_DDL).toBe(true); expect(ACLS_TEAM_DDL[i]).toMatch(/^CREATE TABLE IF NOT EXISTS /); }
  });
});
