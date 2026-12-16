import { insertIdOf } from "../lib/insert-id";
import { z } from "zod";
import { SHIFT_NOT_STARTED_MESSAGE, SHIFT_READINESS_CHECKS, isKnownShiftReadinessCheck, shiftHasStarted } from "../../shared/shift-readiness";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gte, inArray, isNotNull, lte, or, isNull } from "drizzle-orm";
import { getDb } from "../db";
import { buildDebriefActions, computeResponseTiming, earliestDate, formatDebriefEvidence, IERMS_RESPONSE_TARGET_SECONDS, namedDebriefOwners, structuredDebriefSchema } from "../lib/iers-debrief";
import {
  ACTIVATION_STATUSES_EXCLUDED_FROM_TRENDS,
  buildResponseTrends,
  classifyDrillSchedule,
  DRILL_CADENCES,
  DRILL_SCENARIOS,
  type DrillCadence,
  type DrillScenario,
  matchDepartmentId,
  nextDrillDueAt,
  type ResponseSample,
  scheduledDrillTitle,
  trendWindowStart,
} from "../lib/iers-drill-programme";
import { protectedProcedure, router } from "../_core/trpc";
import {
  inAppNotifications,
  institutionMemberships,
  institutionDepartmentHeads,
  institutionalStaffMembers,
  iersActivationEvents,
  iersActivationResponders,
  iersActivationTimeline,
  users,
  iersActivationResources,
  iersActivationArrivals,
  iersActivationTeamSnapshots,
  iersShiftTeams,
  iersShiftRoleAssignments,
  iersUtlReadinessChecks,
  iersUtlReadinessCheckItems,
  iersReadinessTemplateItems,
  iersEvidenceRecords,
  iersActionItems,
  iersDrills,
  iersDrillParticipants,
  iersDrillSchedules,
  iersImplementationMilestones,
  institutionalAccounts,
  institutionalAccountAdmins,
  institutionalProducts,
  institutionProductRoles,
  shiftUtlRosters,
  facilityPoles,
  facilityDepartments,
} from "../../drizzle/schema";
import { defaultDueDate, withDueState } from "../lib/facility-actions";
import { assertInstitutionAccess } from "../lib/institution-access";
import { assertInstitutionScope, departmentNamesForScope } from "../lib/institution-scope";
import { departmentLabelsMatch } from "../../shared/clinical-departments";
import { assertIersActivationContinuity, assertInstitutionProductCapability } from "../lib/institution-entitlements";
import { assertInstitutionProductRole, type InstitutionalProductRoleKey } from "../lib/institution-product-roles";
import { isMissingTableError } from "../lib/is-missing-db-table";
import { canAdvanceIersActivation } from "../lib/iers-state";
import {
  evaluateProviderDutyAuthorization,
  type ProviderDutyAuthorizationInput,
} from "../lib/iers-provider-duty-authorization";
import { buildIersEvidenceScorecard } from "../lib/iers-criteria";
import { evaluateIersPilotReadiness } from "../lib/iers-pilot-readiness";
import { assertInstitutionProcedureAccess } from "../lib/institution-capabilities";
import { classifyShiftInterval } from "../lib/iers-shift-current";
import { createActivationQrNonce, createActivationQrToken, parseActivationQrToken } from "../lib/iers-activation-qr";
import { ensurePublishedTeamForLegacyUtlRoster } from "../services/iers-utl-sync.service";
import { summarizeRoleAnswers } from "../lib/iers-role-answers";
import { assertCurrentClinicalLicence } from "../lib/professional-credential-safety";
import { dispatchIersActivationClosurePush, dispatchIersActivationPush } from "./iers-notifications";

type DbClient = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type ActivationStatus =
  | "draft"
  | "triggered"
  | "notifying"
  | "acknowledged"
  | "responding"
  | "at_scene"
  | "stabilized"
  | "recovered"
  | "debrief_pending"
  | "closed"
  | "cancelled"
  | "false_alarm"
  | "downtime_pending_sync"
  | "failed_escalation";

type ResponsibilityRole =
  | "executive"
  | "erc_chair"
  | "erc_member"
  | "er_coordinator"
  | "unit_team_leader"
  | "ert_leader"
  | "ert_responder"
  | "general_staff";

const LEAD_ROLES: ResponsibilityRole[] = ["ert_leader", "unit_team_leader", "er_coordinator", "erc_chair"];
const RESPONDER_ROLES: ResponsibilityRole[] = ["ert_leader", "ert_responder", "unit_team_leader", "er_coordinator", "erc_member"];
const IERS_PROVIDER_ROLES: InstitutionalProductRoleKey[] = ["iers_coordinator", "iers_responder", "iers_reviewer", "iers_governance", "iers_viewer"];

function assertProviderDutyDecision(input: ProviderDutyAuthorizationInput) {
  const decision = evaluateProviderDutyAuthorization(input);
  if (!decision.allowed) {
    throw new TRPCError({ code: decision.code, message: decision.reason });
  }
}

async function getMembership(db: DbClient, userId: number, institutionId: number) {
  const [membership] = await db
    .select()
    .from(institutionMemberships)
    .where(and(
      eq(institutionMemberships.institutionalAccountId, institutionId),
      eq(institutionMemberships.userId, userId),
      eq(institutionMemberships.membershipStatus, "active"),
    ))
    .limit(1);
  return membership ?? null;
}

async function assertProviderCanOperate(db: DbClient, user: { id: number; role?: string | null; email?: string | null }, institutionId: number) {
  const membership = await getMembership(db, user.id, institutionId);
  if (!membership && user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "You are not an active provider member of this institution." });
  }
  await assertInstitutionProductRole(db, user as any, institutionId, "iers", IERS_PROVIDER_ROLES);
  return membership;
}

async function hasInstitutionAdminAccess(db: DbClient, user: { id: number; role?: string | null; email?: string | null }, institutionId: number) {
  try {
    await assertInstitutionAccess(db, user as any, institutionId);
    return true;
  } catch (error) {
    if (error instanceof TRPCError && error.code === "FORBIDDEN") return false;
    throw error;
  }
}

async function assertActivationEventOperator(
  db: DbClient,
  user: { id: number; role?: string | null; email?: string | null },
  institutionId: number,
  activationEventId: number,
) {
  const [event] = await db.select().from(iersActivationEvents).where(and(
    eq(iersActivationEvents.id, activationEventId),
    eq(iersActivationEvents.institutionalAccountId, institutionId),
  )).limit(1);
  if (!event) throw new TRPCError({ code: "NOT_FOUND", message: "Activation not found." });
  const isInstitutionAdmin = await hasInstitutionAdminAccess(db, user, institutionId);
  if (isInstitutionAdmin && event.activatedByUserId === user.id) return event;

  const [responder] = await db.select({ responsibilityRole: iersActivationResponders.responsibilityRole }).from(iersActivationResponders).where(and(
    eq(iersActivationResponders.activationEventId, activationEventId),
    eq(iersActivationResponders.institutionalAccountId, institutionId),
    eq(iersActivationResponders.userId, user.id),
  )).limit(1);
  const [snapshot] = await db.select({ roleScope: iersActivationTeamSnapshots.roleScope }).from(iersActivationTeamSnapshots).where(and(
    eq(iersActivationTeamSnapshots.activationEventId, activationEventId),
    eq(iersActivationTeamSnapshots.providerUserId, user.id),
  )).orderBy(desc(iersActivationTeamSnapshots.id)).limit(1);
  const assignedLead = Boolean(responder && LEAD_ROLES.includes(responder.responsibilityRole as ResponsibilityRole))
    || Boolean(snapshot && ["ertl", "utl", "erc", "lead"].includes(snapshot.roleScope ?? ""));
  if (!assignedLead) throw new TRPCError({ code: "FORBIDDEN", message: "You are not assigned as a lead to this activation." });
  return event;
}

/** Action owners must be active members of the institution, so an action can't go to an outsider. */
async function assertActionOwnersAreMembers(db: DbClient, institutionId: number, userIds: number[]) {
  const ids = Array.from(new Set(userIds));
  if (!ids.length) return;
  const rows = await db
    .select({ userId: institutionMemberships.userId })
    .from(institutionMemberships)
    .where(and(
      eq(institutionMemberships.institutionalAccountId, institutionId),
      eq(institutionMemberships.membershipStatus, "active"),
      inArray(institutionMemberships.userId, ids),
    ));
  const found = new Set(rows.map((row) => row.userId));
  if (ids.some((id) => !found.has(id))) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Action owners must be active members of this institution." });
  }
}

/** Tells each owner, other than the person who assigned it, that an action is theirs. */
async function notifyActionOwners(
  db: DbClient,
  institutionId: number,
  actorUserId: number,
  actions: Array<{ ownerUserId: number; title: string; dueDate: Date | null }>,
) {
  const rows = actions
    .filter((action) => action.ownerUserId !== actorUserId)
    .map((action) => ({
      userId: action.ownerUserId,
      type: "iers_action_assigned",
      domain: "institutional",
      severity: "normal",
      requiresAction: true,
      institutionId,
      dueAt: action.dueDate,
      title: `Action assigned to you: ${action.title}`.slice(0, 256),
      body: `You own this IERS action${action.dueDate ? `, due ${action.dueDate.toISOString().slice(0, 10)}` : ""}. Open My Shift to start it or mark it blocked.`,
      actionUrl: "/my-shift",
    }));
  if (!rows.length) return;
  try {
    await db.insert(inAppNotifications).values(rows);
  } catch (error) {
    // A failed notification must not undo the debrief or the reassignment.
    console.warn("[IERS] Could not notify action owners", error);
  }
}

async function assertInstitutionOrMember(
  db: DbClient,
  user: { id: number; role?: string | null; email?: string | null },
  institutionId: number,
) {
  try {
    await assertInstitutionAccess(db, user as any, institutionId);
    return { kind: "institution_admin" as const, membership: null };
  } catch (error) {
    const code = error instanceof TRPCError
      ? error.code
      : error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : undefined;
    if (code !== "FORBIDDEN") throw error;
    const membership = await assertProviderCanOperate(db, user, institutionId);
    return { kind: "provider" as const, membership };
  }
}

/** Departments where the person is the accepted Head, or the accepted Deputy while the Head's appointment is live. */
async function leadDepartmentIds(db: DbClient, userId: number, institutionId: number): Promise<number[]> {
  const rows = await db
    .select({ departmentId: institutionDepartmentHeads.departmentId, userId: institutionDepartmentHeads.userId, status: institutionDepartmentHeads.assignmentStatus, deputyUserId: institutionDepartmentHeads.deputyUserId, deputyStatus: institutionDepartmentHeads.deputyAssignmentStatus })
    .from(institutionDepartmentHeads)
    .where(and(
      eq(institutionDepartmentHeads.institutionalAccountId, institutionId),
      or(eq(institutionDepartmentHeads.userId, userId), eq(institutionDepartmentHeads.deputyUserId, userId)),
    ));
  const ids = rows
    .filter(row => (row.userId === userId && row.status === "active") || (row.deputyUserId === userId && row.deputyStatus === "active" && (row.status === "active" || row.status === "pending_acceptance")))
    .map(row => row.departmentId);
  if (!ids.length || !(await getMembership(db, userId, institutionId))) return [];
  return Array.from(new Set(ids));
}

/**
 * Who may read the drill programme. Admins and IERS members read it all; a Departmental Head or Deputy without an IERS
 * role reads their own departments only (departmentIds set).
 */
async function resolveDrillReader(db: DbClient, user: { id: number; role?: string | null; email?: string | null }, institutionId: number): Promise<{ departmentIds: number[] | null }> {
  try {
    await assertInstitutionOrMember(db, user, institutionId);
    return { departmentIds: null };
  } catch (error) {
    if (!(error instanceof TRPCError) || error.code !== "FORBIDDEN") throw error;
    const departmentIds = await leadDepartmentIds(db, user.id, institutionId);
    if (!departmentIds.length) throw error;
    return { departmentIds };
  }
}

/**
 * Drill programme: institution admins and IERS leaders manage drills and schedules anywhere. A Departmental Head or
 * Deputy manages them for their own department through the head appointment itself, without an extra IERS role.
 */
async function assertDrillLeader(db: DbClient, user: { id: number; role?: string | null; email?: string | null }, institutionId: number, action: string, departmentId?: number | null) {
  await assertInstitutionProductCapability(db, institutionId, "iers", "iers.drills.operate");
  if (departmentId && !(await hasInstitutionAdminAccess(db, user, institutionId)) && (await leadDepartmentIds(db, user.id, institutionId)).includes(departmentId)) {
    return { kind: "department_lead" as const, membership: null };
  }
  let access: Awaited<ReturnType<typeof assertInstitutionOrMember>>;
  try {
    access = await assertInstitutionOrMember(db, user, institutionId);
  } catch (error) {
    if (error instanceof TRPCError && error.code === "FORBIDDEN") {
      throw new TRPCError({ code: "FORBIDDEN", message: `Only an institution leader, or the Departmental Head or Deputy for this unit, can ${action}.` });
    }
    throw error;
  }
  if (access.kind === "provider" && !LEAD_ROLES.includes(access.membership?.responsibilityRole as ResponsibilityRole)) {
    throw new TRPCError({ code: "FORBIDDEN", message: `Only an institution leader, or the Departmental Head or Deputy for this unit, can ${action}.` });
  }
  return access;
}

async function getInstitutionDepartment(db: DbClient, institutionId: number, departmentId: number) {
  const [department] = await db
    .select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName, isActive: facilityDepartments.isActive })
    .from(facilityDepartments)
    .where(and(eq(facilityDepartments.id, departmentId), eq(facilityDepartments.institutionId, institutionId)))
    .limit(1);
  if (!department) throw new TRPCError({ code: "NOT_FOUND", message: "That unit is not one of this institution's departments." });
  return department;
}

/**
 * Drill programme: give an active schedule its next planned drill, unless it
 * already has an open one. `previousDueAt` is the due date of the drill that
 * just finished; null means "start now" (a new or resumed schedule).
 */
async function openNextScheduledDrill(
  db: DbClient,
  scheduleId: number,
  previousDueAt: Date | null,
  actorUserId: number,
  now: Date = new Date(),
  firstDueAt?: Date,
) {
  const [schedule] = await db.select().from(iersDrillSchedules).where(eq(iersDrillSchedules.id, scheduleId)).limit(1);
  if (!schedule || !schedule.isActive) return null;
  const [open] = await db
    .select({ id: iersDrills.id })
    .from(iersDrills)
    .where(and(eq(iersDrills.scheduleId, schedule.id), inArray(iersDrills.status, ["planned", "in_progress"])))
    .limit(1);
  if (open) return null;
  const [department] = await db
    .select({ departmentName: facilityDepartments.departmentName })
    .from(facilityDepartments)
    .where(eq(facilityDepartments.id, schedule.facilityDepartmentId))
    .limit(1);
  const scheduledAt = firstDueAt
    ?? (previousDueAt ? nextDrillDueAt(previousDueAt, schedule.cadence as DrillCadence, now) : now);
  const result = await db.insert(iersDrills).values({
    institutionId: schedule.institutionId,
    title: scheduledDrillTitle(department?.departmentName ?? "Unit", schedule.scenarioType as DrillScenario),
    scenarioType: schedule.scenarioType,
    isSimulation: true,
    simulationLabel: "NOT A REAL EMERGENCY",
    simulationAcknowledgedAt: now,
    noPatientIdentifiersAcknowledged: true,
    noPatientIdentifiersAcknowledgedAt: now,
    scheduledAt,
    targetResponseSeconds: schedule.targetResponseSeconds,
    facilitatorUserId: schedule.ownerUserId,
    createdByUserId: actorUserId,
    scheduleId: schedule.id,
    facilityDepartmentId: schedule.facilityDepartmentId,
  });
  return { drillId: insertIdOf(result), scheduledAt };
}

async function appendTimeline(
  db: DbClient,
  input: {
    activationEventId: number;
    institutionalAccountId: number;
    actorUserId: number | null;
    eventType: string;
    fromStatus?: string | null;
    toStatus?: string | null;
    note?: string | null;
    metadata?: Record<string, unknown>;
  },
) {
  await db.insert(iersActivationTimeline).values({
    activationEventId: input.activationEventId,
    institutionalAccountId: input.institutionalAccountId,
    actorUserId: input.actorUserId,
    eventType: input.eventType,
    fromStatus: input.fromStatus ?? null,
    toStatus: input.toStatus ?? null,
    note: input.note ?? null,
    metadata: input.metadata ? JSON.stringify(input.metadata) : null,
  });
}

type ActivationTeamContext = {
  team: typeof iersShiftTeams.$inferSelect;
  assignments: Array<typeof iersShiftRoleAssignments.$inferSelect>;
};

async function repairCurrentTeamFromLegacyRosters(db: DbClient, team: typeof iersShiftTeams.$inferSelect, actorUserId: number) {
  const rosters = await db.select().from(shiftUtlRosters).where(and(
    eq(shiftUtlRosters.institutionId, team.institutionId),
    eq(shiftUtlRosters.poleId, team.poleId),
    eq(shiftUtlRosters.shiftDate, team.shiftDate),
    eq(shiftUtlRosters.shiftType, team.shiftType),
    eq(shiftUtlRosters.shiftStartTime, team.shiftStartTime),
    eq(shiftUtlRosters.shiftEndTime, team.shiftEndTime),
    eq(shiftUtlRosters.shiftEndDayOffset, team.shiftEndDayOffset),
    eq(shiftUtlRosters.status, "active"),
    inArray(shiftUtlRosters.assignmentStatus, ["pending_acceptance", "active"]),
  )).orderBy(asc(shiftUtlRosters.id));
  for (const roster of rosters) {
    await ensurePublishedTeamForLegacyUtlRoster(db, { roster, actorUserId });
  }
}

async function loadCurrentTeamForProvider(db: DbClient, userId: number, institutionId: number, explicitTeamId?: number, allowInstitutionAdmin = false): Promise<ActivationTeamContext> {
  if (explicitTeamId) {
    const [team] = await db.select().from(iersShiftTeams).where(and(
      eq(iersShiftTeams.id, explicitTeamId),
      eq(iersShiftTeams.institutionId, institutionId),
      inArray(iersShiftTeams.status, ["published", "active"]),
    )).limit(1);
    if (!team) throw new TRPCError({ code: "NOT_FOUND", message: "The selected ERT team is not available." });
    if (!allowInstitutionAdmin) {
      const staffRows = await db.select({ poleId: facilityDepartments.poleId }).from(institutionalStaffMembers)
        .innerJoin(facilityDepartments, eq(institutionalStaffMembers.facilityDepartmentId, facilityDepartments.id))
        .where(and(eq(institutionalStaffMembers.institutionalAccountId, institutionId), eq(institutionalStaffMembers.userId, userId), isNull(institutionalStaffMembers.removedAt), eq(facilityDepartments.isActive, true)));
      if (!staffRows.some((row) => row.poleId === team.poleId)) throw new TRPCError({ code: "FORBIDDEN", message: "The selected ERT is outside your active facility pole scope." });
    }
    if (classifyShiftInterval(team, new Date(), "Africa/Nairobi") !== "current") {
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Activate only the ERT currently on duty. Open My Shift to select the active team." });
    }
    await repairCurrentTeamFromLegacyRosters(db, team, userId);
    const [refreshedTeam] = await db.select().from(iersShiftTeams).where(eq(iersShiftTeams.id, team.id)).limit(1);
    const assignments = await db.select().from(iersShiftRoleAssignments).where(and(
      eq(iersShiftRoleAssignments.teamId, team.id),
      inArray(iersShiftRoleAssignments.assignmentStatus, ["pending_acceptance", "accepted"]),
    ));
    return { team: refreshedTeam ?? team, assignments };
  }

  const staffRows = await db.select({ poleId: facilityDepartments.poleId }).from(institutionalStaffMembers)
    .innerJoin(facilityDepartments, eq(institutionalStaffMembers.facilityDepartmentId, facilityDepartments.id))
    .where(and(
      eq(institutionalStaffMembers.institutionalAccountId, institutionId),
      eq(institutionalStaffMembers.userId, userId),
      isNull(institutionalStaffMembers.removedAt),
      eq(facilityDepartments.isActive, true),
    ));
  const poleIds = [...new Set(staffRows.flatMap((row) => row.poleId == null ? [] : [row.poleId]))];
  if (poleIds.length === 0) throw new TRPCError({ code: "FORBIDDEN", message: "An active linked facility department and pole are required to activate the current ERT." });
  const windowStart = new Date();
  windowStart.setDate(windowStart.getDate() - 1);
  const windowEnd = new Date();
  windowEnd.setDate(windowEnd.getDate() + 1);
  const teams = await db.select().from(iersShiftTeams).where(and(
    eq(iersShiftTeams.institutionId, institutionId),
    inArray(iersShiftTeams.poleId, poleIds),
    gte(iersShiftTeams.shiftDate, windowStart),
    lte(iersShiftTeams.shiftDate, windowEnd),
    inArray(iersShiftTeams.status, ["published", "active"]),
  ));
  const currentTeams = teams.filter((team) => classifyShiftInterval(team, new Date(), "Africa/Nairobi") === "current");
  if (currentTeams.length !== 1) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: currentTeams.length === 0 ? "No published ERT is currently on duty for your pole." : "More than one ERT is currently on duty for your scope. Select the exact team before activating." });
  }
  const team = currentTeams[0];
  await repairCurrentTeamFromLegacyRosters(db, team, userId);
  const [refreshedTeam] = await db.select().from(iersShiftTeams).where(eq(iersShiftTeams.id, team.id)).limit(1);
  const assignments = await db.select().from(iersShiftRoleAssignments).where(and(
    eq(iersShiftRoleAssignments.teamId, team.id),
    inArray(iersShiftRoleAssignments.assignmentStatus, ["pending_acceptance", "accepted"]),
  ));
  return { team: refreshedTeam ?? team, assignments };
}

async function createActivationTeamSnapshot(db: DbClient, input: { activationEventId: number; team: typeof iersShiftTeams.$inferSelect; assignments: Array<typeof iersShiftRoleAssignments.$inferSelect> }) {
  const providerIds = [...new Set(input.assignments.map((assignment) => assignment.providerUserId))];
  const memberships = providerIds.length === 0 ? [] : await db.select({ id: institutionMemberships.id, userId: institutionMemberships.userId }).from(institutionMemberships).where(and(
    eq(institutionMemberships.institutionalAccountId, input.team.institutionId),
    eq(institutionMemberships.membershipStatus, "active"),
    inArray(institutionMemberships.userId, providerIds),
  ));
  const activeProviderIds = new Set(memberships.map((membership) => membership.userId));
  const responderByUser = new Map<number, { membershipId: number | null; responsibilityRole: "ert_leader" | "unit_team_leader" | "ert_responder"; priority: number }>();
  const snapshotKeys = new Set<string>();
  let snapshotCount = 0;
  const orderedAssignments = [...input.assignments].sort((left, right) => {
    const acceptedFirst = Number(right.assignmentStatus === "accepted") - Number(left.assignmentStatus === "accepted");
    return acceptedFirst || right.id - left.id;
  });
  for (const assignment of orderedAssignments) {
    if (!activeProviderIds.has(assignment.providerUserId) || assignment.departmentId == null) continue;
    const snapshotKey = `${assignment.providerUserId}:${assignment.roleKey}`;
    if (snapshotKeys.has(snapshotKey)) continue;
    snapshotKeys.add(snapshotKey);
    await db.insert(iersActivationTeamSnapshots).values({
      activationEventId: input.activationEventId,
      teamId: input.team.id,
      teamVersion: input.team.teamVersion,
      institutionId: input.team.institutionId,
      poleId: input.team.poleId,
      departmentId: assignment.departmentId,
      providerUserId: assignment.providerUserId,
      roleScope: assignment.roleScope,
      roleKey: assignment.roleKey,
      assignmentStatus: assignment.assignmentStatus,
    });
    snapshotCount += 1;
    const role = assignment.roleScope === "ertl" ? { responsibilityRole: "ert_leader" as const, priority: 3 } : assignment.roleScope === "utl" ? { responsibilityRole: "unit_team_leader" as const, priority: 2 } : { responsibilityRole: "ert_responder" as const, priority: 1 };
    const existing = responderByUser.get(assignment.providerUserId);
    if (!existing || role.priority > existing.priority) responderByUser.set(assignment.providerUserId, { membershipId: memberships.find((membership) => membership.userId === assignment.providerUserId)?.id ?? null, ...role });
  }
  return { activeProviderIds, responderByUser, snapshotCount };
}

async function seedActivationResources(db: DbClient, input: { activationEventId: number; institutionId: number; teamId: number; manual: Array<{ label: string; quantity: number }>; }) {
  const needs = new Map<string, { label: string; quantity: number; sourceType: "readiness_gap" | "manual"; sourceReadinessItemId?: number; note?: string }>();
  for (const item of input.manual) {
    const label = item.label.trim();
    if (!label) continue;
    needs.set(label.toLowerCase(), { label, quantity: item.quantity, sourceType: "manual" });
  }
  const [latestCheck] = await db.select().from(iersUtlReadinessChecks).where(and(
    eq(iersUtlReadinessChecks.teamId, input.teamId),
    inArray(iersUtlReadinessChecks.status, ["ready", "ready_with_gaps", "not_ready"]),
  )).orderBy(desc(iersUtlReadinessChecks.checkedAt)).limit(1);
  if (latestCheck) {
    const gaps = await db.select({ item: iersUtlReadinessCheckItems, templateItem: iersReadinessTemplateItems }).from(iersUtlReadinessCheckItems)
      .innerJoin(iersReadinessTemplateItems, eq(iersReadinessTemplateItems.id, iersUtlReadinessCheckItems.templateItemId))
      .where(and(eq(iersUtlReadinessCheckItems.checkId, latestCheck.id), eq(iersUtlReadinessCheckItems.isCriticalGap, true)));
    for (const gap of gaps) {
      const key = gap.templateItem.itemLabel.toLowerCase();
      const quantity = gap.item.itemStatus === "insufficient_quantity" && gap.templateItem.expectedQuantity != null
        ? Math.max(1, gap.templateItem.expectedQuantity - (gap.item.observedQuantity ?? 0))
        : 1;
      const existingNeed = needs.get(key);
      needs.set(key, {
        label: gap.templateItem.itemLabel,
        quantity: Math.max(existingNeed?.quantity ?? 1, quantity),
        sourceType: "readiness_gap",
        sourceReadinessItemId: gap.item.id,
        note: `Critical readiness gap: ${gap.item.itemStatus.replaceAll("_", " ")}. Checked ${latestCheck.checkedAt.toISOString()}.`,
      });
    }
  }
  for (const need of needs.values()) {
    await db.insert(iersActivationResources).values({
      activationEventId: input.activationEventId,
      institutionId: input.institutionId,
      label: need.label,
      quantity: need.quantity,
      sourceType: need.sourceType,
      sourceReadinessItemId: need.sourceReadinessItemId ?? null,
      status: "needed",
      note: need.note ?? null,
    });
  }
  return [...needs.values()];
}

async function recordArrivalIfMissing(db: DbClient, input: { activationEventId: number; institutionId: number; teamId: number | null; roleSnapshotId?: number | null; providerUserId: number; roleKey?: string | null; arrivalType: "self" | "witnessed" | "qr_scan"; recordedByUserId: number; note?: string | null }) {
  const [existing] = await db.select({ id: iersActivationArrivals.id }).from(iersActivationArrivals).where(and(
    eq(iersActivationArrivals.activationEventId, input.activationEventId),
    eq(iersActivationArrivals.providerUserId, input.providerUserId),
    eq(iersActivationArrivals.arrivalType, input.arrivalType),
  )).limit(1);
  if (existing) return existing.id;
  const inserted = await db.insert(iersActivationArrivals).values({
    activationEventId: input.activationEventId,
    institutionId: input.institutionId,
    teamId: input.teamId,
    roleSnapshotId: input.roleSnapshotId ?? null,
    providerUserId: input.providerUserId,
    roleKey: input.roleKey ?? null,
    arrivalType: input.arrivalType,
    recordedByUserId: input.recordedByUserId,
    note: input.note ?? null,
  });
  return Number(insertIdOf(inserted));
}

async function assertActivationActor(db: DbClient, user: { id: number; role?: string | null; email?: string | null }, institutionId: number, teamId?: number) {
  try {
    await assertInstitutionAccess(db, user as any, institutionId);
    return { kind: "institution_admin" as const, membership: null };
  } catch (error) {
    const code = error instanceof TRPCError ? error.code : error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : undefined;
    if (code !== "FORBIDDEN") throw error;
    const [membership] = await db.select().from(institutionMemberships).where(and(
      eq(institutionMemberships.institutionalAccountId, institutionId),
      eq(institutionMemberships.userId, user.id),
      eq(institutionMemberships.membershipStatus, "active"),
    )).limit(1);
    if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "An active institutional membership is required to activate the ERT." });
    if (!teamId) {
      await assertInstitutionProductRole(db, user as any, institutionId, "iers", IERS_PROVIDER_ROLES);
      return { kind: "provider" as const, membership };
    }
    const [staff] = await db.select({ id: institutionalStaffMembers.id }).from(institutionalStaffMembers).where(and(
      eq(institutionalStaffMembers.institutionalAccountId, institutionId),
      eq(institutionalStaffMembers.userId, user.id),
      isNull(institutionalStaffMembers.removedAt),
    )).limit(1);
    if (!staff) throw new TRPCError({ code: "FORBIDDEN", message: "An active linked institutional provider record is required to activate the current ERT." });
    return { kind: "provider" as const, membership };
  }
}

const activationInput = z.object({
  institutionId: z.number().int().positive(),
  teamId: z.number().int().positive().optional(),
  activationType: z.enum(["code_blue", "code_yellow", "neonatal", "sepsis", "anaphylaxis", "trauma", "other"]),
  location: z.string().trim().min(2).max(255),
  bedNumber: z.string().trim().max(64).optional(),
  department: z.string().trim().max(255).optional(),
  priority: z.enum(["critical", "high", "routine"]).default("critical"),
  resourceNeeds: z.array(z.object({ label: z.string().trim().min(1).max(255), quantity: z.number().int().min(1).max(99).default(1) })).max(30).default([]),
  notes: z.string().trim().max(2000).optional(),
});

export const iersRouter = router({
  /** Provider or institution operator: trigger a durable emergency activation. */
  triggerActivation: protectedProcedure
    .input(activationInput)
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const continuityDecision = await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.activation.operate");
      assertIersActivationContinuity(continuityDecision);
      const access = await assertActivationActor(db, ctx.user, input.institutionId, input.teamId);
      if (access.kind === "institution_admin" && !input.teamId) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Select the currently published ERT team before triggering an IERS activation. Untargeted institution-wide escalation is disabled.",
        });
      }
      if (access.kind === "provider") {
        await assertCurrentClinicalLicence(db, ctx.user.id);
      }
      const teamContext = input.teamId || access.kind === "provider"
        ? await loadCurrentTeamForProvider(db, ctx.user.id, input.institutionId, input.teamId, access.kind === "institution_admin")
        : null;
      const duplicateCutoff = new Date(Date.now() - 10 * 60 * 1000);
      const duplicateConditions = [
        eq(iersActivationEvents.institutionalAccountId, input.institutionId),
        inArray(iersActivationEvents.status, ["notifying", "acknowledged", "responding", "at_scene", "stabilized", "recovered", "debrief_pending"]),
        eq(iersActivationEvents.location, input.location),
        gte(iersActivationEvents.triggeredAt, duplicateCutoff),
        input.bedNumber ? eq(iersActivationEvents.bedNumber, input.bedNumber) : isNull(iersActivationEvents.bedNumber),
      ];
      const [duplicateActivation] = await db.select({ id: iersActivationEvents.id }).from(iersActivationEvents).where(and(...duplicateConditions)).orderBy(desc(iersActivationEvents.triggeredAt)).limit(1);
      if (duplicateActivation) throw new TRPCError({ code: "CONFLICT", message: `An active activation already exists for this location (case #${duplicateActivation.id}). Open that case instead of creating another.` });

      const activationCorrelationNonce = createActivationQrNonce();
      await db.insert(iersActivationEvents).values({
        institutionalAccountId: input.institutionId,
        activatedByUserId: ctx.user.id,
        teamId: teamContext?.team.id ?? null,
        teamVersion: teamContext?.team.teamVersion ?? null,
        poleId: teamContext?.team.poleId ?? null,
        activationType: input.activationType,
        priority: input.priority,
        location: input.location,
        bedNumber: input.bedNumber || null,
        department: input.department || null,
        source: access.kind === "institution_admin"
          ? "institution_admin"
          : access.membership?.responsibilityRole === "ert_leader"
            ? "ert_leader"
            : access.membership?.responsibilityRole === "unit_team_leader"
              ? "unit_team_leader"
              : "provider",
        status: "notifying",
        caseQrNonce: activationCorrelationNonce,
        notes: input.notes || null,
      });
      const [createdActivation] = await db
        .select({ id: iersActivationEvents.id })
        .from(iersActivationEvents)
        .where(eq(iersActivationEvents.caseQrNonce, activationCorrelationNonce))
        .limit(1);
      const activationEventId = createdActivation?.id;
      if (!activationEventId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Activation could not be created." });
      // This nonce only correlates the insert. It must not remain in caseQrNonce,
      // which is reserved for the real case QR generated by the first responder.
      await db.update(iersActivationEvents)
        .set({ caseQrNonce: null, updatedAt: new Date() })
        .where(and(
          eq(iersActivationEvents.id, activationEventId),
          eq(iersActivationEvents.caseQrNonce, activationCorrelationNonce),
          isNull(iersActivationEvents.caseQrGeneratedByUserId),
        ));

      const snapshot = teamContext
        ? await createActivationTeamSnapshot(db, { activationEventId, team: teamContext.team, assignments: teamContext.assignments })
        : null;
      if (teamContext) {
        await seedActivationResources(db, { activationEventId, institutionId: input.institutionId, teamId: teamContext.team.id, manual: input.resourceNeeds });
      } else {
        for (const need of input.resourceNeeds) {
          await db.insert(iersActivationResources).values({ activationEventId, institutionId: input.institutionId, label: need.label, quantity: need.quantity, sourceType: "manual", status: "needed" });
        }
      }

      await appendTimeline(db, {
        activationEventId,
        institutionalAccountId: input.institutionId,
        actorUserId: ctx.user.id,
        eventType: "activation_triggered",
        fromStatus: "draft",
        toStatus: "notifying",
        note: input.notes || null,
        metadata: { activationType: input.activationType, location: input.location, bedNumber: input.bedNumber ?? null, teamId: teamContext?.team.id ?? null },
      });

      const scopedResponders = snapshot ? [...snapshot.responderByUser.entries()] : [];
      const responders = teamContext
        ? scopedResponders.map(([userId, responder]) => ({ membershipId: responder.membershipId, userId, responsibilityRole: responder.responsibilityRole }))
        : await db.select({ membershipId: institutionMemberships.id, userId: institutionMemberships.userId, responsibilityRole: institutionMemberships.responsibilityRole }).from(institutionMemberships).where(and(
          eq(institutionMemberships.institutionalAccountId, input.institutionId),
          eq(institutionMemberships.membershipStatus, "active"),
          inArray(institutionMemberships.responsibilityRole, RESPONDER_ROLES),
        ));

      const resourceLabels = teamContext ? (await db.select({ label: iersActivationResources.label }).from(iersActivationResources).where(eq(iersActivationResources.activationEventId, activationEventId))).map((item) => item.label) : input.resourceNeeds.map((item) => item.label);
      let notifiedCount = 0;
      try {
        await db.transaction(async tx => {
          for (const responder of responders) {
            if (!responder.userId) continue;
            const responderRole = responder.responsibilityRole === "ert_leader" ? "ert_leader" : responder.responsibilityRole === "unit_team_leader" ? "unit_team_leader" : "ert_responder";
            const assignmentType = responderRole === "ert_leader" || responderRole === "unit_team_leader" ? "primary" : "backup";
            await tx.insert(iersActivationResponders).values({
              activationEventId,
              institutionalAccountId: input.institutionId,
              membershipId: responder.membershipId,
              userId: responder.userId,
              assignmentType,
              responsibilityRole: responderRole,
              // In-app assignment creation is not proof that Web Push was accepted.
              // Keep the responder pending until the provider explicitly receives it.
              notificationStatus: "pending",
              notifiedAt: null,
            });
            await tx.insert(inAppNotifications).values({
              userId: responder.userId,
              type: "iers_activation",
              domain: "clinical",
              severity: "urgent",
              requiresAction: true,
              title: `${input.activationType.replaceAll("_", " ")} activation — ${input.location}${input.bedNumber ? ` · Bed ${input.bedNumber}` : ""}`,
              body: `A ${input.priority} activation is active for your dated ERT. Location: ${input.location}${input.bedNumber ? `, bed ${input.bedNumber}` : ""}.${resourceLabels.length ? ` Needed resources: ${resourceLabels.join(", ")}.` : ""} Acknowledge immediately if you can respond.`,
              actionUrl: `/resus?activationId=${activationEventId}`,
              relatedId: activationEventId,
              dataJson: JSON.stringify({ activationEventId, priority: input.priority, action: "acknowledge" }),
              dedupeKey: `iers-activation:${activationEventId}:${responder.userId}`,
            });
            notifiedCount += 1;
          }
        });
      } catch {
        await db
          .update(iersActivationEvents)
          .set({ status: "failed_escalation", updatedAt: new Date() })
          .where(eq(iersActivationEvents.id, activationEventId));
        await appendTimeline(db, {
          activationEventId,
          institutionalAccountId: input.institutionId,
          actorUserId: ctx.user.id,
          eventType: "escalation_failed",
          fromStatus: "notifying",
          toStatus: "failed_escalation",
          note: "Responder fan-out failed and was rolled back; no partial responder notifications were retained.",
        });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Activation created but responder notification fan-out failed. The activation is marked failed for escalation." });
      }

      void dispatchIersActivationPush(
        db,
        {
          activationEventId,
          title: `${input.activationType.replaceAll("_", " ")} activation — ${input.location}${input.bedNumber ? ` · Bed ${input.bedNumber}` : ""}`,
          body: `A ${input.priority} activation is active for your dated ERT. Location: ${input.location}${input.bedNumber ? `, bed ${input.bedNumber}` : ""}.${resourceLabels.length ? ` Needed resources: ${resourceLabels.join(", ")}.` : ""} Acknowledge immediately if you can respond.`,
          url: `/resus?activationId=${activationEventId}`,
          tag: `iers-activation-${activationEventId}`,
        },
        responders.map((responder) => responder.userId).filter((userId): userId is number => Boolean(userId)),
      ).catch((error) => {
        console.warn("[IERS] Web Push dispatch failed without affecting activation:", error);
      });

      await db
        .update(iersActivationEvents)
        .set({
          status: responders.length > 0 ? "notifying" : "failed_escalation",
          updatedAt: new Date(),
        })
        .where(eq(iersActivationEvents.id, activationEventId));

      if (responders.length === 0) {
        await appendTimeline(db, {
          activationEventId,
          institutionalAccountId: input.institutionId,
          actorUserId: ctx.user.id,
          eventType: "escalation_failed",
          fromStatus: "notifying",
          toStatus: "failed_escalation",
          note: "No active ERT responder membership was available for notification.",
        });
      }

      return { success: true, activationEventId, notifiedCount, escalationFailed: responders.length === 0 };
    }),

  /** Institution/provider leaders: list scheduled and completed drills. */
  listDrills: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), limit: z.number().int().min(1).max(200).default(20) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      const reader = await resolveDrillReader(db, ctx.user, input.institutionId);
      return db.select().from(iersDrills).where(and(
        eq(iersDrills.institutionId, input.institutionId),
        ...(reader.departmentIds ? [inArray(iersDrills.facilityDepartmentId, reader.departmentIds)] : []),
      )).orderBy(desc(iersDrills.scheduledAt)).limit(input.limit);
    }),

  /** Provider: list upcoming and active drills for every active institution membership. */
  listMyDrills: protectedProcedure
    .query(async ({ ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const memberships = await db
        .select({ institutionId: institutionMemberships.institutionalAccountId })
        .from(institutionMemberships)
        .where(and(eq(institutionMemberships.userId, ctx.user.id), eq(institutionMemberships.membershipStatus, "active")));
      const institutionIds = [...new Set(memberships.map((membership) => membership.institutionId))];
      if (institutionIds.length === 0) return [];
      const entitledInstitutionIds: number[] = [];
      for (const institutionId of institutionIds) {
        try {
          // Listing is a workspace-read operation; joining remains separately
          // gated by the drills-operate entitlement below.
          await assertInstitutionProductCapability(db, institutionId, "iers", "iers.workspace.read");
          entitledInstitutionIds.push(institutionId);
        } catch (error) {
          if (error instanceof TRPCError && error.code === "FORBIDDEN") continue;
          throw error;
        }
      }
      if (entitledInstitutionIds.length === 0) return [];
      return db
        .select()
        .from(iersDrills)
        .where(and(inArray(iersDrills.institutionId, entitledInstitutionIds), inArray(iersDrills.status, ["planned", "in_progress"])))
        .orderBy(desc(iersDrills.scheduledAt))
        .limit(20);
    }),

  /**
   * Pilot preflight: expose explicit acceptance gates before a drill is started.
   * This is advisory for navigation but intentionally truthful about missing evidence.
   */
  getPilotReadiness: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProcedureAccess(db, ctx.user, input.institutionId, "iers", "getPilotReadiness");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);

      const activeMemberships = await db
        .select({ userId: institutionMemberships.userId })
        .from(institutionMemberships)
        .where(and(
          eq(institutionMemberships.institutionalAccountId, input.institutionId),
          eq(institutionMemberships.membershipStatus, "active"),
        ));
      const activeProviderIds = new Set(activeMemberships.flatMap((row) => row.userId === null ? [] : [row.userId]));

      const [iersProduct] = await db
        .select({ id: institutionalProducts.id })
        .from(institutionalProducts)
        .where(eq(institutionalProducts.productKey, "iers"))
        .limit(1);
      const roleRows = iersProduct
        ? await db
            .select({ userId: institutionProductRoles.userId, roleKey: institutionProductRoles.roleKey })
            .from(institutionProductRoles)
            .where(and(
              eq(institutionProductRoles.institutionalAccountId, input.institutionId),
              eq(institutionProductRoles.productId, iersProduct.id),
              eq(institutionProductRoles.roleStatus, "active"),
            ))
        : [];
      const activeProviderRoleCount = roleRows.filter((row) => row.userId !== null && activeProviderIds.has(row.userId) && IERS_PROVIDER_ROLES.includes(row.roleKey as InstitutionalProductRoleKey)).length;

      const adminRows = await db
        .select({ userId: institutionalAccountAdmins.userId })
        .from(institutionalAccountAdmins)
        .where(eq(institutionalAccountAdmins.institutionalAccountId, input.institutionId));
      const reviewerIds = new Set<number>(adminRows.map((row) => row.userId));
      for (const row of roleRows) {
        if (row.userId !== null && ["iers_reviewer", "iers_governance"].includes(row.roleKey)) reviewerIds.add(row.userId);
      }
      const independentReviewerCount = [...reviewerIds].filter((userId) => !activeProviderIds.has(userId)).length;

      const completedDrills = await db
        .select({ id: iersDrills.id })
        .from(iersDrills)
        .where(and(eq(iersDrills.institutionId, input.institutionId), eq(iersDrills.status, "completed")));
      const completedDrillIds = completedDrills.map((drill) => drill.id);
      const participantRows = completedDrillIds.length
        ? await db
            .select({ drillId: iersDrillParticipants.drillId, userId: iersDrillParticipants.userId })
            .from(iersDrillParticipants)
            .where(inArray(iersDrillParticipants.drillId, completedDrillIds))
        : [];
      const completedDrillWithProviderIds = new Set(
        participantRows
          .filter((row) => activeProviderIds.has(row.userId))
          .map((row) => row.drillId),
      );

      const acceptedEvidence = await db
        .select({ id: iersEvidenceRecords.id })
        .from(iersEvidenceRecords)
        .where(and(eq(iersEvidenceRecords.institutionId, input.institutionId), eq(iersEvidenceRecords.status, "accepted")));
      const closedActions = await db
        .select({ createdByUserId: iersActionItems.createdByUserId, closedByUserId: iersActionItems.closedByUserId, closureEvidenceId: iersActionItems.closureEvidenceId })
        .from(iersActionItems)
        .where(and(eq(iersActionItems.institutionId, input.institutionId), eq(iersActionItems.status, "closed")));
      const verifiedActionCount = closedActions.filter((row) => row.closureEvidenceId !== null && row.closedByUserId !== null && row.closedByUserId !== row.createdByUserId).length;

      let simulationSafetyEnforced = false;
      try {
        await db.select({ isSimulation: iersDrills.isSimulation }).from(iersDrills).limit(1);
        simulationSafetyEnforced = true;
      } catch (error) {
        if (!isMissingTableError(error)) simulationSafetyEnforced = false;
      }

      const readiness = evaluateIersPilotReadiness({
        activeProviderCount: activeProviderIds.size,
        activeProviderRoleCount,
        independentReviewerCount,
        completedDrillWithProviderCount: completedDrillWithProviderIds.size,
        acceptedEvidenceCount: acceptedEvidence.length,
        verifiedActionCount,
        simulationSafetyEnforced,
      });
      return {
        ...readiness,
        counts: {
          activeProviderCount: activeProviderIds.size,
          activeProviderRoleCount,
          independentReviewerCount,
          completedDrillWithProviderCount: completedDrillWithProviderIds.size,
          acceptedEvidenceCount: acceptedEvidence.length,
          verifiedActionCount,
        },
      };
    }),

  /** Institution leader or ERTL: schedule a no-patient-identifier readiness drill. */
  createDrill: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      title: z.string().trim().min(3).max(255),
      scenarioType: z.enum(["code_blue", "code_yellow", "neonatal", "sepsis", "anaphylaxis", "trauma", "other"]),
      scheduledAt: z.coerce.date(),
      targetResponseSeconds: z.number().int().min(30).max(1800).default(180),
      facilitatorUserId: z.number().int().positive().optional(),
      /** Optional unit the drill tests, so it counts in that unit's response trends. */
      facilityDepartmentId: z.number().int().positive().optional(),
      isNotRealEmergency: z.literal(true),
      noPatientIdentifiers: z.literal(true),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertDrillLeader(db, ctx.user, input.institutionId, "schedule an IERS drill", input.facilityDepartmentId ?? null);
      if (input.facilityDepartmentId) await getInstitutionDepartment(db, input.institutionId, input.facilityDepartmentId);
      const result = await db.insert(iersDrills).values({
        institutionId: input.institutionId,
        title: input.title,
        scenarioType: input.scenarioType,
        isSimulation: true,
        simulationLabel: "NOT A REAL EMERGENCY",
        simulationAcknowledgedAt: new Date(),
        noPatientIdentifiersAcknowledged: true,
        noPatientIdentifiersAcknowledgedAt: new Date(),
        scheduledAt: input.scheduledAt,
        targetResponseSeconds: input.targetResponseSeconds,
        facilitatorUserId: input.facilitatorUserId ?? ctx.user.id,
        createdByUserId: ctx.user.id,
        facilityDepartmentId: input.facilityDepartmentId ?? null,
      });
      return { success: true, drillId: insertIdOf(result) };
    }),

  /** Facilitator/leader: start a planned drill and create an auditable start time. */
  startDrill: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), drillId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [drill] = await db.select().from(iersDrills).where(and(eq(iersDrills.id, input.drillId), eq(iersDrills.institutionId, input.institutionId))).limit(1);
      await assertDrillLeader(db, ctx.user, input.institutionId, "start an IERS drill", drill?.facilityDepartmentId ?? null);
      if (!drill) throw new TRPCError({ code: "NOT_FOUND", message: "Drill not found." });
      if (drill.status !== "planned") throw new TRPCError({ code: "BAD_REQUEST", message: "Only planned drills can be started." });
      if (!drill.isSimulation || drill.simulationLabel !== "NOT A REAL EMERGENCY" || !drill.noPatientIdentifiersAcknowledged) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This drill is not safety-attested. Schedule a new drill and confirm NOT A REAL EMERGENCY with no patient identifiers." });
      }
      const activeProviderCount = await db
        .select({ userId: institutionMemberships.userId })
        .from(institutionMemberships)
        .where(and(
          eq(institutionMemberships.institutionalAccountId, input.institutionId),
          eq(institutionMemberships.membershipStatus, "active"),
        ));
      if (!activeProviderCount.some((row) => row.userId !== null)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Link at least one active provider before starting an IERS pilot drill." });
      }
      await db.update(iersDrills).set({ status: "in_progress", startedAt: new Date(), updatedAt: new Date() }).where(eq(iersDrills.id, drill.id));
      return { success: true, status: "in_progress" as const };
    }),

  /** Provider: join a drill as a named role, creating participation evidence. */
  joinDrill: protectedProcedure
    .input(z.object({ drillId: z.number().int().positive(), role: z.string().trim().min(2).max(128) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [drill] = await db.select().from(iersDrills).where(eq(iersDrills.id, input.drillId)).limit(1);
      if (!drill) throw new TRPCError({ code: "NOT_FOUND", message: "Drill not found." });
      await assertInstitutionProductCapability(db, drill.institutionId, "iers", "iers.drills.operate");
      const membership = await getMembership(db, ctx.user.id, drill.institutionId);
      if (!membership && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "You are not an active provider member of this institution." });
      if (drill.status !== "in_progress") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Providers can join only an in-progress IERS drill." });
      }
      await db.insert(iersDrillParticipants).values({
        drillId: drill.id,
        institutionId: drill.institutionId,
        userId: ctx.user.id,
        role: input.role,
        joinedAt: new Date(),
      }).catch(() => undefined);
      return { success: true };
    }),

  /** Facilitator/leader: complete the debrief and create activation evidence. */
  submitDrillDebrief: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      drillId: z.number().int().positive(),
      debriefNote: z.string().trim().min(5).max(5000),
      lessonsLearned: z.string().trim().min(5).max(5000),
      /** Optional: what went well and what to fix. Each fix becomes an owned action item. */
      structured: structuredDebriefSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [drill] = await db.select().from(iersDrills).where(and(eq(iersDrills.id, input.drillId), eq(iersDrills.institutionId, input.institutionId))).limit(1);
      await assertDrillLeader(db, ctx.user, input.institutionId, "close a drill debrief", drill?.facilityDepartmentId ?? null);
      if (!drill) throw new TRPCError({ code: "NOT_FOUND", message: "Drill not found." });
      if (drill.status !== "in_progress") throw new TRPCError({ code: "BAD_REQUEST", message: "Only an in-progress drill can be debriefed." });
      if (!drill.isSimulation || drill.simulationLabel !== "NOT A REAL EMERGENCY" || !drill.noPatientIdentifiersAcknowledged) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This drill lacks the required safety attestation and cannot be completed as pilot evidence." });
      }
      const participants = await db
        .select({ userId: iersDrillParticipants.userId, joinedAt: iersDrillParticipants.joinedAt })
        .from(iersDrillParticipants)
        .where(and(eq(iersDrillParticipants.drillId, drill.id), eq(iersDrillParticipants.institutionId, input.institutionId)));
      if (participants.length === 0) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "A linked provider must join the drill before the debrief can be closed." });
      }
      const ownersToCheck = namedDebriefOwners(structuredDebriefSchema.parse(input.structured ?? {}), ctx.user.id);
      await assertActionOwnersAreMembers(db, input.institutionId, ownersToCheck);
      const endedAt = new Date();
      await db.update(iersDrills).set({ status: "completed", endedAt, debriefNote: input.debriefNote, lessonsLearned: input.lessonsLearned, updatedAt: endedAt }).where(eq(iersDrills.id, drill.id));
      // Time to first responder = drill start to the earliest participant joining.
      const timing = computeResponseTiming(drill.startedAt, earliestDate(participants.map((row) => row.joinedAt)), drill.targetResponseSeconds);
      const structured = structuredDebriefSchema.parse(input.structured ?? {});
      const actions = buildDebriefActions({
        institutionId: input.institutionId,
        sourceType: "drill",
        sourceId: drill.id,
        sourceLabel: `drill "${drill.title}"`,
        debrief: structured,
        timing,
        ownerUserId: ctx.user.id,
        createdByUserId: ctx.user.id,
        now: endedAt,
      });
      if (actions.length) {
        await db.insert(iersActionItems).values(actions);
        await notifyActionOwners(db, input.institutionId, ctx.user.id, actions);
      }
      await db.insert(iersEvidenceRecords).values({
        institutionId: input.institutionId,
        domain: "activation",
        criterionCode: "ACT-01",
        title: `IERS drill debrief #${drill.id}`,
        evidenceType: "drill",
        description: formatDebriefEvidence({ summary: input.debriefNote, lessonsLearned: input.lessonsLearned, timing, debrief: structured, actionCount: actions.length }),
        observedAt: endedAt,
        submittedByUserId: ctx.user.id,
        status: "submitted",
      });
      // Drill programme: a scheduled drill hands over to the next one on the same rhythm.
      const nextDrill = drill.scheduleId ? await openNextScheduledDrill(db, drill.scheduleId, drill.scheduledAt, ctx.user.id, endedAt) : null;
      return { success: true, status: "completed" as const, timing, actionsCreated: actions.length, nextDrill };
    }),

  /** Leader: cancel a planned drill. A scheduled drill is replaced by the next one on its rhythm. */
  cancelDrill: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      drillId: z.number().int().positive(),
      reason: z.string().trim().min(3).max(500),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [drill] = await db.select().from(iersDrills).where(and(eq(iersDrills.id, input.drillId), eq(iersDrills.institutionId, input.institutionId))).limit(1);
      await assertDrillLeader(db, ctx.user, input.institutionId, "cancel an IERS drill", drill?.facilityDepartmentId ?? null);
      if (!drill) throw new TRPCError({ code: "NOT_FOUND", message: "Drill not found." });
      if (drill.status !== "planned") throw new TRPCError({ code: "BAD_REQUEST", message: "Only a planned drill can be cancelled." });
      const now = new Date();
      await db.update(iersDrills).set({ status: "cancelled", debriefNote: `Cancelled: ${input.reason}`, updatedAt: now }).where(eq(iersDrills.id, drill.id));
      const nextDrill = drill.scheduleId ? await openNextScheduledDrill(db, drill.scheduleId, drill.scheduledAt, ctx.user.id, now) : null;
      return { success: true, nextDrill };
    }),

  /**
   * Drill programme: every unit × scenario rhythm with its open drill, last
   * completed drill and whether it is overdue. Also returns the institution's
   * departments so leaders can add a rhythm.
   */
  listDrillSchedules: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      const reader = await resolveDrillReader(db, ctx.user, input.institutionId);
      const departments = await db
        .select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName, isActive: facilityDepartments.isActive })
        .from(facilityDepartments)
        .where(and(
          eq(facilityDepartments.institutionId, input.institutionId),
          ...(reader.departmentIds ? [inArray(facilityDepartments.id, reader.departmentIds)] : []),
        ))
        .orderBy(asc(facilityDepartments.departmentName));
      const schedules = await db
        .select()
        .from(iersDrillSchedules)
        .where(and(
          eq(iersDrillSchedules.institutionId, input.institutionId),
          ...(reader.departmentIds ? [inArray(iersDrillSchedules.facilityDepartmentId, reader.departmentIds)] : []),
        ))
        .orderBy(asc(iersDrillSchedules.facilityDepartmentId), asc(iersDrillSchedules.scenarioType));
      const scheduleIds = schedules.map((row) => row.id);
      const drills = scheduleIds.length
        ? await db
            .select({ id: iersDrills.id, scheduleId: iersDrills.scheduleId, status: iersDrills.status, scheduledAt: iersDrills.scheduledAt, startedAt: iersDrills.startedAt, endedAt: iersDrills.endedAt })
            .from(iersDrills)
            .where(and(eq(iersDrills.institutionId, input.institutionId), inArray(iersDrills.scheduleId, scheduleIds)))
            .orderBy(desc(iersDrills.scheduledAt))
        : [];
      const departmentName = new Map(departments.map((row) => [row.id, row.departmentName]));
      const now = new Date();
      const rows = schedules.map((schedule) => {
        const own = drills.filter((drill) => drill.scheduleId === schedule.id);
        const openDrill = own.find((drill) => drill.status === "planned" || drill.status === "in_progress") ?? null;
        const lastCompleted = own.find((drill) => drill.status === "completed") ?? null;
        const missedCount = own.filter((drill) => drill.status === "cancelled").length;
        return {
          ...schedule,
          departmentName: departmentName.get(schedule.facilityDepartmentId) ?? "Unknown unit",
          status: classifyDrillSchedule({ isActive: schedule.isActive, openDrill, now }),
          openDrill,
          lastCompletedAt: lastCompleted?.endedAt ?? lastCompleted?.scheduledAt ?? null,
          completedCount: own.filter((drill) => drill.status === "completed").length,
          cancelledCount: missedCount,
        };
      });
      return {
        schedules: rows,
        departments: departments.filter((row) => row.isActive),
        /** "department": a Departmental Head or Deputy who may plan drills only for these units, so a unit is required. */
        scope: reader.departmentIds ? ("department" as const) : ("institution" as const),
        summary: {
          active: rows.filter((row) => row.isActive).length,
          overdue: rows.filter((row) => row.status === "overdue").length,
          dueSoon: rows.filter((row) => row.status === "due_soon").length,
        },
      };
    }),

  /** Leader: set a standing drill rhythm for one unit and scenario, and schedule its first drill. */
  createDrillSchedule: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      facilityDepartmentId: z.number().int().positive(),
      scenarioType: z.enum(DRILL_SCENARIOS),
      cadence: z.enum(DRILL_CADENCES),
      firstDueAt: z.coerce.date(),
      targetResponseSeconds: z.number().int().min(30).max(1800).default(IERMS_RESPONSE_TARGET_SECONDS),
      ownerUserId: z.number().int().positive().optional(),
      isNotRealEmergency: z.literal(true),
      noPatientIdentifiers: z.literal(true),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertDrillLeader(db, ctx.user, input.institutionId, "set a drill rhythm", input.facilityDepartmentId);
      const department = await getInstitutionDepartment(db, input.institutionId, input.facilityDepartmentId);
      if (!department.isActive) throw new TRPCError({ code: "BAD_REQUEST", message: "That unit is inactive. Reactivate it before scheduling drills." });
      const [existing] = await db
        .select({ id: iersDrillSchedules.id })
        .from(iersDrillSchedules)
        .where(and(
          eq(iersDrillSchedules.institutionId, input.institutionId),
          eq(iersDrillSchedules.facilityDepartmentId, input.facilityDepartmentId),
          eq(iersDrillSchedules.scenarioType, input.scenarioType),
          eq(iersDrillSchedules.isActive, true),
        ))
        .limit(1);
      if (existing) throw new TRPCError({ code: "CONFLICT", message: `${department.departmentName} already has an active rhythm for this scenario. Pause it first to change it.` });
      const result = await db.insert(iersDrillSchedules).values({
        institutionId: input.institutionId,
        facilityDepartmentId: input.facilityDepartmentId,
        scenarioType: input.scenarioType,
        cadence: input.cadence,
        targetResponseSeconds: input.targetResponseSeconds,
        ownerUserId: input.ownerUserId ?? ctx.user.id,
        createdByUserId: ctx.user.id,
      });
      const scheduleId = insertIdOf(result);
      const firstDrill = await openNextScheduledDrill(db, scheduleId, null, ctx.user.id, new Date(), input.firstDueAt);
      return { success: true, scheduleId, firstDrill };
    }),

  /** Leader: pause or resume a drill rhythm. Resuming schedules a drill if none is open. */
  setDrillScheduleActive: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      scheduleId: z.number().int().positive(),
      isActive: z.boolean(),
      /** When resuming: when the next drill is due. Defaults to now. */
      nextDueAt: z.coerce.date().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [schedule] = await db.select().from(iersDrillSchedules).where(and(eq(iersDrillSchedules.id, input.scheduleId), eq(iersDrillSchedules.institutionId, input.institutionId))).limit(1);
      await assertDrillLeader(db, ctx.user, input.institutionId, "change a drill rhythm", schedule?.facilityDepartmentId ?? null);
      if (!schedule) throw new TRPCError({ code: "NOT_FOUND", message: "Drill rhythm not found." });
      const now = new Date();
      if (input.isActive && !schedule.isActive) {
        const [clash] = await db
          .select({ id: iersDrillSchedules.id })
          .from(iersDrillSchedules)
          .where(and(
            eq(iersDrillSchedules.institutionId, input.institutionId),
            eq(iersDrillSchedules.facilityDepartmentId, schedule.facilityDepartmentId),
            eq(iersDrillSchedules.scenarioType, schedule.scenarioType),
            eq(iersDrillSchedules.isActive, true),
          ))
          .limit(1);
        if (clash) throw new TRPCError({ code: "CONFLICT", message: "Another active rhythm already covers this unit and scenario." });
      }
      await db.update(iersDrillSchedules).set({ isActive: input.isActive, updatedAt: now }).where(eq(iersDrillSchedules.id, schedule.id));
      if (!input.isActive) {
        // Pausing withdraws the planned drill so it no longer shows as due or overdue.
        await db
          .update(iersDrills)
          .set({ status: "cancelled", debriefNote: "Cancelled: drill rhythm paused", updatedAt: now })
          .where(and(eq(iersDrills.scheduleId, schedule.id), eq(iersDrills.status, "planned")));
        return { success: true, nextDrill: null };
      }
      const nextDrill = await openNextScheduledDrill(db, schedule.id, null, ctx.user.id, now, input.nextDueAt ?? now);
      return { success: true, nextDrill };
    }),

  /**
   * Time-to-responder trends: drills (start to first participant joining) and
   * real activations (trigger to first responder at the bedside), by month,
   * unit and scenario. Same measure as the structured debrief.
   */
  getResponseTrends: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      months: z.number().int().min(3).max(24).default(6),
      facilityDepartmentId: z.number().int().positive().optional(),
      scenarioType: z.enum(DRILL_SCENARIOS).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const now = new Date();
      const since = trendWindowStart(now, input.months);
      const departments = await db
        .select({ id: facilityDepartments.id, departmentName: facilityDepartments.departmentName })
        .from(facilityDepartments)
        .where(eq(facilityDepartments.institutionId, input.institutionId));

      const drills = await db
        .select({ id: iersDrills.id, startedAt: iersDrills.startedAt, scenarioType: iersDrills.scenarioType, targetResponseSeconds: iersDrills.targetResponseSeconds, facilityDepartmentId: iersDrills.facilityDepartmentId })
        .from(iersDrills)
        .where(and(eq(iersDrills.institutionId, input.institutionId), eq(iersDrills.status, "completed"), isNotNull(iersDrills.startedAt), gte(iersDrills.startedAt, since)));
      const drillIds = drills.map((row) => row.id);
      const joins = drillIds.length
        ? await db
            .select({ drillId: iersDrillParticipants.drillId, joinedAt: iersDrillParticipants.joinedAt })
            .from(iersDrillParticipants)
            .where(inArray(iersDrillParticipants.drillId, drillIds))
        : [];
      const samples: ResponseSample[] = drills.map((drill) => {
        const timing = computeResponseTiming(drill.startedAt, earliestDate(joins.filter((row) => row.drillId === drill.id).map((row) => row.joinedAt)), drill.targetResponseSeconds);
        return {
          source: "drill",
          occurredAt: drill.startedAt as Date,
          responseSeconds: timing.responseSeconds,
          targetSeconds: timing.targetSeconds,
          departmentId: drill.facilityDepartmentId ?? null,
          scenario: drill.scenarioType,
        };
      });

      const activations = await db
        .select({ triggeredAt: iersActivationEvents.triggeredAt, atSceneAt: iersActivationEvents.atSceneAt, firstResponderAt: iersActivationEvents.firstResponderAt, activationType: iersActivationEvents.activationType, department: iersActivationEvents.department, status: iersActivationEvents.status })
        .from(iersActivationEvents)
        .where(and(eq(iersActivationEvents.institutionalAccountId, input.institutionId), gte(iersActivationEvents.triggeredAt, since)));
      const excluded = new Set<string>(ACTIVATION_STATUSES_EXCLUDED_FROM_TRENDS);
      for (const event of activations) {
        if (excluded.has(event.status)) continue;
        const timing = computeResponseTiming(event.triggeredAt, event.atSceneAt ?? event.firstResponderAt, IERMS_RESPONSE_TARGET_SECONDS);
        samples.push({
          source: "activation",
          occurredAt: event.triggeredAt,
          responseSeconds: timing.responseSeconds,
          targetSeconds: timing.targetSeconds,
          departmentId: matchDepartmentId(event.department, departments, departmentLabelsMatch),
          scenario: event.activationType,
        });
      }

      const filtered = samples.filter((sample) =>
        (!input.facilityDepartmentId || sample.departmentId === input.facilityDepartmentId)
        && (!input.scenarioType || sample.scenario === input.scenarioType));
      const trends = buildResponseTrends(filtered, now, input.months);
      const departmentName = new Map(departments.map((row) => [row.id, row.departmentName]));
      return {
        ...trends,
        byUnit: trends.byUnit.map((row) => ({ ...row, departmentName: row.departmentId ? departmentName.get(row.departmentId) ?? "Unknown unit" : "Unit not recorded" })),
        departments: departments.map((row) => ({ id: row.id, departmentName: row.departmentName })),
      };
    }),

  /** Institution leaders: get or initialize the 30/60/90-day IERS implementation plan. */
  getImplementationPlan: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProcedureAccess(db, ctx.user, input.institutionId, "iers", "getImplementationPlan");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      let milestones = await db.select().from(iersImplementationMilestones).where(eq(iersImplementationMilestones.institutionId, input.institutionId)).orderBy(iersImplementationMilestones.phaseOrder);
      if (milestones.length === 0) {
        await db.insert(iersImplementationMilestones).values([
          { institutionId: input.institutionId, phaseOrder: 30, phaseName: "First 30 days", objective: "Confirm governance, provider membership, ERT coverage, baseline equipment gaps, and activation escalation routes.", createdByUserId: ctx.user.id },
          { institutionId: input.institutionId, phaseOrder: 60, phaseName: "First 60 days", objective: "Run a controlled drill, review criterion evidence, assign action owners, and correct the highest-risk readiness gaps.", createdByUserId: ctx.user.id },
          { institutionId: input.institutionId, phaseOrder: 90, phaseName: "First 90 days", objective: "Complete repeat drill evidence, verify closed actions, review response trends, and prepare a human certification review pack.", createdByUserId: ctx.user.id },
        ]);
        milestones = await db.select().from(iersImplementationMilestones).where(eq(iersImplementationMilestones.institutionId, input.institutionId)).orderBy(iersImplementationMilestones.phaseOrder);
      }
      return milestones;
    }),

  /** Institution leader: update an implementation milestone and require proof before completion. */
  updateImplementationMilestone: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      milestoneId: z.number().int().positive(),
      status: z.enum(["not_started", "in_progress", "at_risk", "complete"]),
      targetDate: z.coerce.date().optional(),
      ownerUserId: z.number().int().positive().optional(),
      riskNote: z.string().trim().max(2000).optional(),
      evidenceId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.implementation.govern");
      const access = await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      if (access.kind === "provider" && !LEAD_ROLES.includes(access.membership?.responsibilityRole as ResponsibilityRole)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution leader can update the implementation plan." });
      }
      const [milestone] = await db.select().from(iersImplementationMilestones).where(and(eq(iersImplementationMilestones.id, input.milestoneId), eq(iersImplementationMilestones.institutionId, input.institutionId))).limit(1);
      if (!milestone) throw new TRPCError({ code: "NOT_FOUND", message: "Implementation milestone not found." });
      if (input.status === "complete" && !input.evidenceId && !milestone.evidenceId) throw new TRPCError({ code: "BAD_REQUEST", message: "Attach accepted evidence before marking a milestone complete." });
      await db.update(iersImplementationMilestones).set({ status: input.status, targetDate: input.targetDate ?? milestone.targetDate, ownerUserId: input.ownerUserId ?? milestone.ownerUserId, riskNote: input.riskNote ?? milestone.riskNote, evidenceId: input.evidenceId ?? milestone.evidenceId, completedAt: input.status === "complete" ? new Date() : null, updatedAt: new Date() }).where(eq(iersImplementationMilestones.id, milestone.id));
      return { success: true, status: input.status };
    }),

  /** Institution admin/coordinator: reconcile an activation recorded during downtime. */
  recordDowntimeActivation: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      activationType: z.enum(["code_blue", "code_yellow", "neonatal", "sepsis", "anaphylaxis", "trauma", "other"]),
      location: z.string().trim().min(2).max(255),
      department: z.string().trim().max(255).optional(),
      triggeredAt: z.coerce.date(),
      notes: z.string().trim().min(2).max(2000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const continuityDecision = await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.activation.respond");
      assertIersActivationContinuity(continuityDecision);
      await assertInstitutionAccess(db, ctx.user, input.institutionId);
      const downtimeCorrelationNonce = createActivationQrNonce();
      await db.insert(iersActivationEvents).values({
        institutionalAccountId: input.institutionId,
        activatedByUserId: ctx.user.id,
        activationType: input.activationType,
        priority: "critical",
        location: input.location,
        department: input.department || null,
        source: "downtime_reconciliation",
        status: "downtime_pending_sync",
        caseQrNonce: downtimeCorrelationNonce,
        triggeredAt: input.triggeredAt,
        notes: input.notes,
      });
      const [createdDowntimeActivation] = await db
        .select({ id: iersActivationEvents.id })
        .from(iersActivationEvents)
        .where(eq(iersActivationEvents.caseQrNonce, downtimeCorrelationNonce))
        .limit(1);
      const activationEventId = createdDowntimeActivation?.id;
      if (!activationEventId) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Downtime activation could not be created." });
      await appendTimeline(db, {
        activationEventId,
        institutionalAccountId: input.institutionId,
        actorUserId: ctx.user.id,
        eventType: "downtime_activation_reconciled",
        fromStatus: "downtime_pending_sync",
        toStatus: "downtime_pending_sync",
        note: input.notes,
        metadata: { triggeredAt: input.triggeredAt.toISOString() },
      });
      return { success: true, activationEventId, status: "downtime_pending_sync" as const };
    }),

  /** Provider: see upcoming assigned shifts and whether readiness has been signed off. */
  getMyShiftReadiness: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Include yesterday so a night shift that began last evening is still listed while it runs.
    const windowStart = new Date(today);
    windowStart.setDate(windowStart.getDate() - 1);
    const horizon = new Date(today);
    horizon.setDate(horizon.getDate() + 7);
    try {
      const assignments = await db
        .select({
          id: shiftUtlRosters.id,
          institutionId: shiftUtlRosters.institutionId,
          poleId: shiftUtlRosters.poleId,
          departmentId: shiftUtlRosters.departmentId,
          shiftDate: shiftUtlRosters.shiftDate,
          shiftType: shiftUtlRosters.shiftType,
          shiftStartTime: shiftUtlRosters.shiftStartTime,
          shiftEndTime: shiftUtlRosters.shiftEndTime,
          shiftEndDayOffset: shiftUtlRosters.shiftEndDayOffset,
          isShiftErtl: shiftUtlRosters.isShiftErtl,
          assignmentStatus: shiftUtlRosters.assignmentStatus,
          acceptedAt: shiftUtlRosters.acceptedAt,
          readinessSignOffAt: shiftUtlRosters.readinessSignOffAt,
          readinessNote: shiftUtlRosters.readinessNote,
          status: shiftUtlRosters.status,
          poleName: facilityPoles.poleName,
          departmentName: facilityDepartments.departmentName,
        })
        .from(shiftUtlRosters)
        .innerJoin(facilityPoles, eq(facilityPoles.id, shiftUtlRosters.poleId))
        .innerJoin(facilityDepartments, eq(facilityDepartments.id, shiftUtlRosters.departmentId))
        .where(and(
          eq(shiftUtlRosters.utlUserId, ctx.user.id),
          eq(shiftUtlRosters.status, "active"),
          eq(shiftUtlRosters.assignmentStatus, "active"),
          gte(shiftUtlRosters.shiftDate, windowStart),
          lte(shiftUtlRosters.shiftDate, horizon),
        ))
        .orderBy(shiftUtlRosters.shiftDate);
      if (assignments.length > 0) {
        await assertCurrentClinicalLicence(db, ctx.user.id);
      }
      const allowedInstitutionIds = new Set<number>();
      for (const institutionId of [...new Set(assignments.map((assignment) => assignment.institutionId))]) {
        try {
          await assertProviderCanOperate(db, ctx.user, institutionId);
          allowedInstitutionIds.add(institutionId);
        } catch (error) {
          if (!(error instanceof TRPCError && error.code === "FORBIDDEN")) throw error;
        }
      }
      const nowMs = Date.now();
      return assignments
        .filter((assignment) => allowedInstitutionIds.has(assignment.institutionId))
        .filter((assignment) => {
          // Drop shifts that have already finished (the window now reaches back one day).
          const day = new Date(assignment.shiftDate).toISOString().slice(0, 10);
          const end = new Date(`${day}T${(assignment.shiftEndTime ?? "23:59:59").slice(0, 8)}+03:00`).getTime() + (assignment.shiftEndDayOffset ?? 0) * 86_400_000;
          return !Number.isFinite(end) || end >= nowMs;
        })
        .map((assignment) => ({ ...assignment, started: shiftHasStarted(nowMs, assignment.shiftDate, assignment.shiftStartTime) }));
    } catch (error) {
      if (isMissingTableError(error)) return [];
      throw error;
    }
  }),

  /** Provider/UTL: sign off their own assigned shift readiness. */
  signOffShiftReadiness: protectedProcedure
    .input(z.object({
      shiftRosterId: z.number().int().positive(),
      note: z.string().trim().max(1000).optional(),
      /** Codes of the confirmations the UTL ticked (see SHIFT_READINESS_CHECKS). Every one is required. */
      checks: z.array(z.string().max(64)).max(50),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [roster] = await db
        .select()
        .from(shiftUtlRosters)
        .where(and(eq(shiftUtlRosters.id, input.shiftRosterId), eq(shiftUtlRosters.utlUserId, ctx.user.id)))
        .limit(1);
      if (!roster) throw new TRPCError({ code: "NOT_FOUND", message: "Assigned shift not found." });
      if (!shiftHasStarted(Date.now(), roster.shiftDate, roster.shiftStartTime)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: SHIFT_NOT_STARTED_MESSAGE });
      }
      const ticked = new Set(input.checks.filter(isKnownShiftReadinessCheck));
      const unticked = SHIFT_READINESS_CHECKS.filter((check) => !ticked.has(check.code));
      if (unticked.length > 0) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Tick every confirmation before signing off. Still open: ${unticked.map((check) => check.label).join("; ")}. If something is not ready, report it in the note and tell your ERCo instead.` });
      }
      await assertInstitutionProductCapability(db, roster.institutionId, "iers", "iers.team_readiness.operate");
      await assertProviderCanOperate(db, ctx.user, roster.institutionId);
      try {
        await assertCurrentClinicalLicence(db, ctx.user.id);
      } catch (error) {
        if (error instanceof TRPCError && error.code === "PRECONDITION_FAILED") {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        throw error;
      }
      assertProviderDutyDecision({
        action: "sign_off_readiness",
        requestedInstitutionId: roster.institutionId,
        assignmentInstitutionId: roster.institutionId,
        requestingUserId: ctx.user.id,
        assignedUserId: roster.utlUserId,
        membershipStatus: "active",
        iersRoleStatus: "active",
        assignmentStatus: roster.assignmentStatus,
        shiftStatus: roster.status,
        acceptedAt: roster.acceptedAt,
      });

      const signedOffAt = new Date();
      await db
        .update(shiftUtlRosters)
        .set({ readinessSignOffAt: signedOffAt, readinessSignedOffByUserId: ctx.user.id, readinessNote: input.note || null, readinessChecksJson: JSON.stringify([...ticked]) })
        .where(eq(shiftUtlRosters.id, input.shiftRosterId));
      await db.insert(iersEvidenceRecords).values({
        institutionId: roster.institutionId,
        domain: "workforce",
        criterionCode: "WF-02",
        title: `Shift readiness sign-off #${roster.id}`,
        evidenceType: "attestation",
        description: `Assigned provider confirmed shift readiness for ${roster.shiftType} shift on ${roster.shiftDate.toISOString().slice(0, 10)}.${input.note ? ` Note: ${input.note}` : ""}`,
        observedAt: signedOffAt,
        submittedByUserId: ctx.user.id,
        status: "submitted",
      });
      return { success: true, signedOffAt };
    }),

  /** Institution/provider: calculate readiness from accepted criterion evidence. */
  getEvidenceScorecard: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const evidence = await db
        .select({ criterionCode: iersEvidenceRecords.criterionCode, status: iersEvidenceRecords.status })
        .from(iersEvidenceRecords)
        .where(eq(iersEvidenceRecords.institutionId, input.institutionId));
      return buildIersEvidenceScorecard(evidence);
    }),

  /** Providers and institution leaders: submit criterion-level readiness evidence. */
  submitEvidence: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      domain: z.enum(["leadership", "workforce", "activation", "equipment", "clinical_governance", "quality_improvement", "resusgps", "training"]),
      criterionCode: z.string().trim().min(2).max(64),
      title: z.string().trim().min(3).max(255),
      evidenceType: z.enum(["checklist", "document", "photo", "drill", "activation", "audit", "metric", "attestation", "external"]),
      description: z.string().trim().min(5).max(5000),
      evidenceUrl: z.string().url().max(2000).optional(),
      observedAt: z.coerce.date().optional(),
      expiresAt: z.coerce.date().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.evidence.submit");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const result = await db.insert(iersEvidenceRecords).values({
        institutionId: input.institutionId,
        domain: input.domain,
        criterionCode: input.criterionCode,
        title: input.title,
        evidenceType: input.evidenceType,
        description: input.description,
        evidenceUrl: input.evidenceUrl || null,
        observedAt: input.observedAt ?? new Date(),
        expiresAt: input.expiresAt ?? null,
        submittedByUserId: ctx.user.id,
        status: "submitted",
      });
      return { success: true, evidenceId: insertIdOf(result) };
    }),

  /** Providers and institution leaders: inspect the shared evidence record. */
  listEvidence: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      domain: z.enum(["leadership", "workforce", "activation", "equipment", "clinical_governance", "quality_improvement", "resusgps", "training"]).optional(),
      status: z.enum(["draft", "submitted", "accepted", "rejected", "expired", "superseded"]).optional(),
    }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const predicates = [eq(iersEvidenceRecords.institutionId, input.institutionId)];
      if (input.domain) predicates.push(eq(iersEvidenceRecords.domain, input.domain));
      if (input.status) predicates.push(eq(iersEvidenceRecords.status, input.status));
      return db
        .select()
        .from(iersEvidenceRecords)
        .where(and(...predicates))
        .orderBy(desc(iersEvidenceRecords.createdAt));
    }),

  /** Institution leaders: accept or reject evidence; providers cannot self-approve. */
  reviewEvidence: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      evidenceId: z.number().int().positive(),
      status: z.enum(["accepted", "rejected", "expired", "superseded"]),
      reviewNote: z.string().trim().min(2).max(2000),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.evidence.review");
      const access = await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      if (access.kind === "provider" && !LEAD_ROLES.includes(access.membership?.responsibilityRole as ResponsibilityRole)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution leader can review evidence." });
      }
      const [evidence] = await db
        .select({ id: iersEvidenceRecords.id })
        .from(iersEvidenceRecords)
        .where(and(eq(iersEvidenceRecords.id, input.evidenceId), eq(iersEvidenceRecords.institutionId, input.institutionId)))
        .limit(1);
      if (!evidence) throw new TRPCError({ code: "NOT_FOUND", message: "Evidence record not found." });
      await db
        .update(iersEvidenceRecords)
        .set({ status: input.status, reviewedByUserId: ctx.user.id, reviewedAt: new Date(), reviewNote: input.reviewNote, updatedAt: new Date() })
        .where(eq(iersEvidenceRecords.id, input.evidenceId));
      return { success: true, status: input.status };
    }),

  /** Providers and institution leaders: create a named action from any readiness gap. */
  createAction: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      sourceType: z.enum(["evidence", "activation", "equipment", "care_signal", "code_signal", "incident", "drill", "manual"]).default("manual"),
      sourceId: z.number().int().positive().optional(),
      title: z.string().trim().min(3).max(255),
      gapDescription: z.string().trim().min(5).max(5000),
      ownerUserId: z.number().int().positive().optional(),
      priority: z.enum(["critical", "high", "medium", "low"]).default("medium"),
      dueDate: z.coerce.date().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.actions.operate");
      const access = await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const ownerUserId = access.kind === "provider" ? ctx.user.id : input.ownerUserId ?? null;
      const result = await db.insert(iersActionItems).values({
        institutionId: input.institutionId,
        sourceType: input.sourceType,
        sourceId: input.sourceId ?? null,
        title: input.title,
        gapDescription: input.gapDescription,
        ownerUserId,
        priority: input.priority,
        dueDate: input.dueDate ?? defaultDueDate(),
        createdByUserId: ctx.user.id,
      });
      return { success: true, actionId: insertIdOf(result) };
    }),

  /** Shared action queue; providers see their own work, leaders see the institution queue. */
  listActions: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), status: z.enum(["open", "in_progress", "blocked", "awaiting_verification", "closed", "cancelled"]).optional() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      const access = await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const predicates = [eq(iersActionItems.institutionId, input.institutionId)];
      if (input.status) predicates.push(eq(iersActionItems.status, input.status));
      if (access.kind === "provider") {
        predicates.push(or(eq(iersActionItems.ownerUserId, ctx.user.id), eq(iersActionItems.createdByUserId, ctx.user.id)) as any);
      }
      const now = new Date();
      const rows = await db.select().from(iersActionItems).where(and(...predicates)).orderBy(desc(iersActionItems.updatedAt));
      return rows.map(row => withDueState(row, now));
    }),

  /** Owner or institution leader updates progress and documents closure evidence. */
  updateAction: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      actionId: z.number().int().positive(),
      status: z.enum(["open", "in_progress", "blocked", "awaiting_verification", "closed", "cancelled"]),
      closureNote: z.string().trim().max(2000).optional(),
      closureEvidenceId: z.number().int().positive().optional(),
      /** Leaders only: hand the action to another active member. */
      ownerUserId: z.number().int().positive().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.actions.operate");
      const access = await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const [action] = await db.select().from(iersActionItems).where(and(eq(iersActionItems.id, input.actionId), eq(iersActionItems.institutionId, input.institutionId))).limit(1);
      if (!action) throw new TRPCError({ code: "NOT_FOUND", message: "Action item not found." });
      const isLeader = access.kind === "institution_admin" || LEAD_ROLES.includes(access.membership?.responsibilityRole as ResponsibilityRole);
      if (!isLeader && action.ownerUserId !== ctx.user.id && action.createdByUserId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only the action owner or institution leader can update this action." });
      }
      const closed = input.status === "closed";
      if (closed && !isLeader) throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution leader can verify and close an action." });
      if (closed && !input.closureNote?.trim()) throw new TRPCError({ code: "BAD_REQUEST", message: "Document closure evidence before closing an action." });
      const reassigned = input.ownerUserId !== undefined && input.ownerUserId !== action.ownerUserId;
      if (reassigned) {
        if (!isLeader) throw new TRPCError({ code: "FORBIDDEN", message: "Only an institution leader can reassign an action." });
        // A leader can always take an action on themselves; anyone else must be an active member.
        if (input.ownerUserId !== ctx.user.id) await assertActionOwnersAreMembers(db, input.institutionId, [input.ownerUserId!]);
      }
      await db.update(iersActionItems).set({
        ownerUserId: reassigned ? input.ownerUserId! : action.ownerUserId,
        status: input.status,
        closureNote: input.closureNote || action.closureNote,
        closureEvidenceId: input.closureEvidenceId ?? action.closureEvidenceId,
        closedByUserId: closed ? ctx.user.id : action.closedByUserId,
        closedAt: closed ? new Date() : action.closedAt,
        updatedAt: new Date(),
      }).where(eq(iersActionItems.id, action.id));
      if (reassigned) await notifyActionOwners(db, input.institutionId, ctx.user.id, [{ ownerUserId: input.ownerUserId!, title: action.title, dueDate: action.dueDate }]);
      return { success: true, status: input.status };
    }),

  /** Active members an action can be assigned to, for the debrief and the action queue. */
  listActionOwners: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      await assertInstitutionOrMember(db, ctx.user, input.institutionId);
      const rows = await db
        .select({ userId: institutionMemberships.userId, name: users.name, responsibilityRole: institutionMemberships.responsibilityRole })
        .from(institutionMemberships)
        .innerJoin(users, eq(users.id, institutionMemberships.userId))
        .where(and(
          eq(institutionMemberships.institutionalAccountId, input.institutionId),
          eq(institutionMemberships.membershipStatus, "active"),
          isNotNull(institutionMemberships.userId),
        ))
        .orderBy(asc(users.name));
      return rows.map((row) => ({
        userId: row.userId as number,
        name: row.name?.trim() || `Member #${row.userId}`,
        responsibilityRole: row.responsibilityRole,
      }));
    }),

  /** Institution admin/coordinator: monitor active and recent activations for the facility. */
  listInstitutionActivations: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), limit: z.number().int().min(1).max(100).default(25) }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      const actScope = await assertInstitutionScope(db, ctx.user, input.institutionId, "iers");
      const actDeptNames = await departmentNamesForScope(db, actScope);
      try {
        const activationRows = await db
          .select()
          .from(iersActivationEvents)
          .where(eq(iersActivationEvents.institutionalAccountId, input.institutionId))
          .orderBy(desc(iersActivationEvents.triggeredAt))
          .limit(actDeptNames == null ? input.limit : 500);
        const visibleRows = actDeptNames == null
          ? activationRows
          : activationRows.filter(row => actDeptNames.some(name => departmentLabelsMatch(name, row.department))).slice(0, input.limit);
        // Everyone on the shift team is paged, accepted or not. Say how many had not accepted their role when it started.
        const snapshotRows = visibleRows.length === 0 ? [] : await db
          .select({ activationEventId: iersActivationTeamSnapshots.activationEventId, providerUserId: iersActivationTeamSnapshots.providerUserId, assignmentStatus: iersActivationTeamSnapshots.assignmentStatus })
          .from(iersActivationTeamSnapshots)
          .where(inArray(iersActivationTeamSnapshots.activationEventId, visibleRows.map(row => row.id)));
        const answers = summarizeRoleAnswers(snapshotRows);
        return visibleRows.map(row => ({ ...row, pagedCount: answers.get(row.id)?.paged ?? 0, notYetAcceptedCount: answers.get(row.id)?.notYetAccepted ?? 0 }));
      } catch (error) {
        if (isMissingTableError(error, "iersActivationEvents")) return [];
        throw error;
      }
    }),

  /** Provider: list activations they must acknowledge or respond to. */
  getMyActivations: protectedProcedure.query(async ({ ctx }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
    try {
      const rows = await db
        .select({
          id: iersActivationEvents.id,
          institutionalAccountId: iersActivationEvents.institutionalAccountId,
          activationType: iersActivationEvents.activationType,
          priority: iersActivationEvents.priority,
          location: iersActivationEvents.location,
          bedNumber: iersActivationEvents.bedNumber,
          department: iersActivationEvents.department,
          teamId: iersActivationEvents.teamId,
          caseQrNonce: iersActivationEvents.caseQrNonce,
          status: iersActivationEvents.status,
          triggeredAt: iersActivationEvents.triggeredAt,
          firstAcknowledgedAt: iersActivationEvents.firstAcknowledgedAt,
          atSceneAt: iersActivationEvents.atSceneAt,
          membershipId: iersActivationResponders.membershipId,
          responderStatus: iersActivationResponders.notificationStatus,
          receivedAt: iersActivationResponders.receivedAt,
          caseJoinedAt: iersActivationResponders.caseJoinedAt,
          acknowledgedAt: iersActivationResponders.acknowledgedAt,
          responseAt: iersActivationResponders.responseAt,
          atSceneResponderAt: iersActivationResponders.atSceneAt,
          companyName: institutionalAccounts.companyName,
        })
        .from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .innerJoin(institutionalAccounts, eq(institutionalAccounts.id, iersActivationEvents.institutionalAccountId))
        .where(and(
          eq(iersActivationResponders.userId, ctx.user.id),
          inArray(iersActivationEvents.status, ["notifying", "acknowledged", "responding", "at_scene", "stabilized", "debrief_pending"]),
          // An activation nobody closed within a day is history (or a drill), not something to respond to now.
          gte(iersActivationEvents.triggeredAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
        ))
        .orderBy(desc(iersActivationEvents.triggeredAt))
        .limit(20);
      if (rows.length > 0) {
        await assertCurrentClinicalLicence(db, ctx.user.id);
      }
      return rows.map((row) => ({
        ...row,
        caseQrAvailable: Boolean(row.caseQrNonce),
        caseLinked: Boolean(row.caseJoinedAt),
      }));
    } catch (error) {
      if (isMissingTableError(error, "iersActivationEvents")) return [];
      throw error;
    }
  }),

  /** Provider: inspect the linked activation case, resources, arrivals, and QR only after joining or generating it. */
  getMyActivationCase: protectedProcedure
    .input(z.object({ activationEventId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [row] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .where(and(eq(iersActivationResponders.activationEventId, input.activationEventId), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "You are not assigned to this activation." });
      const [membership] = await db.select({ id: institutionMemberships.id }).from(institutionMemberships).where(and(
        eq(institutionMemberships.institutionalAccountId, row.event.institutionalAccountId),
        eq(institutionMemberships.userId, ctx.user.id),
        eq(institutionMemberships.membershipStatus, "active"),
      )).limit(1);
      if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "An active institutional membership is required to view this activation case." });
      await assertCurrentClinicalLicence(db, ctx.user.id);
      const [generatedSnapshot] = await db.select().from(iersActivationTeamSnapshots).where(and(
        eq(iersActivationTeamSnapshots.activationEventId, input.activationEventId),
        eq(iersActivationTeamSnapshots.providerUserId, ctx.user.id),
      )).orderBy(desc(iersActivationTeamSnapshots.id)).limit(1);
      const assignments = row.event.teamId ? await db.select().from(iersShiftRoleAssignments).where(and(eq(iersShiftRoleAssignments.teamId, row.event.teamId), eq(iersShiftRoleAssignments.providerUserId, ctx.user.id), eq(iersShiftRoleAssignments.assignmentStatus, "accepted"))) : [];
      const myAssignment = assignments.find((assignment) => assignment.roleScope === "ertl") ?? assignments.find((assignment) => assignment.roleScope === "utl") ?? assignments.find((assignment) => assignment.roleScope === "ert_member");
      const linked = Boolean(row.responder.caseJoinedAt) || row.event.caseQrGeneratedByUserId === ctx.user.id;
      const resources = await db.select().from(iersActivationResources).where(eq(iersActivationResources.activationEventId, input.activationEventId)).orderBy(iersActivationResources.status, iersActivationResources.id);
      const arrivals = await db.select().from(iersActivationArrivals).where(eq(iersActivationArrivals.activationEventId, input.activationEventId)).orderBy(iersActivationArrivals.occurredAt);
      const snapshotMembers = await db.select({ providerUserId: iersActivationTeamSnapshots.providerUserId, providerName: users.name, roleScope: iersActivationTeamSnapshots.roleScope, roleKey: iersActivationTeamSnapshots.roleKey }).from(iersActivationTeamSnapshots).innerJoin(users, eq(users.id, iersActivationTeamSnapshots.providerUserId)).where(eq(iersActivationTeamSnapshots.activationEventId, input.activationEventId));
      const teamMembers = [...new Map(snapshotMembers.map((member) => [member.providerUserId, { ...member, providerName: member.providerName ?? `Provider #${member.providerUserId}` }])).values()];
      return {
        activationEventId: row.event.id,
        location: row.event.location,
        bedNumber: row.event.bedNumber,
        department: row.event.department,
        activationType: row.event.activationType,
        status: row.event.status,
        teamId: row.event.teamId,
        teamVersion: row.event.teamVersion,
        responderStatus: row.responder.notificationStatus,
        myAtSceneAt: row.responder.atSceneAt,
        caseLinked: linked,
        caseQrAvailable: Boolean(row.event.caseQrNonce),
        caseToken: linked && row.event.caseQrNonce ? createActivationQrToken(row.event.id, row.event.caseQrNonce) : null,
        myRoleScope: generatedSnapshot?.roleScope ?? myAssignment?.roleScope ?? null,
        myRoleKey: generatedSnapshot?.roleKey ?? myAssignment?.roleKey ?? null,
        assignmentId: myAssignment?.id ?? null,
        resources: resources.map((resource) => ({ ...resource, claimedByMe: resource.claimedByUserId === ctx.user.id })),
        arrivals,
        teamMembers,
      };
    }),

  /** First responding provider creates the case QR; later calls return the same signed case token. */
  generateCaseQr: protectedProcedure
    .input(z.object({ activationEventId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [row] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .where(and(eq(iersActivationResponders.activationEventId, input.activationEventId), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "You are not assigned to this activation." });
      if (["closed", "cancelled", "false_alarm"].includes(row.event.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "This activation case is closed." });
      if (!row.responder.responseAt && !row.responder.atSceneAt) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Mark that you are responding before generating the case QR." });
      }
      const [firstResponder] = await db.select({ userId: iersActivationResponders.userId }).from(iersActivationResponders).where(and(
        eq(iersActivationResponders.activationEventId, input.activationEventId),
        isNotNull(iersActivationResponders.responseAt),
      )).orderBy(asc(iersActivationResponders.responseAt), asc(iersActivationResponders.id)).limit(1);
      const [currentQrState] = await db.select({ caseQrNonce: iersActivationEvents.caseQrNonce, caseQrGeneratedByUserId: iersActivationEvents.caseQrGeneratedByUserId }).from(iersActivationEvents).where(eq(iersActivationEvents.id, input.activationEventId)).limit(1);
      if (currentQrState?.caseQrNonce && currentQrState.caseQrGeneratedByUserId !== ctx.user.id) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Scan the case QR from ResusGPS to join this activation." });
      if (firstResponder && firstResponder.userId !== ctx.user.id && !currentQrState?.caseQrNonce) {
        throw new TRPCError({ code: "FORBIDDEN", message: "The first responding provider generates the case QR." });
      }
      const [membership] = await db.select({ id: institutionMemberships.id }).from(institutionMemberships).where(and(
        eq(institutionMemberships.institutionalAccountId, row.event.institutionalAccountId),
        eq(institutionMemberships.userId, ctx.user.id),
        eq(institutionMemberships.membershipStatus, "active"),
      )).limit(1);
      if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "An active institutional membership is required." });
      await assertCurrentClinicalLicence(db, ctx.user.id);
      const nonce = currentQrState?.caseQrNonce ?? createActivationQrNonce();
      const now = new Date();
      let generatedNewQr = false;
      if (!currentQrState?.caseQrNonce) {
        await db.update(iersActivationEvents).set({ caseQrNonce: nonce, caseQrGeneratedByUserId: ctx.user.id, caseQrGeneratedAt: now, updatedAt: now }).where(and(eq(iersActivationEvents.id, input.activationEventId), isNull(iersActivationEvents.caseQrNonce)));
        const [persistedQrState] = await db.select({ caseQrNonce: iersActivationEvents.caseQrNonce, caseQrGeneratedByUserId: iersActivationEvents.caseQrGeneratedByUserId }).from(iersActivationEvents).where(eq(iersActivationEvents.id, input.activationEventId)).limit(1);
        generatedNewQr = persistedQrState?.caseQrNonce === nonce && persistedQrState.caseQrGeneratedByUserId === ctx.user.id;
      }
      if (generatedNewQr) {
        await appendTimeline(db, { activationEventId: input.activationEventId, institutionalAccountId: row.event.institutionalAccountId, actorUserId: ctx.user.id, eventType: "case_qr_generated", fromStatus: row.event.status, note: "The first responding provider generated the case QR from ResusGPS." });
      }
      const [currentEvent] = await db.select({ caseQrNonce: iersActivationEvents.caseQrNonce }).from(iersActivationEvents).where(eq(iersActivationEvents.id, input.activationEventId)).limit(1);
      if (!currentEvent?.caseQrNonce) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "The activation case QR could not be generated." });
      await db.update(iersActivationResponders).set({ caseJoinedAt: row.responder.caseJoinedAt ?? now, caseJoinMethod: row.responder.caseJoinMethod ?? "activation_assignment", updatedAt: now }).where(eq(iersActivationResponders.id, row.responder.id));
      return { success: true, activationEventId: row.event.id, caseToken: createActivationQrToken(row.event.id, currentEvent.caseQrNonce) };
    }),

  /** Authenticated ERT member scans the case QR to join the same activation and record arrival. */
  joinByCaseQr: protectedProcedure
    .input(z.object({ caseToken: z.string().trim().min(20).max(512) }))
    .mutation(async ({ ctx, input }) => {
      const parsed = parseActivationQrToken(input.caseToken);
      if (!parsed) throw new TRPCError({ code: "BAD_REQUEST", message: "This case QR is invalid or expired." });
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [row] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .where(and(eq(iersActivationEvents.id, parsed.activationEventId), eq(iersActivationEvents.caseQrNonce, parsed.nonce), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      if (!row) throw new TRPCError({ code: "FORBIDDEN", message: "This case QR does not belong to an activation assigned to you." });
      if (["closed", "cancelled", "false_alarm"].includes(row.event.status)) throw new TRPCError({ code: "BAD_REQUEST", message: "This activation case is closed." });
      if (!["received", "acknowledged"].includes(row.responder.notificationStatus)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Confirm that you received the activation before joining the case QR." });
      const [membership] = await db.select({ id: institutionMemberships.id }).from(institutionMemberships).where(and(
        eq(institutionMemberships.institutionalAccountId, row.event.institutionalAccountId),
        eq(institutionMemberships.userId, ctx.user.id),
        eq(institutionMemberships.membershipStatus, "active"),
      )).limit(1);
      if (!membership) throw new TRPCError({ code: "FORBIDDEN", message: "An active institutional membership is required to join this case." });
      await assertCurrentClinicalLicence(db, ctx.user.id);
      const [snapshot] = await db.select().from(iersActivationTeamSnapshots).where(and(
        eq(iersActivationTeamSnapshots.activationEventId, row.event.id),
        eq(iersActivationTeamSnapshots.providerUserId, ctx.user.id),
      )).orderBy(desc(iersActivationTeamSnapshots.id)).limit(1);
      const now = new Date();
      await db.update(iersActivationResponders).set({ notificationStatus: "acknowledged", receivedAt: row.responder.receivedAt ?? now, acknowledgedAt: row.responder.acknowledgedAt ?? now, responseAt: row.responder.responseAt ?? now, caseJoinedAt: row.responder.caseJoinedAt ?? now, caseJoinMethod: "qr_scan", atSceneAt: row.responder.atSceneAt ?? now, updatedAt: now }).where(eq(iersActivationResponders.id, row.responder.id));
      await recordArrivalIfMissing(db, { activationEventId: row.event.id, institutionId: row.event.institutionalAccountId, teamId: row.event.teamId, roleSnapshotId: snapshot?.id ?? null, providerUserId: ctx.user.id, roleKey: snapshot?.roleKey ?? null, arrivalType: "qr_scan", recordedByUserId: ctx.user.id });
      await db.update(iersActivationEvents).set({ status: "at_scene", firstResponderAt: row.event.firstResponderAt ?? now, atSceneAt: row.event.atSceneAt ?? now, updatedAt: now }).where(eq(iersActivationEvents.id, row.event.id));
      await appendTimeline(db, { activationEventId: row.event.id, institutionalAccountId: row.event.institutionalAccountId, actorUserId: ctx.user.id, eventType: "case_qr_scanned", fromStatus: row.event.status, toStatus: "at_scene", note: "Authenticated ERT member scanned the case QR and arrival was recorded." });
      return { success: true, activationEventId: row.event.id, status: "at_scene" as const, caseToken: input.caseToken };
    }),

  /** Assigned responder claims one needed resource; the need remains visible until arrival. */
  claimActivationResource: protectedProcedure
    .input(z.object({ resourceId: z.number().int().positive(), quantity: z.number().int().min(1).max(99).optional(), note: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [resource] = await db.select().from(iersActivationResources).where(eq(iersActivationResources.id, input.resourceId)).limit(1);
      if (!resource) throw new TRPCError({ code: "NOT_FOUND", message: "Activation resource not found." });
      const [assignment] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders).innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId)).where(and(eq(iersActivationResponders.activationEventId, resource.activationEventId), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      if (!assignment || !["received", "acknowledged"].includes(assignment.responder.notificationStatus)) throw new TRPCError({ code: "FORBIDDEN", message: "Only an acknowledged activation responder can claim a resource." });
      await assertCurrentClinicalLicence(db, ctx.user.id);
      if (resource.status !== "needed") throw new TRPCError({ code: "CONFLICT", message: "This resource is already claimed or resolved." });
      const now = new Date();
      await db.update(iersActivationResources).set({ status: "claimed", quantity: input.quantity ?? resource.quantity, claimedByUserId: ctx.user.id, claimedAt: now, note: input.note ?? resource.note, updatedAt: now }).where(and(eq(iersActivationResources.id, resource.id), eq(iersActivationResources.status, "needed")));
      await appendTimeline(db, { activationEventId: resource.activationEventId, institutionalAccountId: resource.institutionId, actorUserId: ctx.user.id, eventType: "activation_resource_claimed", fromStatus: assignment.event.status, note: `${resource.label} claimed for the activation.` });
      return { success: true, status: "claimed" as const };
    }),

  /** A claimant or accepted ERTL/UTL records that a resource arrived. */
  markActivationResourceArrived: protectedProcedure
    .input(z.object({ resourceId: z.number().int().positive(), note: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [resource] = await db.select().from(iersActivationResources).where(eq(iersActivationResources.id, input.resourceId)).limit(1);
      if (!resource) throw new TRPCError({ code: "NOT_FOUND", message: "Activation resource not found." });
      const [assignment] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders).innerJoin(iersActivationEvents, eq(iersActivationEvents.id, resource.activationEventId)).where(and(eq(iersActivationResponders.activationEventId, resource.activationEventId), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      if (!assignment) throw new TRPCError({ code: "FORBIDDEN", message: "Only an activation responder can record resource arrival." });
      await assertCurrentClinicalLicence(db, ctx.user.id);
      const canRecord = resource.claimedByUserId === ctx.user.id || ["ert_leader", "unit_team_leader"].includes(assignment.responder.responsibilityRole);
      if (!canRecord) throw new TRPCError({ code: "FORBIDDEN", message: "Only the claimant, UTL, or ERTL can record resource arrival." });
      if (!["claimed", "in_transit"].includes(resource.status)) throw new TRPCError({ code: "CONFLICT", message: "This resource is not awaiting arrival." });
      const now = new Date();
      await db.update(iersActivationResources).set({ status: "arrived", arrivedAt: now, arrivalRecordedByUserId: ctx.user.id, note: input.note ?? resource.note, updatedAt: now }).where(eq(iersActivationResources.id, resource.id));
      await appendTimeline(db, { activationEventId: resource.activationEventId, institutionalAccountId: resource.institutionId, actorUserId: ctx.user.id, eventType: "activation_resource_arrived", fromStatus: assignment.event.status, note: `${resource.label} arrival recorded.` });
      return { success: true, status: "arrived" as const };
    }),

  /** Provider: record self, witnessed, or post-QR arrival for an assigned ERT member. */
  recordActivationArrival: protectedProcedure
    .input(z.object({ activationEventId: z.number().int().positive(), providerUserId: z.number().int().positive().optional(), arrivalType: z.enum(["self", "witnessed"]), note: z.string().trim().max(1000).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const targetUserId = input.providerUserId ?? ctx.user.id;
      const [actor] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders).innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId)).where(and(eq(iersActivationResponders.activationEventId, input.activationEventId), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      const [target] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders).innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId)).where(and(eq(iersActivationResponders.activationEventId, input.activationEventId), eq(iersActivationResponders.userId, targetUserId))).limit(1);
      if (!actor || !target) throw new TRPCError({ code: "FORBIDDEN", message: "Only assigned activation responders can record this arrival." });
      if (target.responder.notificationStatus === "declined" || target.responder.notificationStatus === "timed_out") throw new TRPCError({ code: "CONFLICT", message: "A provider who declined or timed out cannot be recorded as arrived without a new response." });
      if (target.responder.atSceneAt) {
        return { success: true, status: "at_scene" as const, providerUserId: targetUserId, idempotent: true };
      }
      if (input.arrivalType === "self" && targetUserId !== ctx.user.id) throw new TRPCError({ code: "BAD_REQUEST", message: "Self arrival can only be recorded for your own provider account." });
      const actorCanWitness = actor.responder.userId === targetUserId || Boolean(actor.responder.atSceneAt) || ["ert_leader", "unit_team_leader"].includes(actor.responder.responsibilityRole);
      if (!actorCanWitness) throw new TRPCError({ code: "FORBIDDEN", message: "You must be at scene or hold the UTL/ERTL role to record another member's arrival." });
      await assertCurrentClinicalLicence(db, ctx.user.id);
      const [snapshot] = await db.select().from(iersActivationTeamSnapshots).where(and(eq(iersActivationTeamSnapshots.activationEventId, input.activationEventId), eq(iersActivationTeamSnapshots.providerUserId, targetUserId))).orderBy(desc(iersActivationTeamSnapshots.id)).limit(1);
      const now = new Date();
      await db.update(iersActivationResponders).set({
        atSceneAt: target.responder.atSceneAt ?? now,
        updatedAt: now,
      }).where(eq(iersActivationResponders.id, target.responder.id));
      await recordArrivalIfMissing(db, { activationEventId: input.activationEventId, institutionId: target.event.institutionalAccountId, teamId: target.event.teamId, roleSnapshotId: snapshot?.id ?? null, providerUserId: targetUserId, roleKey: snapshot?.roleKey ?? null, arrivalType: input.arrivalType, recordedByUserId: ctx.user.id, note: input.note ?? null });
      await db.update(iersActivationEvents).set({ status: "at_scene", firstResponderAt: target.event.firstResponderAt ?? now, atSceneAt: target.event.atSceneAt ?? now, updatedAt: now }).where(eq(iersActivationEvents.id, input.activationEventId));
      await appendTimeline(db, { activationEventId: input.activationEventId, institutionalAccountId: target.event.institutionalAccountId, actorUserId: ctx.user.id, eventType: input.arrivalType === "self" ? "responder_arrival_recorded" : "responder_arrival_witnessed", fromStatus: target.event.status, toStatus: "at_scene", note: input.note ?? null, metadata: { providerUserId: targetUserId, arrivalType: input.arrivalType } });
      return { success: true, status: "at_scene" as const, providerUserId: targetUserId };
    }),

  /** Provider: record that the activation alert was received without accepting response duty yet. */
  receiveActivation: protectedProcedure
    .input(z.object({ activationEventId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [assignment] = await db.select({ responder: iersActivationResponders, event: iersActivationEvents }).from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .where(and(eq(iersActivationResponders.activationEventId, input.activationEventId), eq(iersActivationResponders.userId, ctx.user.id))).limit(1);
      if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "No responder assignment found for this activation." });
      const continuityDecision = await assertInstitutionProductCapability(db, assignment.event.institutionalAccountId, "iers", "iers.activation.respond");
      assertIersActivationContinuity(continuityDecision);
      if (["closed", "cancelled", "false_alarm"].includes(assignment.event.status)) {
        throw new TRPCError({ code: "CONFLICT", message: "This activation is already terminal; receipt cannot be added." });
      }
      if (assignment.responder.notificationStatus === "declined") throw new TRPCError({ code: "BAD_REQUEST", message: "This activation response was declined." });
      if (["received", "acknowledged"].includes(assignment.responder.notificationStatus)) {
        return { success: true, status: assignment.responder.notificationStatus as "received" | "acknowledged", idempotent: true };
      }
      const now = new Date();
      await db.update(iersActivationResponders).set({ notificationStatus: "received", receivedAt: assignment.responder.receivedAt ?? now, updatedAt: now }).where(eq(iersActivationResponders.id, assignment.responder.id));
      await appendTimeline(db, { activationEventId: input.activationEventId, institutionalAccountId: assignment.event.institutionalAccountId, actorUserId: ctx.user.id, eventType: "responder_notification_received", fromStatus: assignment.event.status, note: "Provider confirmed receipt of the activation alert." });
      return { success: true, status: "received" as const };
    }),

  /** Provider: acknowledge or decline their responder assignment. */
  acknowledge: protectedProcedure
    .input(z.object({ activationEventId: z.number().int().positive(), accept: z.boolean(), reason: z.string().trim().max(500).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });

      const [assignment] = await db
        .select({ responder: iersActivationResponders, event: iersActivationEvents })
        .from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .where(and(
          eq(iersActivationResponders.activationEventId, input.activationEventId),
          eq(iersActivationResponders.userId, ctx.user.id),
        ))
        .limit(1);
      if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "No responder assignment found for this activation." });
      const continuityDecision = await assertInstitutionProductCapability(db, assignment.event.institutionalAccountId, "iers", "iers.activation.respond");
      assertIersActivationContinuity(continuityDecision);
      if (["closed", "cancelled", "false_alarm"].includes(assignment.event.status)) {
        throw new TRPCError({ code: "CONFLICT", message: "This activation is already terminal; acknowledgement cannot be changed." });
      }
      if (!input.accept && !input.reason) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Provide a reason when declining an activation assignment." });
      }
      if (input.accept && assignment.responder.notificationStatus === "acknowledged") {
        return { success: true, status: "acknowledged" as const, idempotent: true };
      }
      if (!input.accept && assignment.responder.notificationStatus === "declined") {
        return { success: true, status: "declined" as const, idempotent: true };
      }

      const now = new Date();
      if (input.accept) {
        await assertCurrentClinicalLicence(db, ctx.user.id);
        await db
          .update(iersActivationResponders)
          .set({ notificationStatus: "acknowledged", receivedAt: assignment.responder.receivedAt ?? now, acknowledgedAt: now, responseAt: assignment.responder.responseAt, updatedAt: now })
          .where(eq(iersActivationResponders.id, assignment.responder.id));
        await db
          .update(iersActivationEvents)
          .set({ status: "acknowledged", firstAcknowledgedAt: assignment.event.firstAcknowledgedAt ?? now, updatedAt: now })
          .where(and(eq(iersActivationEvents.id, input.activationEventId), inArray(iersActivationEvents.status, ["notifying", "failed_escalation"])));
        await appendTimeline(db, {
          activationEventId: input.activationEventId,
          institutionalAccountId: assignment.event.institutionalAccountId,
          actorUserId: ctx.user.id,
          eventType: "responder_acknowledged",
          fromStatus: assignment.event.status,
          toStatus: "acknowledged",
        });
      } else {
        await db
          .update(iersActivationResponders)
          .set({ notificationStatus: "declined", declinedAt: now, declineReason: input.reason || "No reason provided", updatedAt: now })
          .where(eq(iersActivationResponders.id, assignment.responder.id));
        await appendTimeline(db, {
          activationEventId: input.activationEventId,
          institutionalAccountId: assignment.event.institutionalAccountId,
          actorUserId: ctx.user.id,
          eventType: "responder_declined",
          fromStatus: assignment.event.status,
          note: input.reason || "No reason provided",
        });
      }
      return { success: true, status: input.accept ? "acknowledged" : "declined" };
    }),

  /** Provider: record that they are responding or have arrived at the scene. */
  markResponse: protectedProcedure
    .input(z.object({ activationEventId: z.number().int().positive(), state: z.enum(["responding", "at_scene"]) }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const [assignment] = await db
        .select({ responder: iersActivationResponders, event: iersActivationEvents })
        .from(iersActivationResponders)
        .innerJoin(iersActivationEvents, eq(iersActivationEvents.id, iersActivationResponders.activationEventId))
        .where(and(
          eq(iersActivationResponders.activationEventId, input.activationEventId),
          eq(iersActivationResponders.userId, ctx.user.id),
        ))
        .limit(1);
      if (!assignment) throw new TRPCError({ code: "NOT_FOUND", message: "No responder assignment found for this activation." });
      const continuityDecision = await assertInstitutionProductCapability(db, assignment.event.institutionalAccountId, "iers", "iers.activation.respond");
      assertIersActivationContinuity(continuityDecision);
      if (!["acknowledged", "received"].includes(assignment.responder.notificationStatus)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Confirm receipt and acknowledge the responder assignment before recording response." });
      }
      if (!canAdvanceIersActivation(assignment.event.status, input.state)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot move activation from ${assignment.event.status} to ${input.state}.` });
      }
      await assertCurrentClinicalLicence(db, ctx.user.id);

      const now = new Date();
      await db
        .update(iersActivationResponders)
        .set({
          responseAt: assignment.responder.responseAt ?? now,
          atSceneAt: input.state === "at_scene" ? now : assignment.responder.atSceneAt,
          updatedAt: now,
        })
        .where(eq(iersActivationResponders.id, assignment.responder.id));
      await db
        .update(iersActivationEvents)
        .set({
          status: input.state,
          firstResponderAt: assignment.event.firstResponderAt ?? now,
          atSceneAt: input.state === "at_scene" ? assignment.event.atSceneAt ?? now : assignment.event.atSceneAt,
          updatedAt: now,
        })
        .where(eq(iersActivationEvents.id, input.activationEventId));
      if (input.state === "at_scene") {
        const [snapshot] = await db.select().from(iersActivationTeamSnapshots).where(and(eq(iersActivationTeamSnapshots.activationEventId, input.activationEventId), eq(iersActivationTeamSnapshots.providerUserId, ctx.user.id))).orderBy(desc(iersActivationTeamSnapshots.id)).limit(1);
        await recordArrivalIfMissing(db, { activationEventId: input.activationEventId, institutionId: assignment.event.institutionalAccountId, teamId: assignment.event.teamId, roleSnapshotId: snapshot?.id ?? null, providerUserId: ctx.user.id, roleKey: snapshot?.roleKey ?? assignment.responder.responsibilityRole, arrivalType: "self", recordedByUserId: ctx.user.id });
      }
      await appendTimeline(db, {
        activationEventId: input.activationEventId,
        institutionalAccountId: assignment.event.institutionalAccountId,
        actorUserId: ctx.user.id,
        eventType: input.state === "at_scene" ? "responder_at_scene" : "responder_responding",
        fromStatus: assignment.event.status,
        toStatus: input.state,
      });
      return { success: true, status: input.state };
    }),

  /** ERTL/coordinator or institution admin: advance the activation loop. */
  advance: protectedProcedure
    .input(z.object({
      institutionId: z.number().int().positive(),
      activationEventId: z.number().int().positive(),
      state: z.enum(["notifying", "stabilized", "recovered", "debrief_pending", "closed", "cancelled", "false_alarm"]),
      note: z.string().trim().max(2000).optional(),
      /** Optional when closing: what went well and what to fix. Each fix becomes an owned action item. */
      debrief: structuredDebriefSchema.optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      const continuityDecision = await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.activation.operate");
      assertIersActivationContinuity(continuityDecision);
      const event = await assertActivationEventOperator(db, ctx.user, input.institutionId, input.activationEventId);
      const isInstitutionAdmin = await hasInstitutionAdminAccess(db, ctx.user, input.institutionId);
      if (!isInstitutionAdmin) await assertCurrentClinicalLicence(db, ctx.user.id);
      if (!canAdvanceIersActivation(event.status, input.state)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Cannot move activation from ${event.status} to ${input.state}.` });
      }
      if (input.state === "closed" && !input.note?.trim()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Document the debrief finding before closing the activation." });
      }
      if (input.state === "closed" && input.debrief) {
        await assertActionOwnersAreMembers(db, input.institutionId, namedDebriefOwners(structuredDebriefSchema.parse(input.debrief), ctx.user.id));
      }
      const callingOff = input.state === "cancelled" || input.state === "false_alarm";
      if (callingOff && !input.note?.trim()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Say why the activation is being called off." });
      }

      const now = new Date();
      const timestamps: Record<string, Date> = {};
      if (input.state === "stabilized") timestamps.stabilizedAt = now;
      if (input.state === "closed") timestamps.closedAt = now;
      await db
        .update(iersActivationEvents)
        .set({
          status: input.state as ActivationStatus,
          ...timestamps,
          closedByUserId: input.state === "closed" ? ctx.user.id : event.closedByUserId,
          cancellationReason: callingOff ? input.note!.trim() : event.cancellationReason,
          updatedAt: now,
        })
        .where(eq(iersActivationEvents.id, event.id));
      await appendTimeline(db, {
        activationEventId: event.id,
        institutionalAccountId: event.institutionalAccountId,
        actorUserId: ctx.user.id,
        eventType: `activation_${input.state}`,
        fromStatus: event.status,
        toStatus: input.state,
        note: input.note || null,
      });
      if (callingOff || input.state === "closed") {
        // Best effort: tell every notified responder's device to dismiss the alert. The database status stays authoritative.
        const responders = await db
          .select({ userId: iersActivationResponders.userId })
          .from(iersActivationResponders)
          .where(eq(iersActivationResponders.activationEventId, event.id));
        void dispatchIersActivationClosurePush(
          db,
          { activationEventId: event.id, status: input.state as "closed" | "cancelled" | "false_alarm", tag: `iers-activation-${event.id}` },
          responders.map((responder) => responder.userId),
        ).catch((error) => console.warn("[IERS] Closure push failed without affecting the activation:", error));
      }
      if (input.state === "closed") {
        // IERMS 1.5: trigger to first responder at the bedside within 3 minutes.
        const timing = computeResponseTiming(event.triggeredAt, event.atSceneAt ?? event.firstResponderAt, IERMS_RESPONSE_TARGET_SECONDS);
        const structured = structuredDebriefSchema.parse(input.debrief ?? {});
        // A structured debrief, or a response that missed or lacks a timing, produces owned actions.
        // A plain-note close with no debrief (e.g. the never-closed list) keeps the old behaviour.
        const actions = input.debrief || timing.metTarget === false
          ? buildDebriefActions({
              institutionId: event.institutionalAccountId,
              sourceType: "activation",
              sourceId: event.id,
              sourceLabel: `activation #${event.id}`,
              debrief: structured,
              timing,
              ownerUserId: ctx.user.id,
              createdByUserId: ctx.user.id,
              now,
            })
          : [];
        if (actions.length) {
          await db.insert(iersActionItems).values(actions);
          await notifyActionOwners(db, event.institutionalAccountId, ctx.user.id, actions);
        }
        await db.insert(iersEvidenceRecords).values({
          institutionId: event.institutionalAccountId,
          domain: "activation",
          criterionCode: "ACT-02",
          title: `Activation response and debrief #${event.id}`,
          evidenceType: "activation",
          description: `Activation ${event.id} completed with status closed. Triggered at ${event.triggeredAt.toISOString()}; first acknowledgement ${event.firstAcknowledgedAt?.toISOString() ?? "not recorded"}; first responder ${event.firstResponderAt?.toISOString() ?? "not recorded"}; arrival ${event.atSceneAt?.toISOString() ?? "not recorded"}. Debrief: ${formatDebriefEvidence({ summary: input.note ?? "", timing, debrief: structured, actionCount: actions.length })}`,
          observedAt: now,
          submittedByUserId: ctx.user.id,
          status: "submitted",
        });
      }
      return { success: true, status: input.state };
    }),

  /** Institution admin, coordinator, or assigned responder: inspect the immutable timeline. */
  getTimeline: protectedProcedure
    .input(z.object({ institutionId: z.number().int().positive(), activationEventId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
      await assertInstitutionProductCapability(db, input.institutionId, "iers", "iers.workspace.read");
      await assertActivationEventOperator(db, ctx.user, input.institutionId, input.activationEventId);
      return db
        .select()
        .from(iersActivationTimeline)
        .where(and(
          eq(iersActivationTimeline.institutionalAccountId, input.institutionId),
          eq(iersActivationTimeline.activationEventId, input.activationEventId),
        ))
        .orderBy(iersActivationTimeline.occurredAt);
    }),
});
