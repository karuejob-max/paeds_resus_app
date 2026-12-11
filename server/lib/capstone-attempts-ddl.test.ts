import { describe, expect, it } from "vitest";
import { CAPSTONE_ATTEMPTS_DDL } from "./capstone-attempts-ddl";

describe("capstone attempts DDL", () => {
  it("is idempotent CREATE TABLE IF NOT EXISTS only", () => {
    expect(CAPSTONE_ATTEMPTS_DDL.length).toBe(1);
    for (const stmt of CAPSTONE_ATTEMPTS_DDL) expect(stmt).toMatch(/^CREATE TABLE IF NOT EXISTS capstone_step_attempts/);
  });
});
