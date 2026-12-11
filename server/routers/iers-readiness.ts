import { insertIdOf } from "../lib/insert-id";
import { and, asc, desc, eq, inArray, lte, ne, sql } from "drizzle-orm";
import { z } from "zod";
import {
  facilityDepartments,
  iersGapResupply,
  iersReadinessTemplateItems,
  iersReadinessTemplates,
  iersUtlReadinessCheckItems,
  iersUtlReadinessChecks,
  iersShiftRoleAssignments,
  iersShiftTeams,
  inAppNotifications,
  institutionDepartmentResponseCoordinators,
  institutionMemberships,
  institutionalStaffMembers,
  shiftUtlRosters,
  users,
} from "../../drizzle/schema";
import { getDb } from "../db";
import { protectedProcedure, router } from "../_core/trpc";
import { assertInstitutionProductRole } from "../lib/institution-product-roles";
import { isMissingTableError } from "../lib/is-missing-db-table";
import { deriveUtlReadinessStatus, isCriticalReadinessGap } from "../lib/iers-readiness-state";
import { ensureDefaultUtlReadinessTemplate } from "../services/iers-readiness-template.service";
import { assertCurrentClinicalLicence } from "../lib/professional-credential-safety";
import { TRPCError } from "@trpc/server";
import { getRotaAccess } from "../lib/duty-rota-service";

const ITEM_STATUSES = [
  "present_and_functional",
  "present_not_tested",
  "missing",
  "expired",
  "damaged",
  "insufficient_quantity",
  "inaccessible",
  "not_applicable",
  "not_observed",
] as const;

const itemStatusSchema = z.enum(ITEM_STATUSES);

async function requireActiveMember(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, institutionId: number, platformAdmin = false) {
  const [membership] = await db.select().from(institutionMemberships).where(and(eq(institutionMemberships.institutionalAccountId, institutionId), eq(institutionMemberships.userId, userId), eq(institutionMemberships.membershipStatus, "active"))).limit(1);
  if (!membership && !platformAdmin) throw new TRPCError({ code: "FORBIDDEN", message: "You are not an active provider member of this institution." });
}

async function notifyErco(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, institutionId: number, departmentId: number, title: string, body: string, relatedId: number) {
  const [assignment] = await db.select({
    coordinatorUserId: institutionDepartmentResponseCoordinators.coordinatorUserId,
    deputyUserId: institutionDepartmentResponseCoordinators.deputyUserId,
    deputyAssignmentStatus: institutionDepartmentResponseCoordinators.deputyAssignmentStatus,
  }).from(institutionDepartmentResponseCoordinators).where(and(eq(institutionDepartmentResponseCoordinators.institutionId, institutionId), eq(institutionDepartmentResponseCoordinators.departmentId, departmentId), eq(institutionDepartmentResponseCoordinators.assignmentStatus, "active"))).orderBy(desc(institutionDepartmentResponseCoordinators.effectiveFrom)).limit(1);
  const userIds = [...new Set([
    assignment?.coordinatorUserId,
    assignment?.deputyAssignmentStatus === "active" ? assignment.deputyUserId : null,
  ].filter((userId): userId is number => userId != null))];
  if (userIds.length === 0) return;
  await db.insert(inAppNotifications).values(userIds.map((userId) => ({ userId, type: "iers_utl_readiness_gap" as const, title, body, relatedId, actionUrl: "/institution?section=iers&iersTab=workforce&workforceTab=roster" })));
}

async function resolveAcceptedUtl(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, userId: number, teamId: number, shiftUtlRosterId?: number) {
  const rows = await db.select({ assignment: iersShiftRoleAssignments, team: iersShiftTeams, roster: shiftUtlRosters }).from(iersShiftRoleAssignments).innerJoin(iersShiftTeams, eq(iersShiftTeams.id, iersShiftRoleAssignments.teamId)).leftJoin(shiftUtlRosters, eq(shiftUtlRosters.id, iersShiftRoleAssignments.shiftUtlRosterId)).where(and(eq(iersShiftRoleAssignments.teamId, teamId), eq(iersShiftRoleAssignments.providerUserId, userId), eq(iersShiftRoleAssignments.roleScope, "utl"), eq(iersShiftRoleAssignments.assignmentStatus, "accepted"))).limit(1);
  const row = rows[0];
  if (!row) throw new TRPCError({ code: "FORBIDDEN", message: "Only the accepted UTL for this dated team can complete the readiness check." });
  if (shiftUtlRosterId && row.assignment.shiftUtlRosterId !== shiftUtlRosterId) throw new TRPCError({ code: "BAD_REQUEST", message: "The UTL roster does not match this published team." });
  const departmentId = row.roster?.departmentId ?? row.assignment.departmentId;
  if (departmentId == null) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The accepted UTL duty has no department scope." });
  return { ...row, departmentId };
}

export const iersReadinessRouter = router({
  getInstitutionTemplates: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await requireActiveMember(db, ctx.user.id, input.institutionId, ctx.user.role === "admin");
      await assertInstitutionProductRole(db, ctx.user as any, input.institutionId, "iers", ["iers_coordinator", "iers_governance"]);
      try {
        await ensureDefaultUtlReadinessTemplate(db, { institutionId: input.institutionId, fallbackActorUserId: ctx.user.id });
        const templates = await db.select().from(iersReadinessTemplates).where(eq(iersReadinessTemplates.institutionId, input.institutionId)).orderBy(desc(iersReadinessTemplates.createdAt));
        const result = [];
        for (const template of templates) {
          const items = await db.select().from(iersReadinessTemplateItems).where(and(eq(iersReadinessTemplateItems.templateId, template.id), eq(iersReadinessTemplateItems.isActive, true))).orderBy(asc(iersReadinessTemplateItems.sortOrder));
          result.push({ template, itemCount: items.length, criticalItemCount: items.filter((item) => item.isCritical).length, items });
        }
        return result;
      } catch (error) {
        if (isMissingTableError(error)) return [];
        throw error;
      }
    }),

  approveInstitutionTemplate: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), templateId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await requireActiveMember(db, ctx.user.id, input.institutionId, ctx.user.role === "admin");
      await assertInstitutionProductRole(db, ctx.user as any, input.institutionId, "iers", ["iers_coordinator", "iers_governance"]);
      const [template] = await db.select().from(iersReadinessTemplates).where(and(eq(iersReadinessTemplates.id, input.templateId), eq(iersReadinessTemplates.institutionId, input.institutionId))).limit(1);
      if (!template) throw new TRPCError({ code: "NOT_FOUND", message: "Readiness template not found." });
      const [items] = await db.select({ count: sql<number>`count(*)` }).from(iersReadinessTemplateItems).where(and(eq(iersReadinessTemplateItems.templateId, template.id), eq(iersReadinessTemplateItems.isActive, true)));
      if (Number(items?.count ?? 0) === 0) throw new TRPCError({ code: "BAD_REQUEST", message: "A readiness template must contain at least one active item." });
      await db.update(iersReadinessTemplates).set({ status: "superseded", supersededAt: new Date() }).where(and(eq(iersReadinessTemplates.institutionId, input.institutionId), eq(iersReadinessTemplates.status, "active"), ne(iersReadinessTemplates.id, input.templateId)));
      await db.update(iersReadinessTemplates).set({ status: "active", approvedByUserId: ctx.user.id, approvedAt: new Date(), effectiveFrom: new Date() }).where(eq(iersReadinessTemplates.id, input.templateId));
      return { success: true, templateId: input.templateId };
    }),

  getForMyUtl: protectedProcedure
    .input(z.object({ teamId: z.number().int().positive(), shiftUtlRosterId: z.number().int().positive().optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      try {
      const { team } = await resolveAcceptedUtl(db, ctx.user.id, input.teamId, input.shiftUtlRosterId);
      await requireActiveMember(db, ctx.user.id, team.institutionId);
      await assertCurrentClinicalLicence(db, ctx.user.id);
      await ensureDefaultUtlReadinessTemplate(db, { institutionId: team.institutionId, fallbackActorUserId: ctx.user.id });
      const [template] = await db.select().from(iersReadinessTemplates).where(and(eq(iersReadinessTemplates.institutionId, team.institutionId), eq(iersReadinessTemplates.status, "active"), lte(iersReadinessTemplates.effectiveFrom, team.shiftDate))).orderBy(desc(iersReadinessTemplates.effectiveFrom), desc(iersReadinessTemplates.id)).limit(1);
      if (!template) return { template: null, items: [], latestCheck: null };
      const items = await db.select().from(iersReadinessTemplateItems).where(and(eq(iersReadinessTemplateItems.templateId, template.id), eq(iersReadinessTemplateItems.isActive, true))).orderBy(asc(iersReadinessTemplateItems.sortOrder), asc(iersReadinessTemplateItems.id));
      const checks = await db.select().from(iersUtlReadinessChecks).where(and(eq(iersUtlReadinessChecks.teamId, input.teamId), eq(iersUtlReadinessChecks.checkedByUserId, ctx.user.id), ne(iersUtlReadinessChecks.status, "superseded"))).orderBy(desc(iersUtlReadinessChecks.checkedAt)).limit(1);
      const latestCheck = checks[0] ?? null;
      const checkItems = latestCheck ? await db.select().from(iersUtlReadinessCheckItems).where(eq(iersUtlReadinessCheckItems.checkId, latestCheck.id)).orderBy(asc(iersUtlReadinessCheckItems.id)) : [];
      return { template, items, latestCheck: latestCheck ? { ...latestCheck, items: checkItems } : null };
      } catch (error) {
        if (isMissingTableError(error)) return { template: null, items: [], latestCheck: null };
        throw error;
      }
    }),

  submitForMyUtl: protectedProcedure
    .input(z.object({
      teamId: z.number().int().positive(),
      shiftUtlRosterId: z.number().int().positive().optional(),
      templateId: z.number().int().positive(),
      clientRequestId: z.string().trim().min(8).max(128),
      attestation: z.literal("I physically checked the listed items and am reporting their observed state."),
      generalNote: z.string().trim().max(2000).optional(),
      items: z.array(z.object({
        templateItemId: z.number().int().positive(),
        itemStatus: itemStatusSchema,
        observedQuantity: z.number().int().min(0).optional(),
        expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        functionTested: z.boolean().optional(),
        note: z.string().trim().max(1000).optional(),
      })).min(1),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const { assignment, team, departmentId } = await resolveAcceptedUtl(db, ctx.user.id, input.teamId, input.shiftUtlRosterId);
      await requireActiveMember(db, ctx.user.id, team.institutionId);
      await assertCurrentClinicalLicence(db, ctx.user.id);
      const [existingRequest] = await db.select({ id: iersUtlReadinessChecks.id, status: iersUtlReadinessChecks.status }).from(iersUtlReadinessChecks).where(and(eq(iersUtlReadinessChecks.checkedByUserId, ctx.user.id), eq(iersUtlReadinessChecks.idempotencyKey, input.clientRequestId))).limit(1);
      if (existingRequest) return { success: true, checkId: existingRequest.id, status: existingRequest.status, criticalGapCount: 0, nonCriticalGapCount: 0, duplicate: true };
      const [template] = await db.select().from(iersReadinessTemplates).where(and(eq(iersReadinessTemplates.id, input.templateId), eq(iersReadinessTemplates.institutionId, team.institutionId), eq(iersReadinessTemplates.status, "active"), lte(iersReadinessTemplates.effectiveFrom, team.shiftDate))).limit(1);
      if (!template) throw new TRPCError({ code: "BAD_REQUEST", message: "This readiness checklist is not an active approved template for the institution." });
      const templateItems = await db.select().from(iersReadinessTemplateItems).where(and(eq(iersReadinessTemplateItems.templateId, template.id), eq(iersReadinessTemplateItems.isActive, true))).orderBy(asc(iersReadinessTemplateItems.sortOrder), asc(iersReadinessTemplateItems.id));
      const itemMap = new Map(templateItems.map((item) => [item.id, item]));
      if (input.items.length !== itemMap.size || new Set(input.items.map((item) => item.templateItemId)).size !== input.items.length || input.items.some((item) => !itemMap.has(item.templateItemId))) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Complete every active checklist item exactly once before submitting." });
      }
      const definitions = templateItems.map((item) => ({ isCritical: item.isCritical }));
      const observations = templateItems.map((item) => ({ itemStatus: input.items.find((observation) => observation.templateItemId === item.id)?.itemStatus ?? "not_observed" }));
      const criticalGapCount = observations.filter((observation, index) => isCriticalReadinessGap(definitions[index], observation)).length;
      const nonCriticalGapCount = observations.filter((observation, index) => !definitions[index].isCritical && !["present_and_functional", "not_applicable"].includes(observation.itemStatus)).length;
      const status = deriveUtlReadinessStatus(definitions, observations);
      const existing = await db.select({ id: iersUtlReadinessChecks.id }).from(iersUtlReadinessChecks).where(and(eq(iersUtlReadinessChecks.teamId, input.teamId), eq(iersUtlReadinessChecks.checkedByUserId, ctx.user.id), ne(iersUtlReadinessChecks.status, "superseded")));
      if (existing.length > 0) await db.update(iersUtlReadinessChecks).set({ status: "superseded" }).where(eq(iersUtlReadinessChecks.id, existing[0].id));
      const insertedCheck = await db.insert(iersUtlReadinessChecks).values({ institutionId: team.institutionId, poleId: team.poleId, departmentId: departmentId, teamId: team.id, shiftUtlRosterId: assignment.shiftUtlRosterId ?? null, templateId: template.id, checkedByUserId: ctx.user.id, idempotencyKey: input.clientRequestId, status, attestation: input.attestation, generalNote: input.generalNote ?? null, checkedAt: new Date() });
      const checkId = Number(insertIdOf(insertedCheck));
      for (const item of input.items) {
        const definition = itemMap.get(item.templateItemId)!;
        await db.insert(iersUtlReadinessCheckItems).values({ checkId, templateItemId: item.templateItemId, itemStatus: item.itemStatus, observedQuantity: item.observedQuantity ?? null, expiryDate: item.expiryDate ? new Date(`${item.expiryDate}T00:00:00.000Z`) : null, functionTested: item.functionTested ?? null, note: item.note ?? null, isCriticalGap: isCriticalReadinessGap(definition, item) });
      }
      if (criticalGapCount > 0) await notifyErco(db, team.institutionId, departmentId, "Critical crash-cart readiness gap", `The UTL readiness check for the ${team.shiftType} shift on ${team.shiftDate} found ${criticalGapCount} critical gap(s). Confirm mitigation before the shift.`, checkId);
      return { success: true, checkId, status, criticalGapCount, nonCriticalGapCount };
    }),
  /**
   * Crash-cart gaps for a dated team, so the ERT can see what a ward is lacking (critical first), say they are bringing
   * it, and have the ward confirm receipt so it is no longer cited as missing. Visible to the team's accepted members
   * and, scoped, to department heads/ERCos (own departments), institution ERCo and platform admins.
   */
  gapsForTeam: protectedProcedure
    .input(z.object({ teamId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      try {
        const [team] = await db.select().from(iersShiftTeams).where(eq(iersShiftTeams.id, input.teamId)).limit(1);
        if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "Team not found." });
        const [member] = await db.select({ id: iersShiftRoleAssignments.id }).from(iersShiftRoleAssignments)
          .where(and(eq(iersShiftRoleAssignments.teamId, team.id), eq(iersShiftRoleAssignments.providerUserId, ctx.user.id), eq(iersShiftRoleAssignments.assignmentStatus, "accepted"))).limit(1);
        const access = member ? null : await getRotaAccess(db, ctx.user, team.institutionId);
        if (!member && !access) throw new TRPCError({ code: "FORBIDDEN", message: "Only this team's accepted members, the department's head or ERCo, the institution ERCo, or an administrator can see these gaps." });
        const rows = await db.select({
          checkItemId: iersUtlReadinessCheckItems.id, itemStatus: iersUtlReadinessCheckItems.itemStatus, isCritical: iersUtlReadinessCheckItems.isCriticalGap, note: iersUtlReadinessCheckItems.note,
          label: iersReadinessTemplateItems.itemLabel, departmentId: iersUtlReadinessChecks.departmentId, departmentName: facilityDepartments.departmentName, checkedByUserId: iersUtlReadinessChecks.checkedByUserId,
        }).from(iersUtlReadinessCheckItems)
          .innerJoin(iersUtlReadinessChecks, eq(iersUtlReadinessChecks.id, iersUtlReadinessCheckItems.checkId))
          .innerJoin(iersReadinessTemplateItems, eq(iersReadinessTemplateItems.id, iersUtlReadinessCheckItems.templateItemId))
          .leftJoin(facilityDepartments, eq(facilityDepartments.id, iersUtlReadinessChecks.departmentId))
          .where(and(eq(iersUtlReadinessChecks.teamId, team.id), ne(iersUtlReadinessChecks.status, "superseded"), ne(iersUtlReadinessCheckItems.itemStatus, "present_and_functional"), ne(iersUtlReadinessCheckItems.itemStatus, "not_applicable")));
        const scoped = access?.departmentIds ? rows.filter(r => access.departmentIds!.includes(r.departmentId)) : rows;
        const resupply = scoped.length ? await db.select().from(iersGapResupply).where(inArray(iersGapResupply.checkItemId, scoped.map(r => r.checkItemId))) : [];
        const userIds = [...new Set(resupply.flatMap(r => [r.bringingUserId, r.receivedByUserId]).filter((x): x is number => x != null))];
        const names = userIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)) : [];
        const nameOf = new Map(names.map(n => [n.id, n.name ?? "A colleague"]));
        const gaps = scoped.map(r => {
          const rs = resupply.find(x => x.checkItemId === r.checkItemId);
          return { ...r, state: rs ? rs.status : "open" as const, bringingBy: rs ? nameOf.get(rs.bringingUserId) ?? null : null, receivedBy: rs?.receivedByUserId ? nameOf.get(rs.receivedByUserId) ?? null : null, mine: rs?.bringingUserId === ctx.user.id };
        }).sort((a, b) => Number(b.isCritical) - Number(a.isCritical) || a.departmentName?.localeCompare(b.departmentName ?? "") || 0);
        return { gaps, openCritical: gaps.filter(g => g.isCritical && g.state !== "received").length };
      } catch (error) {
        if (isMissingTableError(error)) return { gaps: [], openCritical: 0 };
        throw error;
      }
    }),

  /** An accepted member of the team says they are bringing the missing item to the ward. */
  confirmBringing: protectedProcedure
    .input(z.object({ teamId: z.number().int().positive(), checkItemId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [member] = await db.select({ id: iersShiftRoleAssignments.id }).from(iersShiftRoleAssignments)
        .where(and(eq(iersShiftRoleAssignments.teamId, input.teamId), eq(iersShiftRoleAssignments.providerUserId, ctx.user.id), eq(iersShiftRoleAssignments.assignmentStatus, "accepted"))).limit(1);
      if (!member) throw new TRPCError({ code: "FORBIDDEN", message: "Only an accepted member of this team can say they are bringing an item." });
      const [item] = await db.select({ itemId: iersUtlReadinessCheckItems.id, departmentId: iersUtlReadinessChecks.departmentId, institutionId: iersUtlReadinessChecks.institutionId, checkedByUserId: iersUtlReadinessChecks.checkedByUserId, label: iersReadinessTemplateItems.itemLabel })
        .from(iersUtlReadinessCheckItems)
        .innerJoin(iersUtlReadinessChecks, eq(iersUtlReadinessChecks.id, iersUtlReadinessCheckItems.checkId))
        .innerJoin(iersReadinessTemplateItems, eq(iersReadinessTemplateItems.id, iersUtlReadinessCheckItems.templateItemId))
        .where(and(eq(iersUtlReadinessCheckItems.id, input.checkItemId), eq(iersUtlReadinessChecks.teamId, input.teamId))).limit(1);
      if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "That gap does not belong to this team." });
      const [existing] = await db.select().from(iersGapResupply).where(eq(iersGapResupply.checkItemId, item.itemId)).limit(1);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: existing.status === "received" ? "This item was already received." : "Someone is already bringing this item." });
      await db.insert(iersGapResupply).values({ institutionId: item.institutionId, departmentId: item.departmentId, teamId: input.teamId, checkItemId: item.itemId, bringingUserId: ctx.user.id });
      await db.insert(inAppNotifications).values({ userId: item.checkedByUserId, type: "iers_utl_readiness_gap", title: "Help is bringing a missing item", body: `${item.label} is on its way to your unit. Please confirm when it arrives.`, relatedId: item.itemId, actionUrl: "/home" });
      return { success: true };
    }),

  /** Someone on the ward confirms the item arrived, so it is no longer cited as missing. The bringer cannot confirm their own delivery. */
  confirmReceived: protectedProcedure
    .input(z.object({ checkItemId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [row] = await db.select().from(iersGapResupply).where(eq(iersGapResupply.checkItemId, input.checkItemId)).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Nobody has said they are bringing this item yet." });
      if (row.status === "received") return { success: true };
      if (row.bringingUserId === ctx.user.id) throw new TRPCError({ code: "FORBIDDEN", message: "Someone on the ward must confirm receipt, not the person who brought it." });
      const [onWard] = await db.select({ id: institutionalStaffMembers.id }).from(institutionalStaffMembers)
        .where(and(eq(institutionalStaffMembers.userId, ctx.user.id), eq(institutionalStaffMembers.institutionalAccountId, row.institutionId), eq(institutionalStaffMembers.facilityDepartmentId, row.departmentId))).limit(1);
      if (!onWard) throw new TRPCError({ code: "FORBIDDEN", message: "Only staff of the ward that was lacking the item can confirm receipt." });
      await db.update(iersGapResupply).set({ status: "received", receivedByUserId: ctx.user.id, receivedAt: new Date() }).where(eq(iersGapResupply.id, row.id));
      return { success: true };
    }),
});
