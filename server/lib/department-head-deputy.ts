import { and, eq, inArray, ne } from "drizzle-orm";
import { institutionDepartmentHeads } from "../../drizzle/schema";

/**
 * A Deputy Departmental Head holds authority only while the Head's appointment on the same
 * row is still live (active, or awaiting the Head's acceptance). When the Head is replaced,
 * ends or declines, the deputy loses authority too, even on rows written before the deputy
 * was ended alongside the Head.
 */
export const LIVE_HEAD_STATUSES = ["active", "pending_acceptance"] as const;

export function isLiveHeadStatus(status: string | null | undefined): boolean {
  return status === "active" || status === "pending_acceptance";
}

/** The user is the active deputy of a Head whose appointment is still live. */
export function activeDeputyHead(userId: number) {
  return and(
    eq(institutionDepartmentHeads.deputyUserId, userId),
    eq(institutionDepartmentHeads.deputyAssignmentStatus, "active"),
    inArray(institutionDepartmentHeads.assignmentStatus, [...LIVE_HEAD_STATUSES]),
  );
}

/** The user holds a deputy slot that is not ended, under a Head whose appointment is still live. */
export function liveDeputyHead(userId: number) {
  return and(
    eq(institutionDepartmentHeads.deputyUserId, userId),
    ne(institutionDepartmentHeads.deputyAssignmentStatus, "ended"),
    inArray(institutionDepartmentHeads.assignmentStatus, [...LIVE_HEAD_STATUSES]),
  );
}

/**
 * Values that end a deputy alongside a Head who has been replaced, ended or has declined.
 * The Head's away dates go too, so a reused row never carries an old away period.
 */
export function endDeputyWithHeadValues() {
  return {
    deputyAssignmentStatus: "ended" as const,
    deputyUserId: null,
    deputyAcceptedAt: null,
    deputyDeclinedAt: null,
    deputyDeclineReason: null,
    ...clearHeadAwayValues(),
  };
}

/** Values that clear a Head's away period. */
export function clearHeadAwayValues() {
  return {
    headAwayFrom: null,
    headAwayUntil: null,
    headAwayNote: null,
  };
}
