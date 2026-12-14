export type CoverageAssignment = {
  roleScope: "utl" | "ertl" | "ert_member";
  roleKey: string;
  assignmentStatus: "proposed" | "approved" | "pending_acceptance" | "accepted" | "declined";
};

export type CoverageGapKey =
  | "no_team"
  | "no_ertl"
  | "ertl_pending"
  | "ertl_declined"
  | "no_utl"
  | "utl_pending"
  | "utl_declined"
  | "ert_member_gaps";

export type CoverageSummary = {
  gaps: CoverageGapKey[];
  ertl: { status: "accepted" | "pending" | "declined" | "missing"; count: number };
  utl: { status: "accepted" | "pending" | "declined" | "missing"; count: number };
  ertMembers: { total: number; accepted: number; pending: number; declined: number };
};

const ACTIVE_STATUSES = new Set<CoverageAssignment["assignmentStatus"]>([
  "proposed",
  "approved",
  "pending_acceptance",
  "accepted",
  "declined",
]);

function summarizeLead(assignments: CoverageAssignment[], roleScope: "ertl" | "utl") {
  const rows = assignments.filter((assignment) => assignment.roleScope === roleScope && ACTIVE_STATUSES.has(assignment.assignmentStatus));
  const accepted = rows.filter((row) => row.assignmentStatus === "accepted").length;
  const pending = rows.filter((row) => ["proposed", "approved", "pending_acceptance"].includes(row.assignmentStatus)).length;
  const declined = rows.filter((row) => row.assignmentStatus === "declined").length;
  const status = accepted > 0 ? "accepted" : pending > 0 ? "pending" : declined > 0 ? "declined" : "missing";
  return { status: status as "accepted" | "pending" | "declined" | "missing", count: rows.length };
}

export function summarizeCoverage(assignments: CoverageAssignment[], hasTeam: boolean): CoverageSummary {
  const ertl = summarizeLead(assignments, "ertl");
  const utl = summarizeLead(assignments, "utl");
  const memberRows = assignments.filter((assignment) => assignment.roleScope === "ert_member" && ACTIVE_STATUSES.has(assignment.assignmentStatus));
  const ertMembers = {
    total: memberRows.length,
    accepted: memberRows.filter((row) => row.assignmentStatus === "accepted").length,
    pending: memberRows.filter((row) => ["proposed", "approved", "pending_acceptance"].includes(row.assignmentStatus)).length,
    declined: memberRows.filter((row) => row.assignmentStatus === "declined").length,
  };
  const gaps: CoverageGapKey[] = [];
  if (!hasTeam) gaps.push("no_team");
  if (ertl.status === "missing") gaps.push("no_ertl");
  else if (ertl.status === "pending") gaps.push("ertl_pending");
  else if (ertl.status === "declined") gaps.push("ertl_declined");
  if (utl.status === "missing") gaps.push("no_utl");
  else if (utl.status === "pending") gaps.push("utl_pending");
  else if (utl.status === "declined") gaps.push("utl_declined");
  if (ertMembers.pending > 0 || ertMembers.declined > 0 || ertMembers.total === 0) gaps.push("ert_member_gaps");
  return { gaps, ertl, utl, ertMembers };
}
