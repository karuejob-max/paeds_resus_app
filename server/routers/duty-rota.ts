import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import {
  facilityDepartments,
  inAppNotifications,
  institutionDutyEntries,
  institutionDutyNameAliases,
  institutionDutyRotas,
  institutionDutyShiftCodes,
  institutionMemberships,
  institutionalStaffMembers,
  certificates,
  professionalCredentials,
  shiftUtlRosters,
  users,
} from "../../drizzle/schema";
import {
  countOnDuty,
  isValidMonth,
  lifeSupportGapsFor,
  parseLifeSupportRequirement,
  nairobiToday,
  nextDay,
  normalizeName,
  parseRotaGrid,
  resolveRota,
  validateLegend,
  type ShiftCodeDef,
} from "../../shared/duty-rota";
import { suggestUtlPlan, type UtlCandidate } from "../../shared/duty-rota-utl";
import { isRegisteredRnProfile } from "../lib/iers-provider-eligibility";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  assertCanManageDepartmentRota,
  getRotaAccess,
  loadActiveDepartments,
  loadAliases,
  loadDirectory,
  loadLegend,
  loadLifeSupportHolders,
} from "../lib/duty-rota-service";

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
  return db;
}

const institutionInput = z.object({ institutionId: z.number().int().positive() });
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const shiftCodeSchema = z.object({
  code: z.string().trim().min(1).max(16),
  label: z.string().trim().min(1).max(64),
  kind: z.enum(["work", "off", "leave"]),
  startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  endDayOffset: z.union([z.literal(0), z.literal(1)]).optional(),
});

const importInput = institutionInput.extend({
  departmentId: z.number().int().positive(),
  month: z.string().refine(isValidMonth, "Month must look like 2026-12"),
  /** The uploaded sheet as rows of cells (CSV or Excel read in the browser). */
  grid: z.array(z.array(z.string().max(200)).max(80)).min(2).max(400),
  confirmations: z.array(z.object({ rowNumber: z.number().int(), staffMemberId: z.number().int().positive() })).max(400).default([]),
  filename: z.string().max(255).optional(),
});

async function resolveImport(db: Awaited<ReturnType<typeof requireDb>>, input: z.infer<typeof importInput>) {
  const [legendState, directory, aliases] = await Promise.all([loadLegend(db, input.institutionId), loadDirectory(db, input.institutionId), loadAliases(db, input.institutionId)]);
  const parsed = parseRotaGrid(input.grid, input.month);
  const resolved = resolveRota(parsed, legendState.legend, directory, {
    aliases,
    confirmations: new Map(input.confirmations.map(c => [c.rowNumber, c.staffMemberId])),
  });
  return { resolved, directory, legend: legendState.legend };
}

export const dutyRotaRouter = router({
  /** What the caller can do here. Everyone with a membership may see their own shifts. */
  access: protectedProcedure.input(institutionInput).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await getRotaAccess(db, ctx.user, input.institutionId);
    if (!access) return { canManage: false as const };
    const [departments, legend] = await Promise.all([loadActiveDepartments(db, input.institutionId, access.departmentIds), loadLegend(db, input.institutionId)]);
    return { canManage: true as const, role: access.role, departments, legend: legend.legend, legendIsDefault: legend.isDefault };
  }),

  /** Active staff the importer can pick from when a rota name cannot be matched automatically. */
  staff: protectedProcedure.input(institutionInput).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await getRotaAccess(db, ctx.user, input.institutionId);
    if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only department heads, ERCos, or administrators can manage rotas." });
    const directory = await loadDirectory(db, input.institutionId);
    return directory.map(p => ({ staffMemberId: p.staffMemberId, name: p.name })).sort((a, b) => a.name.localeCompare(b.name));
  }),

  saveShiftCodes: protectedProcedure.input(institutionInput.extend({ codes: z.array(shiftCodeSchema).min(1).max(60) })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await getRotaAccess(db, ctx.user, input.institutionId);
    if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only department heads, ERCos, or administrators can change the shift list." });
    const legend: ShiftCodeDef[] = input.codes.map(c => ({ ...c, code: c.code.toUpperCase() }));
    const problems = validateLegend(legend);
    if (problems.length) throw new TRPCError({ code: "BAD_REQUEST", message: problems[0] });
    await db.delete(institutionDutyShiftCodes).where(eq(institutionDutyShiftCodes.institutionId, input.institutionId));
    await db.insert(institutionDutyShiftCodes).values(legend.map(c => ({
      institutionId: input.institutionId,
      code: c.code,
      label: c.label,
      kind: c.kind,
      startTime: c.kind === "work" ? c.startTime ?? null : null,
      endTime: c.kind === "work" ? c.endTime ?? null : null,
      endDayOffset: c.kind === "work" ? c.endDayOffset ?? 0 : 0,
    })));
    return { success: true, count: legend.length };
  }),

  /** Parse, match and validate an uploaded sheet without saving anything. */
  preview: protectedProcedure.input(importInput).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    assertCanManageDepartmentRota(await getRotaAccess(db, ctx.user, input.institutionId), input.departmentId);
    const { resolved } = await resolveImport(db, input);
    const perDay = resolved.dates.map(date => ({ date, ...countOnDuty(resolved.entries.filter(e => e.date === date)) }));
    return {
      readyToPublish: resolved.readyToPublish,
      counts: resolved.counts,
      issues: resolved.issues.slice(0, 200),
      rows: resolved.rows.map(r => ({ rowNumber: r.rowNumber, rawName: r.rawName, status: r.match.status, candidates: r.match.candidates.map(c => ({ staffMemberId: c.staffMemberId, name: c.name })) })),
      perDay,
    };
  }),

  /** Publish as the next version for this department and month. Earlier versions are kept as superseded. */
  publish: protectedProcedure.input(importInput).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    assertCanManageDepartmentRota(await getRotaAccess(db, ctx.user, input.institutionId), input.departmentId);
    const [department] = await db.select({ id: facilityDepartments.id }).from(facilityDepartments).where(and(eq(facilityDepartments.id, input.departmentId), eq(facilityDepartments.institutionId, input.institutionId))).limit(1);
    if (!department) throw new TRPCError({ code: "BAD_REQUEST", message: "That department does not belong to this institution." });
    const { resolved } = await resolveImport(db, input);
    if (!resolved.readyToPublish) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The rota still has problems to fix. Run the preview and resolve each item first." });

    const previous = await db.select().from(institutionDutyRotas).where(and(eq(institutionDutyRotas.institutionId, input.institutionId), eq(institutionDutyRotas.departmentId, input.departmentId), eq(institutionDutyRotas.month, input.month))).orderBy(desc(institutionDutyRotas.version)).limit(1);
    const version = (previous[0]?.version ?? 0) + 1;
    const inserted = await db.insert(institutionDutyRotas).values({
      institutionId: input.institutionId,
      departmentId: input.departmentId,
      month: input.month,
      version,
      status: "published",
      sourceFilename: input.filename ?? null,
      peopleCount: resolved.counts.matched,
      shiftCount: resolved.counts.workShifts,
      publishedByUserId: ctx.user.id,
    });
    const rotaId = Number((inserted as unknown as { insertId: number }).insertId);

    const rows = resolved.entries.map(e => ({
      rotaId,
      institutionId: input.institutionId,
      departmentId: input.departmentId,
      staffMemberId: e.staffMemberId!,
      userId: e.userId,
      dutyDate: e.date,
      shiftCode: e.code,
      kind: e.kind,
      label: e.label,
      startTime: e.startTime,
      endTime: e.endTime,
      endDayOffset: e.endDayOffset,
      period: e.period,
      rawName: e.rawName.slice(0, 255),
    }));
    for (let i = 0; i < rows.length; i += 500) await db.insert(institutionDutyEntries).values(rows.slice(i, i + 500));
    // Only after the new version is fully written does the old one stop being current.
    if (previous[0]) await db.update(institutionDutyRotas).set({ status: "superseded" }).where(and(eq(institutionDutyRotas.institutionId, input.institutionId), eq(institutionDutyRotas.departmentId, input.departmentId), eq(institutionDutyRotas.month, input.month), eq(institutionDutyRotas.status, "published"), lte(institutionDutyRotas.version, previous[0].version)));

    // Remember each name the importer confirmed, so next month it matches by itself.
    for (const confirmation of input.confirmations) {
      const row = resolved.rows.find(r => r.rowNumber === confirmation.rowNumber);
      if (!row) continue;
      const aliasKey = normalizeName(row.rawName);
      if (!aliasKey) continue;
      await db.insert(institutionDutyNameAliases).values({ institutionId: input.institutionId, aliasKey, staffMemberId: confirmation.staffMemberId, createdByUserId: ctx.user.id })
        .onDuplicateKeyUpdate({ set: { staffMemberId: confirmation.staffMemberId } });
    }

    const userIds = [...new Set(resolved.entries.map(e => e.userId).filter((id): id is number => id != null))];
    if (userIds.length) {
      await db.insert(inAppNotifications).values(userIds.map(userId => ({
        userId,
        type: "duty_rota_published",
        title: version > 1 ? "Your duty rota was updated" : "Your duty rota is published",
        body: `The ${input.month} rota is ready. Open My duties to see your shifts.`,
        actionUrl: "/my-duties",
        relatedId: rotaId,
        institutionId: input.institutionId,
        departmentId: input.departmentId,
        read: false,
      })));
    }
    return { success: true, rotaId, version, people: resolved.counts.matched, shifts: resolved.counts.workShifts };
  }),

  /** The signed-in provider's own shifts, across every institution they work in. */
  myDuties: protectedProcedure.input(z.object({ days: z.number().int().min(1).max(31).default(14) }).optional()).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const from = nairobiToday();
    let to = from;
    for (let i = 0; i < (input?.days ?? 14); i++) to = nextDay(to);
    const rows = await db
      .select({
        date: institutionDutyEntries.dutyDate,
        code: institutionDutyEntries.shiftCode,
        kind: institutionDutyEntries.kind,
        label: institutionDutyEntries.label,
        startTime: institutionDutyEntries.startTime,
        endTime: institutionDutyEntries.endTime,
        endDayOffset: institutionDutyEntries.endDayOffset,
        period: institutionDutyEntries.period,
        institutionId: institutionDutyEntries.institutionId,
        departmentId: institutionDutyEntries.departmentId,
        departmentName: facilityDepartments.departmentName,
        rotaMonth: institutionDutyRotas.month,
      })
      .from(institutionDutyEntries)
      .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
      .innerJoin(institutionMemberships, and(eq(institutionMemberships.userId, ctx.user.id), eq(institutionMemberships.institutionalAccountId, institutionDutyEntries.institutionId), eq(institutionMemberships.membershipStatus, "active")))
      .leftJoin(facilityDepartments, eq(facilityDepartments.id, institutionDutyEntries.departmentId))
      .where(and(eq(institutionDutyEntries.userId, ctx.user.id), gte(institutionDutyEntries.dutyDate, from), lte(institutionDutyEntries.dutyDate, to)))
      .orderBy(asc(institutionDutyEntries.dutyDate), asc(institutionDutyEntries.startTime));
    return { today: from, duties: rows };
  }),

  /**
   * Propose a UTL for each date from the people the rota schedules on that shift. Nothing is saved:
   * the ERCo approves, and each provider still accepts the dated duty through the normal path.
   */
  utlSuggestions: protectedProcedure
    .input(institutionInput.extend({ departmentId: z.number().int().positive(), startDate: isoDate, days: z.number().int().min(1).max(14).default(7), period: z.enum(["morning", "evening", "night"]) }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      assertCanManageDepartmentRota(await getRotaAccess(db, ctx.user, input.institutionId), input.departmentId);
      const dates: string[] = [];
      for (let d = input.startDate; dates.length < input.days; d = nextDay(d)) dates.push(d);
      const last = dates[dates.length - 1];

      const scheduled = await db
        .select({
          date: institutionDutyEntries.dutyDate,
          userId: institutionDutyEntries.userId,
          rawName: institutionDutyEntries.rawName,
          startTime: institutionDutyEntries.startTime,
          endTime: institutionDutyEntries.endTime,
          endDayOffset: institutionDutyEntries.endDayOffset,
          staffName: institutionalStaffMembers.staffName,
          staffRole: institutionalStaffMembers.staffRole,
          providerType: users.providerType,
          cadre: users.cadre,
          cadreOther: users.cadreOther,
        })
        .from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .innerJoin(institutionalStaffMembers, eq(institutionalStaffMembers.id, institutionDutyEntries.staffMemberId))
        .leftJoin(users, eq(users.id, institutionDutyEntries.userId))
        .where(and(
          eq(institutionDutyEntries.institutionId, input.institutionId),
          eq(institutionDutyEntries.departmentId, input.departmentId),
          eq(institutionDutyEntries.kind, "work"),
          eq(institutionDutyEntries.period, input.period),
          gte(institutionDutyEntries.dutyDate, input.startDate),
          lte(institutionDutyEntries.dutyDate, last),
        ));
      const nurses = scheduled.filter(r => r.userId != null && isRegisteredRnProfile(r));
      const userIds = [...new Set(nurses.map(r => r.userId!))];

      const certs = userIds.length
        ? await db.select({ userId: certificates.userId, programType: certificates.programType, expiryDate: certificates.expiryDate }).from(certificates)
            .where(and(inArray(certificates.userId, userIds), inArray(certificates.programType, ["bls", "paeds_resus_bls_provider", "acls", "paeds_resus_acls_provider"])))
        : [];
      // Certificates earned here, plus certificates the provider uploaded (e.g. an AHA card) once a reviewer verified them.
      const uploaded = userIds.length
        ? await db.select({ userId: professionalCredentials.userId, credentialType: professionalCredentials.credentialType, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
            .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.status, "verified"), inArray(professionalCredentials.credentialType, ["external_aha_bls", "external_aha_acls", "paeds_resus_bls_provider", "paeds_resus_acls_provider"])))
        : [];
      const stillValid = (expiry: Date | null, date: string) => !expiry || expiry.getTime() >= new Date(`${date}T00:00:00Z`).getTime();
      const holds = (userId: number, family: "bls" | "acls", date: string) =>
        certs.some(c => c.userId === userId && c.programType.includes(family) && stillValid(c.expiryDate, date)) ||
        uploaded.some(c => c.userId === userId && c.credentialType.includes(family) && stillValid(c.expiresAt, date));

      const existing = await db.select({ date: shiftUtlRosters.shiftDate, userId: shiftUtlRosters.utlUserId, status: shiftUtlRosters.assignmentStatus })
        .from(shiftUtlRosters)
        .where(and(eq(shiftUtlRosters.institutionId, input.institutionId), eq(shiftUtlRosters.departmentId, input.departmentId), eq(shiftUtlRosters.shiftType, input.period), gte(shiftUtlRosters.shiftDate, new Date(`${input.startDate}T00:00:00Z`)), lte(shiftUtlRosters.shiftDate, new Date(`${last}T00:00:00Z`))));
      const assignedByDate = new Map(existing.filter(r => !["declined", "ended", "unassigned"].includes(r.status)).map(r => [r.date.toISOString().slice(0, 10), r.userId]));

      const since = new Date(`${input.startDate}T00:00:00Z`);
      since.setUTCDate(since.getUTCDate() - 60);
      const recent = await db.select({ userId: shiftUtlRosters.utlUserId }).from(shiftUtlRosters)
        .where(and(eq(shiftUtlRosters.institutionId, input.institutionId), eq(shiftUtlRosters.departmentId, input.departmentId), gte(shiftUtlRosters.shiftDate, since), lte(shiftUtlRosters.shiftDate, new Date(`${input.startDate}T00:00:00Z`))));
      const recentCounts = new Map<number, number>();
      for (const r of recent) recentCounts.set(r.userId, (recentCounts.get(r.userId) ?? 0) + 1);

      const plan = suggestUtlPlan(dates.map(date => ({
        date,
        alreadyAssignedUserId: assignedByDate.get(date) ?? null,
        scheduled: nurses.filter(r => r.date === date).map<UtlCandidate>(r => ({
          userId: r.userId!,
          name: r.staffName || r.rawName,
          bls: holds(r.userId!, "bls", date),
          acls: holds(r.userId!, "acls", date),
          startTime: r.startTime,
          endTime: r.endTime,
          endDayOffset: r.endDayOffset ? 1 : 0,
        })),
      })), recentCounts);
      return { period: input.period, plan };
    }),

  /** Set how much life support a department's shifts need: ACLS, BLS, or none (clinics, administration). */
  setLifeSupportRequirement: protectedProcedure
    .input(institutionInput.extend({ departmentId: z.number().int().positive(), requirement: z.enum(["acls", "bls", "none"]) }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      assertCanManageDepartmentRota(await getRotaAccess(db, ctx.user, input.institutionId), input.departmentId);
      await db.update(facilityDepartments).set({ lifeSupportRequirement: input.requirement })
        .where(and(eq(facilityDepartments.id, input.departmentId), eq(facilityDepartments.institutionId, input.institutionId)));
      return { success: true };
    }),

  /** Who is scheduled on a date, by department. Also answers "who was on shift on that day?". */
  onDuty: protectedProcedure.input(institutionInput.extend({ date: isoDate.optional() })).query(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await getRotaAccess(db, ctx.user, input.institutionId);
    if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only department heads, ERCos, or administrators can see who is on duty." });
    const date = input.date ?? nairobiToday();
    const departments = await loadActiveDepartments(db, input.institutionId, access.departmentIds);
    const deptIds = departments.map(d => d.id);
    if (deptIds.length === 0) return { date, departments: [], totals: countOnDuty([]) };

    const entries = await db
      .select()
      .from(institutionDutyEntries)
      .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
      .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.dutyDate, date), inAppDepartments(deptIds)));
    const month = date.slice(0, 7);
    const rotas = await db.select({ departmentId: institutionDutyRotas.departmentId, version: institutionDutyRotas.version, publishedAt: institutionDutyRotas.publishedAt }).from(institutionDutyRotas)
      .where(and(eq(institutionDutyRotas.institutionId, input.institutionId), eq(institutionDutyRotas.month, month), eq(institutionDutyRotas.status, "published")));
    const rotaByDept = new Map(rotas.map(r => [r.departmentId, r]));

    const holders = await loadLifeSupportHolders(db, [...new Set(entries.map(e => e.institution_duty_entries.userId).filter((id): id is number => id != null))], date);
    const result = departments.map(department => {
      const rows = entries.filter(e => e.institution_duty_entries.departmentId === department.id).map(e => e.institution_duty_entries);
      const rota = rotaByDept.get(department.id);
      // Life-support cover per shift: of the people scheduled, how many hold a current BLS / ACLS right now.
      const requirement = parseLifeSupportRequirement(department.requirement, department.name);
      const lifeSupportGaps = lifeSupportGapsFor((["morning", "evening", "night"] as const).map(period => ({
        period,
        people: rows.filter(r => r.kind === "work" && r.period === period).map(r => (r.userId != null ? [...(holders.get(r.userId) ?? [])].map(f => f.toUpperCase()) : [])),
      })), requirement);
      return {
        departmentId: department.id,
        departmentName: department.name,
        hasRota: !!rota,
        rotaVersion: rota?.version ?? null,
        rotaPublishedAt: rota?.publishedAt ?? null,
        counts: countOnDuty(rows),
        lifeSupportGaps,
        requirement,
        people: rows.filter(r => r.kind !== "off").map(r => ({ staffMemberId: r.staffMemberId, name: r.rawName, code: r.shiftCode, label: r.label, kind: r.kind, period: r.period, startTime: r.startTime, endTime: r.endTime, courses: r.userId != null ? [...(holders.get(r.userId) ?? [])].map(f => f.toUpperCase()).sort() : [] })),
      };
    });
    return { date, departments: result, totals: countOnDuty(result.flatMap(d => d.people.map(p => ({ staffMemberId: p.staffMemberId, kind: p.kind, period: p.period })))) };
  }),
});

function inAppDepartments(ids: number[]) {
  return inArray(institutionDutyEntries.departmentId, ids);
}

