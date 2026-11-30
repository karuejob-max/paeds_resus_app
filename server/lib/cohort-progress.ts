import { and, eq, isNull } from "drizzle-orm";
import { institutionalStaffMembers } from "../../drizzle/schema";
import type { getDb } from "../db";
import { activeStaffCondition } from "./institution-active-member";
import { loadLifeSupportStatus } from "./life-support-status";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

export interface CohortProgressRow {
  designation: string | null;
  totalCount: number;
  blsCompleteCount: number;
  aclsCompleteCount: number;
  phase2CompleteCount: number;
}

/**
 * Per-designation completion counts for the institution's CURRENT staff (removed or suspended people are not counted),
 * behind the coordinator dashboard widget and the readiness-summary PDF. Completion comes from real records through
 * the shared life-support definition, not from a status field on the staff row, so it matches every other report.
 */
export async function getCohortProgressStats(db: Db, institutionId: number): Promise<CohortProgressRow[]> {
  const staff = await db
    .select({ userId: institutionalStaffMembers.userId, designation: institutionalStaffMembers.designation, phaseStatus: institutionalStaffMembers.phaseStatus })
    .from(institutionalStaffMembers)
    .where(and(eq(institutionalStaffMembers.institutionalAccountId, institutionId), isNull(institutionalStaffMembers.removedAt), activeStaffCondition()));
  const status = await loadLifeSupportStatus(db, [...new Set(staff.map(s => s.userId).filter((id): id is number => id != null))]);
  const rows = new Map<string | null, CohortProgressRow>();
  for (const s of staff) {
    const key = s.designation ?? null;
    const row = rows.get(key) ?? { designation: key, totalCount: 0, blsCompleteCount: 0, aclsCompleteCount: 0, phase2CompleteCount: 0 };
    const st = s.userId != null ? status.get(s.userId) : undefined;
    row.totalCount += 1;
    if (st?.bls) row.blsCompleteCount += 1;
    if (st?.acls) row.aclsCompleteCount += 1;
    if (st?.phase2 || ["phase_3", "completed"].includes(String(s.phaseStatus))) row.phase2CompleteCount += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.totalCount - a.totalCount);
}
