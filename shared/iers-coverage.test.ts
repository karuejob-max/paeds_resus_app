import { describe, expect, it } from "vitest";
import { summarizeCoverage, type CoverageAssignment } from "./iers-coverage";

const assignment = (roleScope: CoverageAssignment["roleScope"], assignmentStatus: CoverageAssignment["assignmentStatus"]): CoverageAssignment => ({
  roleScope,
  roleKey: roleScope === "ert_member" ? "airway_lead" : "team_leader",
  assignmentStatus,
});

describe("IERS pole coverage summarization", () => {
  it("reports no team without inventing roles", () => {
    const result = summarizeCoverage([], false);
    expect(result.gaps).toEqual(["no_team", "no_ertl", "no_utl", "ert_member_gaps"]);
  });

  it("recognises complete accepted coverage", () => {
    const result = summarizeCoverage([
      assignment("ertl", "accepted"),
      assignment("utl", "accepted"),
      assignment("ert_member", "accepted"),
    ], true);
    expect(result.gaps).toEqual([]);
    expect(result.ertl.status).toBe("accepted");
    expect(result.ertMembers.accepted).toBe(1);
  });

  it("keeps pending acceptance explicit", () => {
    const result = summarizeCoverage([
      assignment("ertl", "pending_acceptance"),
      assignment("utl", "accepted"),
      assignment("ert_member", "pending_acceptance"),
    ], true);
    expect(result.gaps).toEqual(["ertl_pending", "ert_member_gaps"]);
  });

  it("keeps declined ERTL and UTL visible as separate gaps", () => {
    const result = summarizeCoverage([
      assignment("ertl", "declined"),
      assignment("utl", "declined"),
    ], true);
    expect(result.gaps).toEqual(["ertl_declined", "utl_declined", "ert_member_gaps"]);
  });

  it("does not contain names or unrelated scope data", () => {
    const result = summarizeCoverage([assignment("ertl", "accepted")], true);
    expect(result).not.toHaveProperty("providerName");
    expect(result).not.toHaveProperty("departmentName");
  });
});
