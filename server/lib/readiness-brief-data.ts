import { courseProgressText, type EnrolmentFact } from "../../shared/course-progress";
import { TRPCError } from "@trpc/server";
import { and, eq, gte, inArray, isNull, lte, ne, notInArray } from "drizzle-orm";
import { z } from "zod";
import {
  cpdAttendees, cpdEvents, cprSessions, enrollments, institutionBriefSnapshots, facilityDepartments, iersGapResupply, iersRolePerformances, iersRoleSkillFollowups, iersShiftRoleAssignments, iersShiftTeams,
  iersUtlReadinessCheckItems, iersUtlReadinessChecks, institutionDutyEntries, institutionDutyRotas, institutionalStaffMembers,
  institutionalAccounts, professionalCredentials, shiftUtlRosters, users,
} from "../../drizzle/schema";
import type { getDb } from "../db";
import { getBriefAccess } from "./brief-access";
import { activeStaffCondition } from "./institution-active-member";
import { isRegisteredRnProfile } from "./iers-provider-eligibility";
import { isMissingTableError } from "./is-missing-db-table";
import { verifiedLicenceUserIds } from "./licence-facts";
import { loadLifeSupportStatus } from "./life-support-status";
import { ERT_ROLES } from "../../shared/duty-rota-ert";
import { nairobiToday } from "../../shared/duty-rota";
import { buildInstitutionBrief, buildMyBrief, departmentStatus, describeChanges, type BriefMetrics, type DepartmentFacts, type LicenceState } from "../../shared/readiness-brief";

const roleLabel = new Map(ERT_ROLES.map(r => [r.key, r.label]));
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Table may not be migrated yet: treat as empty rather than failing the whole brief. */
async function safe<T>(run: () => Promise<T>, fallback: T): Promise<T> {
  try { return await run(); } catch (error) { if (isMissingTableError(error)) return fallback; throw error; }
}


type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type BriefUser = { id: number; role?: string | null; email?: string | null };

export async function computeMyBrief(db: Db, user: BriefUser) {
  const ctx = { user };

    const today = nairobiToday();
    const [u] = await db.select({ providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther }).from(users).where(eq(users.id, ctx.user.id)).limit(1);
    const [staff] = await db.select({ staffRole: institutionalStaffMembers.staffRole }).from(institutionalStaffMembers).where(and(eq(institutionalStaffMembers.userId, ctx.user.id), isNull(institutionalStaffMembers.removedAt))).limit(1);
    const isNurse = isRegisteredRnProfile({ ...(u ?? {}), staffRole: staff?.staffRole ?? null });

    const creds = await db.select({ type: professionalCredentials.credentialType, status: professionalCredentials.status, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials).where(eq(professionalCredentials.userId, ctx.user.id));
    const licences = creds.filter(c => c.type === "regulatory_license");
    let licence: LicenceState = "none";
    if (licences.some(c => c.status === "verified" && (!c.expiresAt || c.expiresAt.getTime() >= Date.now()))) licence = "verified";
    else if (licences.some(c => c.status === "verified")) licence = "expired";
    else if (licences.some(c => c.status === "pending")) licence = "pending";
    else if (licences.length) licence = "rejected";
    const ls = (await loadLifeSupportStatus(db, [ctx.user.id])).get(ctx.user.id);
    const lifeSupportProof = Boolean(ls?.bls || ls?.acls);
    const courses = [ls?.bls ? "BLS" : null, ls?.acls ? "ACLS" : null].filter((x): x is string => x != null);
    const yearAgo = new Date(Date.now() - 365 * 24 * 3600 * 1000);
    const cpdSessions12m = await safe(async () => new Set((await db.select({ id: cpdAttendees.cpdEventId }).from(cpdAttendees).innerJoin(cpdEvents, eq(cpdEvents.id, cpdAttendees.cpdEventId))
      .where(and(eq(cpdAttendees.userId, ctx.user.id), eq(cpdAttendees.attendanceStatus, "attendance_verified"), gte(cpdEvents.eventDateAt, yearAgo)))).map(r => r.id)).size, 0);

    const shifts = await db.select({ date: institutionDutyEntries.dutyDate }).from(institutionDutyEntries)
      .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
      .where(and(eq(institutionDutyEntries.userId, ctx.user.id), eq(institutionDutyEntries.kind, "work"), gte(institutionDutyEntries.dutyDate, today), lte(institutionDutyEntries.dutyDate, addDays(today, 13))));
    const rolesToAccept = await safe(async () => (await db.select({ id: iersShiftRoleAssignments.id }).from(iersShiftRoleAssignments)
      // Only shifts still to come can be answered: roles for days already gone are history, not a to-do.
      .innerJoin(iersShiftTeams, eq(iersShiftTeams.id, iersShiftRoleAssignments.teamId))
      .where(and(eq(iersShiftRoleAssignments.providerUserId, ctx.user.id), eq(iersShiftRoleAssignments.assignmentStatus, "pending_acceptance"), gte(iersShiftTeams.shiftDate, new Date(new Date().setHours(0, 0, 0, 0)))))).length, 0);
    const followups = await safe(() => db.select({ roleKey: iersRoleSkillFollowups.roleKey, dueOn: iersRoleSkillFollowups.dueOn }).from(iersRoleSkillFollowups).where(and(eq(iersRoleSkillFollowups.providerUserId, ctx.user.id), eq(iersRoleSkillFollowups.status, "open"))), []);
    const performed = await safe(() => db.select({ roleKey: iersRolePerformances.roleKey }).from(iersRolePerformances).where(eq(iersRolePerformances.providerUserId, ctx.user.id)), []);
    const memberRoles = ERT_ROLES.filter(r => r.key !== "team_leader");

    const mine = buildMyBrief({
      isNurse, licence, lifeSupportProof, courses, cpdSessions12m,
      upcomingShifts: shifts.length, rolesToAccept,
      skillFollowups: followups.map(f => ({ roleLabel: roleLabel.get(f.roleKey) ?? f.roleKey, dueOn: String(f.dueOn), overdue: String(f.dueOn) < today })),
      rolesPerformed: new Set(performed.map(p => p.roleKey).filter(k => memberRoles.some(r => r.key === k))).size,
      rolesTotal: memberRoles.length,
    });
    mine.asOf = new Date().toISOString();
    return mine;
}

export async function computeInstitutionBrief(db: Db, user: BriefUser, input: { institutionId: number; departmentId?: number }) {
  const ctx = { user };

      const access = await getBriefAccess(db, ctx.user, input.institutionId);
      if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only an administrator, an ERCo, a CPD coordinator or a department head (or their deputies) can see this report." });
      if (input.departmentId && access.departmentIds && !access.departmentIds.includes(input.departmentId)) throw new TRPCError({ code: "FORBIDDEN", message: "You can only see your own departments." });
      const scope: number[] | null = input.departmentId ? [input.departmentId] : access.departmentIds;
      const today = nairobiToday();

      const [account] = await db.select({ name: institutionalAccounts.companyName }).from(institutionalAccounts).where(eq(institutionalAccounts.id, input.institutionId)).limit(1);
      const deptRows = await db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments)
        .where(and(eq(facilityDepartments.institutionId, input.institutionId), eq(facilityDepartments.isActive, true), ...(scope ? [inArray(facilityDepartments.id, scope)] : [])));
      const deptIds = deptRows.map(d => d.id);
      if (deptIds.length === 0) return { institutionName: account?.name ?? "", brief: buildInstitutionBrief({ scopeLabel: account?.name ?? "This institution", departments: [], openCriticalGaps: 0, readinessChecks30d: 0, notReadyChecks30d: 0, roleDeclines: [] }), departments: [] as Array<DepartmentFacts & { status: string }> };

      const staff = await db.select({ userId: institutionalStaffMembers.userId, departmentId: institutionalStaffMembers.facilityDepartmentId, staffRole: institutionalStaffMembers.staffRole, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
        .from(institutionalStaffMembers).leftJoin(users, eq(users.id, institutionalStaffMembers.userId))
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), activeStaffCondition(), inArray(institutionalStaffMembers.facilityDepartmentId, deptIds)));
      const nurseRows = staff.filter(s => s.userId != null && isRegisteredRnProfile(s));
      const nurseIds = [...new Set(nurseRows.map(s => s.userId!))];
      const licensed = await verifiedLicenceUserIds(db, nurseIds);
      const pendingLicence = new Set<number>();
      if (nurseIds.length) for (const r of await db.select({ u: professionalCredentials.userId }).from(professionalCredentials).where(and(inArray(professionalCredentials.userId, nurseIds), eq(professionalCredentials.credentialType, "regulatory_license"), eq(professionalCredentials.status, "pending")))) if (!licensed.has(r.u)) pendingLicence.add(r.u);
      const lifeStatus = await loadLifeSupportStatus(db, nurseIds);
      const hasProof = (id: number) => Boolean(lifeStatus.get(id)?.bls || lifeStatus.get(id)?.acls);

      const end14 = addDays(today, 13), end7 = addDays(today, 6);
      const rota = await db.selectDistinct({ departmentId: institutionDutyEntries.departmentId, date: institutionDutyEntries.dutyDate }).from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.kind, "work"), inArray(institutionDutyEntries.departmentId, deptIds), gte(institutionDutyEntries.dutyDate, today), lte(institutionDutyEntries.dutyDate, end14)));
      const unmatchedRows = await db.selectDistinct({ name: institutionDutyEntries.rawName }).from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.kind, "work"), isNull(institutionDutyEntries.userId), inArray(institutionDutyEntries.departmentId, deptIds), gte(institutionDutyEntries.dutyDate, today), lte(institutionDutyEntries.dutyDate, end14)));
      const noDeptRows = scope ? [] : await db.select({ id: institutionalStaffMembers.id }).from(institutionalStaffMembers)
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), activeStaffCondition(), isNull(institutionalStaffMembers.facilityDepartmentId)));
      const utl = await safe(() => db.select({ departmentId: shiftUtlRosters.departmentId, status: shiftUtlRosters.assignmentStatus }).from(shiftUtlRosters)
        .where(and(eq(shiftUtlRosters.institutionId, input.institutionId), inArray(shiftUtlRosters.departmentId, deptIds), eq(shiftUtlRosters.status, "active"), gte(shiftUtlRosters.shiftDate, new Date(`${today}T00:00:00Z`)), lte(shiftUtlRosters.shiftDate, new Date(`${end7}T00:00:00Z`)))), []);
      const followups = await safe(() => db.select({ departmentId: iersRoleSkillFollowups.departmentId, dueOn: iersRoleSkillFollowups.dueOn }).from(iersRoleSkillFollowups)
        .where(and(eq(iersRoleSkillFollowups.institutionId, input.institutionId), eq(iersRoleSkillFollowups.status, "open"), inArray(iersRoleSkillFollowups.departmentId, deptIds))), []);
      const declines = await safe(() => db.select({ roleKey: iersShiftRoleAssignments.roleKey }).from(iersShiftRoleAssignments)
        .where(and(eq(iersShiftRoleAssignments.institutionId, input.institutionId), eq(iersShiftRoleAssignments.assignmentStatus, "declined"), eq(iersShiftRoleAssignments.declineCategory, "competency_gap"), inArray(iersShiftRoleAssignments.departmentId, deptIds))), []);

      const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);
      const checks = await safe(() => db.select({ id: iersUtlReadinessChecks.id, status: iersUtlReadinessChecks.status }).from(iersUtlReadinessChecks)
        .where(and(eq(iersUtlReadinessChecks.institutionId, input.institutionId), inArray(iersUtlReadinessChecks.departmentId, deptIds), gte(iersUtlReadinessChecks.checkedAt, since), ne(iersUtlReadinessChecks.status, "superseded"))), []);
      let openCriticalGaps = 0;
      if (checks.length) {
        const items = await safe(() => db.select({ id: iersUtlReadinessCheckItems.id }).from(iersUtlReadinessCheckItems).where(and(inArray(iersUtlReadinessCheckItems.checkId, checks.map(c => c.id)), eq(iersUtlReadinessCheckItems.isCriticalGap, true))), []);
        const received = items.length ? await safe(() => db.select({ id: iersGapResupply.checkItemId }).from(iersGapResupply).where(and(inArray(iersGapResupply.checkItemId, items.map(i => i.id)), eq(iersGapResupply.status, "received"))), []) : [];
        openCriticalGaps = items.length - received.length;
      }

      const departments: DepartmentFacts[] = deptRows.map(d => {
        const mine = nurseRows.filter(s => s.departmentId === d.id);
        const ids = new Set(mine.map(s => s.userId!));
        const u = utl.filter(x => x.departmentId === d.id);
        const f = followups.filter(x => x.departmentId === d.id);
        return {
          id: d.id, name: d.name, staff: staff.filter(s => s.departmentId === d.id).length, nurses: ids.size,
          nursesLicenceVerified: [...ids].filter(i => licensed.has(i)).length, nursesLicencePending: [...ids].filter(i => pendingLicence.has(i)).length, nursesWithLifeSupportProof: [...ids].filter(hasProof).length, nursesBls: [...ids].filter(i => lifeStatus.get(i)?.bls).length, nursesAcls: [...ids].filter(i => lifeStatus.get(i)?.acls).length,
          rotaDaysCovered: Math.min(14, new Set(rota.filter(r => r.departmentId === d.id).map(r => String(r.date))).size),
          utlPending: u.filter(x => x.status === "pending_acceptance").length, utlConfirmed: u.filter(x => x.status === "active").length, utlDeclined: u.filter(x => x.status === "declined").length,
          openSkillFollowups: f.length, overdueSkillFollowups: f.filter(x => String(x.dueOn) < today).length,
        };
      }).sort((a, b) => a.name.localeCompare(b.name));
      const since90 = new Date(Date.now() - 90 * 24 * 3600 * 1000);
      const cpdEventsRows = await safe(() => db.select({ id: cpdEvents.id }).from(cpdEvents).where(and(eq(cpdEvents.institutionalAccountId, input.institutionId), gte(cpdEvents.eventDateAt, since90), lte(cpdEvents.eventDateAt, new Date()), notInArray(cpdEvents.lifecycleStatus, ["draft", "cancelled", "voided", "archived"]), ...(scope ? [inArray(cpdEvents.facilityDepartmentId, scope)] : []))), []);
      const attendedUsers = cpdEventsRows.length ? await safe(() => db.select({ u: cpdAttendees.userId }).from(cpdAttendees).where(and(inArray(cpdAttendees.cpdEventId, cpdEventsRows.map(e => e.id)), eq(cpdAttendees.attendanceStatus, "attendance_verified"))), []) : [];
      const staffIds = [...new Set(staff.map(s => s.userId).filter((u): u is number => u != null))];
      const resusRows = staffIds.length ? await safe(() => db.select({ outcome: cprSessions.outcome }).from(cprSessions)
        .where(and(eq(cprSessions.status, "completed"), gte(cprSessions.startTime, since90), inArray(cprSessions.createdBy, staffIds))), [] as { outcome: string | null }[]) : [];
      const resus = { attempts: resusRows.length, circulationReturned: resusRows.filter(r => r.outcome === "ROSC" || r.outcome === "pCOSCA").length, notSuccessful: resusRows.filter(r => r.outcome === "mortality").length, other: 0 };
      resus.other = resus.attempts - resus.circulationReturned - resus.notSuccessful;
      const counts = new Map<string, number>();
      for (const d of declines) counts.set(d.roleKey, (counts.get(d.roleKey) ?? 0) + 1);
      const scopeLabel = input.departmentId ? deptRows.find(d => d.id === input.departmentId)?.name ?? "This department" : scope ? "Your departments" : account?.name ?? "This institution";
      const cpdNursesAttended = new Set(attendedUsers.map(a => a.u).filter((u): u is number => u != null && nurseIds.includes(u))).size;
      const metrics: BriefMetrics = {
        nurses: departments.reduce((n, d) => n + d.nurses, 0), licensed: departments.reduce((n, d) => n + d.nursesLicenceVerified, 0),
        bls: departments.reduce((n, d) => n + (d.nursesBls ?? 0), 0), acls: departments.reduce((n, d) => n + (d.nursesAcls ?? 0), 0),
        departmentsWithRota: departments.filter(d => d.nurses > 0 && d.rotaDaysCovered > 0).length, departments: departments.filter(d => d.nurses > 0).length,
        cpdSessions90d: cpdEventsRows.length, cpdNursesAttended, openCriticalGaps,
      };
      const scopeKey = input.departmentId ? `d:${input.departmentId}` : scope ? `s:${[...scope].sort((a, b) => a - b).join(",").slice(0, 56)}` : "all";
      const changes = await safe(async () => {
        const rows = await db.select().from(institutionBriefSnapshots).where(and(eq(institutionBriefSnapshots.institutionId, input.institutionId), eq(institutionBriefSnapshots.scopeKey, scopeKey), lte(institutionBriefSnapshots.snapshotDate, addDays(today, -1))));
        const sorted = rows.sort((a, b) => b.snapshotDate.localeCompare(a.snapshotDate));
        const prior = sorted.find(r => r.snapshotDate <= addDays(today, -6)) ?? sorted[sorted.length - 1];
        await db.insert(institutionBriefSnapshots).values({ institutionId: input.institutionId, scopeKey, snapshotDate: today, metrics: JSON.stringify(metrics) }).onDuplicateKeyUpdate({ set: { metrics: JSON.stringify(metrics) } });
        return describeChanges(prior ? { date: prior.snapshotDate, metrics: JSON.parse(prior.metrics) as BriefMetrics } : null, metrics);
      }, null as string[] | null);
      const brief = buildInstitutionBrief({
        focus: access.focus,
        scopeLabel, departments, openCriticalGaps, readinessChecks30d: checks.length, notReadyChecks30d: checks.filter(c => c.status === "not_ready").length,
        cpd: { sessions90d: cpdEventsRows.length, nursesAttended: cpdNursesAttended }, resus,
        unmatchedRotaNames: unmatchedRows.length, staffWithoutDepartment: noDeptRows.length,
        roleDeclines: [...counts].map(([k, count]) => ({ label: roleLabel.get(k) ?? k, count })).sort((a, b) => b.count - a.count),
      });
      brief.asOf = new Date().toISOString();
      if (changes) brief.changes = changes.filter(c => access.focus === "all" || (access.focus === "learning" ? !/crash-cart|rota/i.test(c) : !/CPD/i.test(c)));
      return { institutionName: account?.name ?? "", roleLabel: access.roleLabel, brief, departments: departments.map(d => ({ ...d, status: departmentStatus(d) })) };
}


export interface FollowUpRow { name: string; department: string; licence: "verified" | "pending" | "expired" | "none"; bls: boolean; acls: boolean; onRotaNext14Days: boolean; cpdSessions90d: number; courseProgress: string }
export interface FollowUpList { focus: "all" | "emergency" | "learning"; rows: FollowUpRow[] }

/**
 * Names for the people responsible for following up (department head/ERCo/deputy for their own departments;
 * institution ERCo, chair, coordinator and admins for all). Same access rule as the rota, which already shows these names.
 */
export async function computeFollowUpList(db: Db, user: BriefUser, input: { institutionId: number; departmentId?: number }): Promise<FollowUpList> {
  const access = await getBriefAccess(db, user, input.institutionId);
  if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only an administrator, an ERCo, a CPD coordinator or a department head (or their deputies) can download this list." });
  if (input.departmentId && access.departmentIds && !access.departmentIds.includes(input.departmentId)) throw new TRPCError({ code: "FORBIDDEN", message: "You can only see your own departments." });
  const scope: number[] | null = input.departmentId ? [input.departmentId] : access.departmentIds;
  const today = nairobiToday();
  const staff = await db.select({ name: institutionalStaffMembers.staffName, userId: institutionalStaffMembers.userId, departmentId: institutionalStaffMembers.facilityDepartmentId, departmentName: facilityDepartments.departmentName, staffRole: institutionalStaffMembers.staffRole, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
    .from(institutionalStaffMembers).leftJoin(users, eq(users.id, institutionalStaffMembers.userId)).leftJoin(facilityDepartments, eq(facilityDepartments.id, institutionalStaffMembers.facilityDepartmentId))
    .where(and(eq(institutionalStaffMembers.institutionalAccountId, input.institutionId), activeStaffCondition(), ...(scope ? [inArray(institutionalStaffMembers.facilityDepartmentId, scope)] : [])));
  const nurses = staff.filter(s => s.userId != null && isRegisteredRnProfile(s));
  const ids = [...new Set(nurses.map(n => n.userId!))];
  const licensed = await verifiedLicenceUserIds(db, ids);
  const creds = ids.length ? await db.select({ u: professionalCredentials.userId, status: professionalCredentials.status, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials).where(and(inArray(professionalCredentials.userId, ids), eq(professionalCredentials.credentialType, "regulatory_license"))) : [];
  const status = await loadLifeSupportStatus(db, ids);
  const onRota = ids.length ? new Set((await db.selectDistinct({ u: institutionDutyEntries.userId }).from(institutionDutyEntries)
    .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
    .where(and(inArray(institutionDutyEntries.userId, ids), eq(institutionDutyEntries.kind, "work"), gte(institutionDutyEntries.dutyDate, today), lte(institutionDutyEntries.dutyDate, addDays(today, 13))))).map(r => r.u)) : new Set<number | null>();
  const licenceOf = (id: number): FollowUpRow["licence"] => {
    if (licensed.has(id)) return "verified";
    const mine = creds.filter(c => c.u === id);
    if (mine.some(c => c.status === "verified")) return "expired";
    if (mine.some(c => c.status === "pending")) return "pending";
    return "none";
  };
  const since90 = new Date(Date.now() - 90 * 86_400_000);
  const cpdCount = new Map<number, number>();
  if (ids.length && access.focus !== "emergency") {
    const attended = await safe(() => db.select({ u: cpdAttendees.userId }).from(cpdAttendees)
      .innerJoin(cpdEvents, eq(cpdEvents.id, cpdAttendees.cpdEventId))
      .where(and(inArray(cpdAttendees.userId, ids), eq(cpdAttendees.attendanceStatus, "attendance_verified"), eq(cpdEvents.institutionalAccountId, input.institutionId), gte(cpdEvents.eventDateAt, since90), lte(cpdEvents.eventDateAt, new Date()), notInArray(cpdEvents.lifecycleStatus, ["draft", "cancelled", "voided", "archived"]))), [] as Array<{ u: number | null }>);
    for (const a of attended) if (a.u != null) cpdCount.set(a.u, (cpdCount.get(a.u) ?? 0) + 1);
  }
  const progress = new Map<number, EnrolmentFact[]>();
  if (ids.length && access.focus !== "emergency") {
    const enrolled = await safe(() => db.select({ u: enrollments.userId, programType: enrollments.programType, cognitiveModulesComplete: enrollments.cognitiveModulesComplete, practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff })
      .from(enrollments).where(and(inArray(enrollments.userId, ids), eq(enrollments.enrollmentStatus, "active"), inArray(enrollments.programType, ["bls", "acls", "pals"]))), [] as { u: number; programType: string; cognitiveModulesComplete: boolean; practicalSkillsSignedOff: boolean }[]);
    for (const e of enrolled) progress.set(e.u, [...(progress.get(e.u) ?? []), e]);
  }
  const rows = nurses.map(n => ({ name: n.name ?? "", department: n.departmentName ?? "", licence: licenceOf(n.userId!), bls: Boolean(status.get(n.userId!)?.bls), acls: Boolean(status.get(n.userId!)?.acls), onRotaNext14Days: onRota.has(n.userId!), cpdSessions90d: cpdCount.get(n.userId!) ?? 0, courseProgress: courseProgressText(progress.get(n.userId!) ?? [], [...(status.get(n.userId!)?.bls ? ["bls"] : []), ...(status.get(n.userId!)?.acls ? ["acls"] : [])]) }))
    .sort((a, b) => a.department.localeCompare(b.department) || Number(a.licence === "verified") - Number(b.licence === "verified") || a.name.localeCompare(b.name));
  return { focus: access.focus, rows }
}
