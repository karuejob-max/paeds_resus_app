import { describe, expect, it } from "vitest";
import { FINAL_EXAM_DDL } from "./final-exam-ddl";
describe("final exam DDL", () => {
  it("is idempotent and one record per learner per course", () => {
    const sql = FINAL_EXAM_DDL.join("\n");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS final_exam_records");
    expect(sql).toContain("UNIQUE KEY final_exam_user_program_uq (user_id, program_type)");
  });
});
