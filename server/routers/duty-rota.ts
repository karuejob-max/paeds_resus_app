import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import { z } from "zod";
import {
  facilityDepartments,
  facilityPoles,
  inAppNotifications,
  institutionDutyChanges,
  institutionDutyConfirmations,
  iersRolePerformances,
  institutionDepartmentHeads,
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
  checkReassignment,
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
import { planRoles, weekStartOf, type RoleScheduleEntry } from "../../shared/duty-rota-ert";
import { derivePoleRotationDepartmentId } from "../lib/iers-pole-rotation";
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
    departmentId: input.departmentId,
  });
  return { resolved, directory, legend: legendState.legend };
}

/** Users with a verified, unexpired nursing licence on file: the first gate, ahead of any life support proof. */
async function verifiedLicenceUserIds(db: Awaited<ReturnType<typeof requireDb>>, userIds: number[]): Promise<Set<number>> {
  if (userIds.length === 0) return new Set();
  const rows = await db.select({ userId: professionalCredentials.userId, expiresAt: professionalCredentials.expiresAt }).from(professionalCredentials)
    .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.credentialType, "regulatory_license"), eq(professionalCredentials.status, "verified")));
  const now = Date.now();
  return new Set(rows.filter(r => !r.expiresAt || r.expiresAt.getTime() >= now).map(r => r.userId));
}

function firstListedUserId(rows: Array<{ entryId: number; userId: number | null }>): number | null {
  let best: { entryId: number; userId: number } | null = null;
  for (const r of rows) if (r.userId != null && (!best || r.entryId < best.entryId)) best = { entryId: r.entryId, userId: r.userId };
  return best?.userId ?? null;
}

/**
 * Who counts as in-charge on a department's rota: its active head or deputy when they are on the rota (they are
 * held up in managerial work), otherwise the person listed first. Returns the set of in-charge user ids.
 */
function inChargeUserIds(rows: Array<{ entryId: number; userId: number | null }>, headIds: Set<number>): Set<number> {
  const onRota = new Set(rows.filter(r => r.userId != null).map(r => r.userId!));
  const heads = [...headIds].filter(id => onRota.has(id));
  if (heads.length) return new Set(heads);
  const first = firstListedUserId(rows);
  return first != null ? new Set([first]) : new Set();
}

/** Active heads and deputies per department. */
async function departmentHeadIds(db: Awaited<ReturnType<typeof requireDb>>, institutionId: number): Promise<Map<number, Set<number>>> {
  const rows = await db.select({ departmentId: institutionDepartmentHeads.departmentId, userId: institutionDepartmentHeads.userId, status: institutionDepartmentHeads.assignmentStatus, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyStatus: institutionDepartmentHeads.deputyAssignmentStatus })
    .from(institutionDepartmentHeads).where(eq(institutionDepartmentHeads.institutionalAccountId, institutionId));
  const map = new Map<number, Set<number>>();
  const add = (d: number, u: number | null) => { if (u == null) return; (map.get(d) ?? map.set(d, new Set()).get(d)!).add(u); };
  for (const r of rows) { if (r.status === "active") add(r.departmentId, r.userId); if (r.deputyStatus === "active") add(r.departmentId, r.deputyUserId); }
  return map;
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
    return directory.map(p => ({ staffMemberId: p.staffMemberId, name: p.name, userId: p.userId, departmentId: p.departmentId ?? null })).sort((a, b) => a.name.localeCompare(b.name));
  }),

  /** Remember "this name on a rota is this person" ahead of an upload (same memory publish writes). */
  saveNameAliases: protectedProcedure.input(institutionInput.extend({ aliases: z.array(z.object({ rawName: z.string().trim().min(1).max(200), staffMemberId: z.number().int().positive() })).min(1).max(100) })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const access = await getRotaAccess(db, ctx.user, input.institutionId);
    if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only department heads, ERCos, or administrators can manage rotas." });
    const directory = await loadDirectory(db, input.institutionId);
    const valid = new Set(directory.map(p => p.staffMemberId));
    let saved = 0;
    for (const item of input.aliases) {
      const aliasKey = normalizeName(item.rawName);
      if (!aliasKey || !valid.has(item.staffMemberId)) continue;
      await db.insert(institutionDutyNameAliases).values({ institutionId: input.institutionId, aliasKey, staffMemberId: item.staffMemberId, createdByUserId: ctx.user.id })
        .onDuplicateKeyUpdate({ set: { staffMemberId: item.staffMemberId } });
      saved++;
    }
    return { saved };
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
    // mysql2 returns [ResultSetHeader, fields]; other drivers return the header itself.
    const header = (Array.isArray(inserted) ? inserted[0] : inserted) as { insertId?: number } | undefined;
    let rotaId = Number(header?.insertId);
    if (!Number.isInteger(rotaId) || rotaId <= 0) {
      const [row] = await db.select({ id: institutionDutyRotas.id }).from(institutionDutyRotas).where(and(eq(institutionDutyRotas.institutionId, input.institutionId), eq(institutionDutyRotas.departmentId, input.departmentId), eq(institutionDutyRotas.month, input.month), eq(institutionDutyRotas.version, version))).limit(1);
      rotaId = Number(row?.id);
    }
    if (!Number.isInteger(rotaId) || rotaId <= 0) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The rota could not be saved. Nothing was published." });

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
    try {
      for (let i = 0; i < rows.length; i += 500) await db.insert(institutionDutyEntries).values(rows.slice(i, i + 500));
    } catch (error) {
      // Never leave an empty "published" rota behind if the shifts could not be written.
      await db.update(institutionDutyRotas).set({ status: "superseded" }).where(eq(institutionDutyRotas.id, rotaId));
      throw error;
    }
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
        entryId: institutionDutyEntries.id,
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
    const confirmed = rows.length
      ? new Set((await db.select({ entryId: institutionDutyConfirmations.entryId }).from(institutionDutyConfirmations).where(and(eq(institutionDutyConfirmations.userId, ctx.user.id), inArray(institutionDutyConfirmations.entryId, rows.map(r => r.entryId))))).map(r => r.entryId))
      : new Set<number>();
    return { today: from, duties: rows.map(r => ({ ...r, confirmed: confirmed.has(r.entryId) })) };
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
          entryId: institutionDutyEntries.id,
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
      const licensed = await verifiedLicenceUserIds(db, userIds);
      const inCharge = inChargeUserIds(scheduled, (await departmentHeadIds(db, input.institutionId)).get(input.departmentId) ?? new Set());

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
          licenceVerified: licensed.has(r.userId!),
          inCharge: inCharge.has(r.userId!),
          startTime: r.startTime,
          endTime: r.endTime,
          endDayOffset: r.endDayOffset ? 1 : 0,
        })),
      })), recentCounts);
      return { period: input.period, plan };
    }),

  /**
   * Fair rotation plan for a shift period: each pole's ERT (every department's UTL), the weekly leading
   * department and its ERTL, and rotated ERT roles. Replays the previous eight weeks first so a new month does
   * not restart the rotation. Nothing is saved: the ERCo approves, and providers accept dated duties as usual.
   */
  rolePlan: protectedProcedure
    .input(institutionInput.extend({ startDate: isoDate, days: z.number().int().min(1).max(31).default(14), period: z.enum(["morning", "evening", "night"]) }))
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getRotaAccess(db, ctx.user, input.institutionId);
      if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only the department head, its ERCo, or an institution administrator can see the ERT plan." });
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
        .filter(p => !access.departmentIds || p.departments.some(d => access.departmentIds!.includes(d.id)));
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
      const licensed = await verifiedLicenceUserIds(db, userIds);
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
        candidate: { userId: r.userId!, name: r.staffName || r.rawName, bls: holds(r.userId!, "bls", r.date), acls: holds(r.userId!, "acls", r.date), licenceVerified: licensed.has(r.userId!), inCharge: inChargeByDept.get(r.departmentId)?.has(r.userId!) ?? false, startTime: r.startTime, endTime: r.endTime, endDayOffset: r.endDayOffset ? 1 : 0 } satisfies UtlCandidate,
      }));

      const assigned = await db.select({ date: shiftUtlRosters.shiftDate, departmentId: shiftUtlRosters.departmentId, userId: shiftUtlRosters.utlUserId, status: shiftUtlRosters.assignmentStatus })
        .from(shiftUtlRosters)
        .where(and(eq(shiftUtlRosters.institutionId, input.institutionId), inArray(shiftUtlRosters.departmentId, deptIds), eq(shiftUtlRosters.shiftType, input.period), gte(shiftUtlRosters.shiftDate, new Date(`${replayFrom}T00:00:00Z`)), lte(shiftUtlRosters.shiftDate, new Date(`${last}T00:00:00Z`))));
      const assignedUtl = assigned.filter(a => !["declined", "ended", "unassigned"].includes(a.status)).map(a => ({ date: a.date.toISOString().slice(0, 10), departmentId: a.departmentId, userId: a.userId }));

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
    }),

  /**
   * Compares who is listed first on each department's rota with its recorded head and deputy, so the ERCo can see
   * who the planner treats as in-charge (last in each UTL cycle) and fix the head record if it is wrong.
   */
  inChargeCheck: protectedProcedure
    .input(institutionInput)
    .query(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getRotaAccess(db, ctx.user, input.institutionId);
      if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only a department head, a department or institution ERCo (or their deputies), or an administrator can see this." });
      const since = new Date(); since.setUTCDate(since.getUTCDate() - 60);
      const rows = await db.select({ entryId: institutionDutyEntries.id, departmentId: institutionDutyEntries.departmentId, userId: institutionDutyEntries.userId, name: institutionalStaffMembers.staffName })
        .from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .innerJoin(institutionalStaffMembers, eq(institutionalStaffMembers.id, institutionDutyEntries.staffMemberId))
        .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.kind, "work"), gte(institutionDutyEntries.dutyDate, since.toISOString().slice(0, 10)), ...(access.departmentIds ? [inArray(institutionDutyEntries.departmentId, access.departmentIds)] : [])));
      const heads = await db.select({ departmentId: institutionDepartmentHeads.departmentId, userId: institutionDepartmentHeads.userId, status: institutionDepartmentHeads.assignmentStatus, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyStatus: institutionDepartmentHeads.deputyAssignmentStatus })
        .from(institutionDepartmentHeads).where(eq(institutionDepartmentHeads.institutionalAccountId, input.institutionId));
      const deptRows = await db.select({ id: facilityDepartments.id, name: facilityDepartments.departmentName }).from(facilityDepartments).where(eq(facilityDepartments.institutionId, input.institutionId));
      const deptName = new Map(deptRows.map(d => [d.id, d.name]));
      const userIds = [...new Set([...heads.flatMap(h => [h.userId, h.deputyUserId]), ...rows.map(r => r.userId)].filter((x): x is number => x != null))];
      const names = userIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)) : [];
      const nameOf = new Map(names.map(n => [n.id, n.name ?? `User ${n.id}`]));
      const out = [...new Set(rows.map(r => r.departmentId))].map(departmentId => {
        const deptRowsHere = rows.filter(r => r.departmentId === departmentId);
        const firstId = firstListedUserId(deptRowsHere);
        const first = deptRowsHere.find(r => r.entryId === Math.min(...deptRowsHere.filter(x => x.userId != null).map(x => x.entryId)));
        const h = heads.find(x => x.departmentId === departmentId && x.status === "active");
        const headId = h?.userId ?? null;
        const deputyId = h && h.deputyStatus === "active" ? h.deputyUserId : null;
        const onRota = new Set(deptRowsHere.map(r => r.userId));
        return {
          departmentId, departmentName: deptName.get(departmentId) ?? `Department ${departmentId}`,
          firstListed: first?.name ?? null, head: headId != null ? nameOf.get(headId) ?? null : null, deputy: deputyId != null ? nameOf.get(deputyId) ?? null : null,
          headOnRota: headId != null && onRota.has(headId), deputyOnRota: deputyId != null && onRota.has(deputyId),
          firstListedIsHeadOrDeputy: firstId != null && (firstId === headId || firstId === deputyId),
          treatedAsInCharge: [...inChargeUserIds(deptRowsHere, new Set([headId, deputyId].filter((x): x is number => x != null)))].map(id => nameOf.get(id) ?? deptRowsHere.find(r => r.userId === id)?.name ?? `User ${id}`),
        };
      }).sort((a, b) => a.departmentName.localeCompare(b.departmentName));
      return { departments: out };
    }),

  /**
   * Licence first, life support proof second. Nurses on a published rota without a verified nursing licence get the
   * licence prompt (it is within an RN's scope to give life support whatever her BLS/ACLS status). Licensed nurses with
   * no AHA eCard or Paeds Resus Provider certificate on file get a gentler second prompt, used only to measure outcomes.
   */
  sendProofPrompts: protectedProcedure
    .input(institutionInput)
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const access = await getRotaAccess(db, ctx.user, input.institutionId);
      if (!access) throw new TRPCError({ code: "FORBIDDEN", message: "Only the department head, its ERCo, or an institution administrator can send these reminders." });
      const rows = await db.selectDistinct({ userId: institutionDutyEntries.userId, staffRole: institutionalStaffMembers.staffRole, providerType: users.providerType, cadre: users.cadre, cadreOther: users.cadreOther })
        .from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .innerJoin(institutionalStaffMembers, eq(institutionalStaffMembers.id, institutionDutyEntries.staffMemberId))
        .leftJoin(users, eq(users.id, institutionDutyEntries.userId))
        .where(and(
          eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.kind, "work"),
          // A departmental head/ERCo reminds only their own department's nurses; institution ERCo and admins remind everyone.
          ...(access.departmentIds ? [inArray(institutionDutyEntries.departmentId, access.departmentIds)] : []),
        ));
      const userIds = [...new Set(rows.filter(r => r.userId != null && isRegisteredRnProfile(r)).map(r => r.userId!))];
      if (userIds.length === 0) return { licencePrompts: 0, lifeSupportPrompts: 0 };
      const licensed = await verifiedLicenceUserIds(db, userIds);
      const proof = await db.select({ userId: professionalCredentials.userId }).from(professionalCredentials)
        .where(and(inArray(professionalCredentials.userId, userIds), eq(professionalCredentials.status, "verified"), inArray(professionalCredentials.credentialType, ["external_aha_bls", "external_aha_acls", "paeds_resus_bls_provider", "paeds_resus_acls_provider"])));
      const certs = await db.select({ userId: certificates.userId }).from(certificates)
        .where(and(inArray(certificates.userId, userIds), inArray(certificates.programType, ["bls", "paeds_resus_bls_provider", "acls", "paeds_resus_acls_provider"])));
      const hasProof = new Set([...proof.map(p => p.userId), ...certs.map(c => c.userId)]);
      const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
      const recent = await db.select({ userId: inAppNotifications.userId, type: inAppNotifications.type }).from(inAppNotifications)
        .where(and(inArray(inAppNotifications.userId, userIds), inArray(inAppNotifications.type, ["licence_proof_prompt", "life_support_proof_prompt"]), gte(inAppNotifications.createdAt, weekAgo)));
      const already = new Set(recent.map(r => `${r.userId}|${r.type}`));
      const base = { actionUrl: "/provider-profile", relatedId: input.institutionId, institutionId: input.institutionId, read: false };
      const licenceTargets = userIds.filter(id => !licensed.has(id) && !already.has(`${id}|licence_proof_prompt`));
      const lifeTargets = userIds.filter(id => licensed.has(id) && !hasProof.has(id) && !already.has(`${id}|life_support_proof_prompt`));
      if (licenceTargets.length) await db.insert(inAppNotifications).values(licenceTargets.map(userId => ({ ...base, userId, type: "licence_proof_prompt", title: "Add your nursing licence", body: "Every licensed nurse can lead and respond in an emergency, whatever life support course they hold. Please add your nursing licence so you can take your turn as a Unit Team Leader and join your Emergency Response Team." })));
      if (lifeTargets.length) await db.insert(inAppNotifications).values(lifeTargets.map(userId => ({ ...base, userId, type: "life_support_proof_prompt", title: "Add your BLS or ACLS proof (optional)", body: "If you hold an AHA eCard or a Paeds Resus Provider certificate, add it. It does not change your turn; it helps us measure how training improves outcomes." })));
      return { licencePrompts: licenceTargets.length, lifeSupportPrompts: lifeTargets.length };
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

  /** The provider says "I am on shift" for a duty scheduled for today. Scheduled is not the same as present; this records that they said so. */
  confirmDuty: protectedProcedure.input(z.object({ entryId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = await requireDb();
    const [entry] = await db.select().from(institutionDutyEntries).where(eq(institutionDutyEntries.id, input.entryId)).limit(1);
    if (!entry || entry.userId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "That is not one of your shifts." });
    if (entry.kind !== "work") throw new TRPCError({ code: "BAD_REQUEST", message: "Only a working shift can be confirmed." });
    if (entry.dutyDate !== nairobiToday()) throw new TRPCError({ code: "BAD_REQUEST", message: "You can confirm a shift on the day it happens." });
    const [rota] = await db.select({ status: institutionDutyRotas.status }).from(institutionDutyRotas).where(eq(institutionDutyRotas.id, entry.rotaId)).limit(1);
    if (rota?.status !== "published") throw new TRPCError({ code: "BAD_REQUEST", message: "This shift was changed. Refresh to see your current shifts." });
    await db.insert(institutionDutyConfirmations).values({ entryId: entry.id, institutionId: entry.institutionId, userId: ctx.user.id, dutyDate: entry.dutyDate }).onDuplicateKeyUpdate({ set: { entryId: entry.id } });
    return { success: true };
  }),

  /** Hand one scheduled shift to another staff member (sick leave, swap, locum cover). Every change is logged with who made it and why. */
  reassignDuty: protectedProcedure
    .input(institutionInput.extend({ entryId: z.number().int().positive(), toStaffMemberId: z.number().int().positive(), reason: z.string().trim().min(3).max(500), locum: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const [entry] = await db.select().from(institutionDutyEntries).where(and(eq(institutionDutyEntries.id, input.entryId), eq(institutionDutyEntries.institutionId, input.institutionId))).limit(1);
      if (!entry) throw new TRPCError({ code: "NOT_FOUND", message: "That shift was not found." });
      assertCanManageDepartmentRota(await getRotaAccess(db, ctx.user, input.institutionId), entry.departmentId);
      const [rota] = await db.select({ status: institutionDutyRotas.status }).from(institutionDutyRotas).where(eq(institutionDutyRotas.id, entry.rotaId)).limit(1);
      if (rota?.status !== "published") throw new TRPCError({ code: "BAD_REQUEST", message: "That shift belongs to an older version of the rota. Refresh and try again." });
      if (entry.staffMemberId === input.toStaffMemberId) throw new TRPCError({ code: "BAD_REQUEST", message: "Choose someone other than the person already on this shift." });
      const directory = await loadDirectory(db, input.institutionId);
      const target = directory.find(p => p.staffMemberId === input.toStaffMemberId);
      if (!target) throw new TRPCError({ code: "BAD_REQUEST", message: "That person is not an active member of this institution's staff." });
      const sameDay = await db.select().from(institutionDutyEntries)
        .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
        .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.dutyDate, entry.dutyDate), eq(institutionDutyEntries.staffMemberId, target.staffMemberId)));
      const check = checkReassignment(entry, sameDay.map(r => r.institution_duty_entries));
      if (!check.ok) throw new TRPCError({ code: "BAD_REQUEST", message: check.message });
      const isLocum = check.locum || input.locum === true;
      const [fromStaff] = await db.select({ name: institutionalStaffMembers.staffName, userId: institutionalStaffMembers.userId }).from(institutionalStaffMembers).where(eq(institutionalStaffMembers.id, entry.staffMemberId)).limit(1);

      await db.transaction(async tx => {
        if (check.dropEntryIds.length) await tx.delete(institutionDutyEntries).where(inArray(institutionDutyEntries.id, check.dropEntryIds));
        await tx.update(institutionDutyEntries).set({ staffMemberId: target.staffMemberId, userId: target.userId, rawName: target.name.slice(0, 255) }).where(eq(institutionDutyEntries.id, entry.id));
        await tx.delete(institutionDutyConfirmations).where(eq(institutionDutyConfirmations.entryId, entry.id));
        // Keep the original person's day complete: they are now off that day.
        await tx.insert(institutionDutyEntries).values({
          rotaId: entry.rotaId, institutionId: entry.institutionId, departmentId: entry.departmentId, staffMemberId: entry.staffMemberId, userId: entry.userId,
          dutyDate: entry.dutyDate, shiftCode: "O", kind: "off", label: "Off", startTime: null, endTime: null, endDayOffset: 0, period: null, rawName: (fromStaff?.name ?? entry.rawName).slice(0, 255),
        });
        await tx.insert(institutionDutyChanges).values({
          institutionId: entry.institutionId, departmentId: entry.departmentId, dutyDate: entry.dutyDate, shiftCode: entry.shiftCode,
          fromStaffMemberId: entry.staffMemberId, toStaffMemberId: target.staffMemberId, fromName: (fromStaff?.name ?? entry.rawName).slice(0, 255), toName: target.name.slice(0, 255),
          reason: input.reason, isLocum: isLocum, changedByUserId: ctx.user.id,
        });
      });

      const notes = [
        target.userId != null ? { userId: target.userId, title: isLocum ? "A locum shift was added to your duties" : "A shift was added to your duties", body: `You are now scheduled for ${entry.label} on ${entry.dutyDate}${isLocum ? " as a locum" : ""}. Reason: ${input.reason}` } : null,
        entry.userId != null ? { userId: entry.userId, title: "Your shift was changed", body: `Your ${entry.label} shift on ${entry.dutyDate} was handed to ${target.name}. Reason: ${input.reason}` } : null,
      ].filter((n): n is { userId: number; title: string; body: string } => n !== null);
      if (notes.length) await db.insert(inAppNotifications).values(notes.map(n => ({ ...n, type: "duty_rota_changed", actionUrl: "/my-duties", relatedId: entry.id, institutionId: entry.institutionId, departmentId: entry.departmentId, read: false })));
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
    if (deptIds.length === 0) return { date, changes: [], departments: [], totals: countOnDuty([]) };

    const entries = await db
      .select()
      .from(institutionDutyEntries)
      .innerJoin(institutionDutyRotas, and(eq(institutionDutyRotas.id, institutionDutyEntries.rotaId), eq(institutionDutyRotas.status, "published")))
      .where(and(eq(institutionDutyEntries.institutionId, input.institutionId), eq(institutionDutyEntries.dutyDate, date), inAppDepartments(deptIds)));
    const month = date.slice(0, 7);
    const rotas = await db.select({ departmentId: institutionDutyRotas.departmentId, version: institutionDutyRotas.version, publishedAt: institutionDutyRotas.publishedAt }).from(institutionDutyRotas)
      .where(and(eq(institutionDutyRotas.institutionId, input.institutionId), eq(institutionDutyRotas.month, month), eq(institutionDutyRotas.status, "published")));
    const rotaByDept = new Map(rotas.map(r => [r.departmentId, r]));

    const confirmedIds = entries.length
      ? new Set((await db.select({ entryId: institutionDutyConfirmations.entryId }).from(institutionDutyConfirmations).where(and(eq(institutionDutyConfirmations.institutionId, input.institutionId), eq(institutionDutyConfirmations.dutyDate, date)))).map(r => r.entryId))
      : new Set<number>();
    const changes = await db.select().from(institutionDutyChanges)
      .where(and(eq(institutionDutyChanges.institutionId, input.institutionId), eq(institutionDutyChanges.dutyDate, date), inArray(institutionDutyChanges.departmentId, deptIds)))
      .orderBy(asc(institutionDutyChanges.changedAt));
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
        confirmedCount: rows.filter(r => r.kind === "work" && confirmedIds.has(r.id)).length,
        lifeSupportGaps,
        requirement,
        people: rows.filter(r => r.kind !== "off").map(r => ({ entryId: r.id, confirmed: confirmedIds.has(r.id), staffMemberId: r.staffMemberId, name: r.rawName, code: r.shiftCode, label: r.label, kind: r.kind, period: r.period, startTime: r.startTime, endTime: r.endTime, courses: r.userId != null ? [...(holders.get(r.userId) ?? [])].map(f => f.toUpperCase()).sort() : [] })),
      };
    });
    return { date, changes: changes.map(c => ({ id: c.id, departmentId: c.departmentId, shiftCode: c.shiftCode, fromName: c.fromName, toName: c.toName, toStaffMemberId: c.toStaffMemberId, isLocum: !!c.isLocum, reason: c.reason, changedAt: c.changedAt })), departments: result, totals: countOnDuty(result.flatMap(d => d.people.map(p => ({ staffMemberId: p.staffMemberId, kind: p.kind, period: p.period })))) };
  }),
});

function inAppDepartments(ids: number[]) {
  return inArray(institutionDutyEntries.departmentId, ids);
}

