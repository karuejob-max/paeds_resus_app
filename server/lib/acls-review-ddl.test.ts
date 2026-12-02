import { describe, expect, it } from "vitest";
import { ACLS_REVIEW_DDL } from "./acls-review-ddl";

describe("ACLS review DDL", () => {
  it("is a dense array of idempotent CREATE TABLE statements", () => {
    expect(ACLS_REVIEW_DDL.length).toBe(2);
    for (let i = 0; i < ACLS_REVIEW_DDL.length; i++) { expect(i in ACLS_REVIEW_DDL).toBe(true); expect(ACLS_REVIEW_DDL[i]).toMatch(/^CREATE TABLE IF NOT EXISTS /); }
  });
});
