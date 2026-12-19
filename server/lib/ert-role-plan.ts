import { and, asc, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import {
  certificates, facilityDepartments, facilityPoles, iersRolePerformances, institutionDepartmentHeads, institutionDutyEntries, institutionDutyRotas,
  institutionalStaffMembers, professionalCredentials, shiftUtlRosters, users,
} from "../../drizzle/schema";
import { nextDay } from "../../shared/duty-rota";
import type { UtlCandidate } from "../../shared/duty-rota-utl";
import { planRoles, weekStartOf, type RoleScheduleEntry } from "../../shared/duty-rota-ert";
import { getDb } from "../db";
import { derivePoleRotationDepartmentId } from "./iers-pole-rotation";
import { isRegisteredRnProfile } from "./iers-provider-eligibility";
import { utlEligibleLicences } from "./licence-facts";
import { isLiveHeadStatus } from "./department-head-deputy";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;

/** The person listed first on a department's rota (lowest row id): usually the in-charge, held up in managerial work. */
export function firstListedUserId(rows: Array<{ entryId: number; userId: number | null }>): number | null {
  let best: { entryId: number; userId: number } | null = null;
  for (const r of rows) if (r.userId != null && (!best || r.entryId < best.entryId)) best = { entryId: r.entryId, userId: r.userId };
  return best?.userId ?? null;
}

/**
 * Who counts as in-charge on a department's rota: its active head or deputy when they are on the rota (they are
 * held up in managerial work), otherwise the person listed first. Returns the set of in-charge user ids.
 */
export function inChargeUserIds(rows: Array<{ entryId: number; userId: number | null }>, headIds: Set<number>): Set<number> {
  const onRota = new Set(rows.filter(r => r.userId != null).map(r => r.userId!));
  const heads = [...headIds].filter(id => onRota.has(id));
  if (heads.length) return new Set(heads);
  const first = firstListedUserId(rows);
  return first != null ? new Set([first]) : new Set();
}

/** Active heads and deputies per department. */
export async function departmentHeadIds(db: Db, institutionId: number): Promise<Map<number, Set<number>>> {
  const rows = await db.select({ departmentId: institutionDepartmentHeads.departmentId, userId: institutionDepartmentHeads.userId, status: institutionDepartmentHeads.assignmentStatus, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyStatus: institutionDepartmentHeads.deputyAssignmentStatus })
    .from(institutionDepartmentHeads).where(eq(institutionDepartmentHeads.institutionalAccountId, institutionId));
  const map = new Map<number, Set<number>>();
  const add = (d: number, u: number | null) => { if (u == null) return; (map.get(d) ?? map.set(d, new Set()).get(d)!).add(u); };
  for (const r of rows) { if (r.status === "active") add(r.departmentId, r.userId); if (r.deputyStatus === "active" && isLiveHeadStatus(r.status)) add(r.departmentId, r.deputyUserId); }
  return map;
}


export interface RolePlanRequest { institutionId: number; startDate: string; days: number; period: "morning" | "evening" | "night"; departmentIds: number[] | null }

/**
 * Fair rotation plan for a shift period, worked out from the PUBLISHED rotas: each pole's ERT (every department's UTL),
 * the weekly leading department and its ERTL, and rotated ERT roles. Replays the previous eight weeks first.
 * `departmentIds` limits what a departmental viewer sees; null means every pole.
 */
export async function computeRolePlan(db: Db, input: RolePlanRequest) {
  const departmentIds = input.departmentIds;
      const dates: string[] = [];
      for (let d = input.startDate; dates.length < input.days; d = nextDay(d)) dates.push(d);
      const last = dates[dates.length - 1];
      const history = new Date(`${input.startDate}T00:00:00Z`);
      history.setUTCDate(history.getUTCDate() - 56);
      const replayFrom = weekStartOf(history.toISOString().slice(0, 10));

      const poles = await db.select().from(facilityPoles).where(eq(facilityPoles.institutionId, input.institutionId)).orderBy(asc(facilityPoles.poleOrder), asc(facilityPoles.id));
      const depts = await db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName, poleId: facilityDepartments.poleId, poleSequence: facilityDepartments.poleSequence, createdAt: facilityDepartments.createdAt })
        .from(facilityDepartments)
        .where(and(eq(facilityDepartments.institutionId, input.institutionId), eq(facilityDepartments.isActive, true), isNotNull(facilityDepartments.confirmedAt), eq(facilityDepartments.requiresPole, true)))
        .orderBy(asc(facilityDepartments.poleSequence), asc(facilityDepartments.createdAt), asc(facilityDepartments.id));
      // Only departments that run a night shift take turns leading the ERT; the others still get UTLs.
      const nightRows = await db.selectDistinct({ departmentId: institutionDutyEntries.departmentId }).from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.kind, "work"), eq(institutionDutyEntries.period, "night"), gte(institutionDutyEntries.dutyDate, replayFrom), lte(institutionDutyEntries.dutyDate, last)));
      const nightDepts = new Set(nightRows.map(r => r.departmentId));
      const poleInputs = poles
        .map(pole => {
          const inPole = depts.filter(d => d.poleId === pole.id);
          const rotating = inPole.filter(d => nightDepts.has(d.id));
          const leadPool = rotating.length > 0 ? rotating : inPole;
          return { id: pole.id, name: pole.poleName, departments: inPole.map(d => ({ id: d.id, name: d.name })), leadingDepartmentOfWeek: (weekStart: string) => derivePoleRotationDepartmentId(leadPool, pole.rotationAnchorDate, weekStart) };
        })
        .filter(p => p.departments.length > 0)
        // A departmental ERCo/head sees the ERT of the pole their department belongs to; institution ERCo and admins see every pole.
        .filter(p => !departmentIds || p.departments.some(d => departmentIds!.includes(d.id)));
      if (poleInputs.length === 0) return { period: input.period, poles: [], setupNeeded: true as const };

      const deptIds = poleInputs.flatMap(p => p.departments.map(d => d.id));
      const scheduled = await db
        .select({
          entryId: institutionDutyEntries.id,
          date: institutionDutyEntries.dutyDate, departmentId: institutionDutyEntries.departmentId, userId: institutionDutyEntries.userId, rawName: institutionDutyEntries.rawName,
          startTime: institutionDutyEntries.startTime, endTime: institutionDutyEntries.endTime, endDayOffset: institutionDutyEntries.endDayOffset,
          staffName: institutionalStaffMembers.staffName, staffRole: institutionalStaffMembers.staffRole,
          providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther,
        })
        .from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .innerJoin(institutionalStaffMembers, eq(institutionalStaffMembers.id, institutionDutyEntries.staffMemberId))
        .leftJoin(users, eq(users.id, institutionDutyEntries.userId))
        .where(and(
          eq(institutionDutyEntries.institutionId, input.institutionId), inArray(institutionDutyEntries.departmentId, deptIds),
          eq(institutionDutyEntries.kind, "work"), eq(institutionDutyEntries.period, input.period),
          gte(institutionDutyEntries.dutyDate, replayFrom), lte(institutionDutyEntries.dutyDate, last),
        ));
      const nurses = scheduled.filter(r => r.userId != null && isRegisteredRnProfile(r));
      const userIds = [...new Set(nurses.map(r => r.userId!))];
      const { eligible: licensed, provisional, expired: licenceExpired } = await utlEligibleLicences(db, userIds);
      const heads = await departmentHeadIds(db, input.institutionId);
      const inChargeByDept = new Map<number, Set<number>>();
      for (const id of deptIds) inChargeByDept.set(id, inChargeUserIds(scheduled.filter(r => r.departmentId === id), heads.get(id) ?? new Set()));
      const [certs, uploaded] = userIds.length
        ? await Promise.all([
            db.select({ userId: certificates.userId, programType: certificates.programType, expiryDate: certificates.expiryDate }).from(certificates)
              .where(and(inArray(certificates.userId, userIds), inArray(certificates.programType, ["bls", "paeds_resus_bls_provider", "acls", "paeds_resus_acls_provider"]))),
            db.select({ userId: professionalCredentials.userId, credentialType: professionalCredentials.credentialType, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
              .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.status, "verified"), inArray(professionalCredentials.credentialType, ["external_aha_bls", "external_aha_acls", "paeds_resus_bls_provider", "paeds_resus_acls_provider"]))),
          ])
        : [[], []];
      const stillValid = (expiry: Date | null, date: string) => !expiry || expiry.getTime() >= new Date(`${date}T00:00:00Z`).getTime();
      const holds = (userId: number, family: "bls" | "acls", date: string) =>
        certs.some(c => c.userId === userId && c.programType.includes(family) && stillValid(c.expiryDate, date)) ||
        uploaded.some(c => c.userId === userId && c.credentialType.includes(family) && stillValid(c.expiresAt, date));
      const entries: RoleScheduleEntry[] = nurses.map(r => ({
        date: r.date, departmentId: r.departmentId,
        candidate: { userId: r.userId!, name: r.staffName || r.rawName, bls: holds(r.userId!, "bls", r.date), acls: holds(r.userId!, "acls", r.date), licenceVerified: licensed.has(r.userId!), licenceProvisional: provisional.has(r.userId!), licenceExpired: licenceExpired.has(r.userId!), inCharge: inChargeByDept.get(r.departmentId)?.has(r.userId!) ?? false, startTime: r.startTime, endTime: r.endTime, endDayOffset: r.endDayOffset ? 1 : 0 } satisfies UtlCandidate,
      }));

      const assigned = await db.select({ date: shiftUtlRosters.shiftDate, departmentId: shiftUtlRosters.departmentId, userId: shiftUtlRosters.utlUserId, status: shiftUtlRosters.assignmentStatus })
        .from(shiftUtlRosters)
        .where(and(eq(shiftUtlRosters.institutionId, input.institutionId), inArray(shiftUtlRosters.departmentId, deptIds), eq(shiftUtlRosters.shiftType, input.period), gte(shiftUtlRosters.shiftDate, new Date(`${replayFrom}T00:00:00Z`)), lte(shiftUtlRosters.shiftDate, new Date(`${last}T00:00:00Z`))));
      // Unaccepted duties held by an in-charge are re-planned (the in-charge leads only when nobody else is eligible); accepted ones stay.
      const assignedUtl = assigned.filter(a => !["declined", "ended", "unassigned"].includes(a.status) && !(a.status === "pending_acceptance" && inChargeByDept.get(a.departmentId)?.has(a.userId))).map(a => ({ date: a.date.toISOString().slice(0, 10), departmentId: a.departmentId, userId: a.userId }));

      let performedRoles: Array<{ userId: number; roleKey: string; count: number }> = [];
      if (userIds.length) {
        try {
          const perf = await db.select({ userId: iersRolePerformances.providerUserId, roleKey: iersRolePerformances.roleKey }).from(iersRolePerformances)
            .where(and(eq(iersRolePerformances.institutionId, input.institutionId), inArray(iersRolePerformances.providerUserId, userIds)));
          const counts = new Map<string, number>();
          for (const p of perf) counts.set(`${p.userId}|${p.roleKey}`, (counts.get(`${p.userId}|${p.roleKey}`) ?? 0) + 1);
          performedRoles = [...counts].map(([k, count]) => { const [u, roleKey] = k.split("|"); return { userId: Number(u), roleKey, count }; });
        } catch { /* table not migrated yet: rotate on the plan alone */ }
      }
      const plan = planRoles({ poles: poleInputs, entries, assignedUtl, performedRoles, from: input.startDate, to: last });
      return { period: input.period, poles: plan, setupNeeded: false as const };
}
