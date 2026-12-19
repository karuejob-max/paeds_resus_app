import { ttlQuery } from "../lib/ttl-cache";
import { getLastSchemaDriftReport } from "../lib/schema-drift";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, gte, inArray, like, lt, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { BLS_DONE_ELSEWHERE_LABEL, BLS_DONE_ELSEWHERE_REASON, blsRefreshDates } from "../lib/bls-done-elsewhere";
import { router, adminProcedure } from "../_core/trpc";
import { getDb, getRecentErrors } from "../db";
import { ENV } from "../_core/env";
import { getMpesaDeploymentMode } from "../lib/mpesa-env";
import { getPremiumAnalyticsReadiness as getPremiumAnalyticsReadiness_ } from "../lib/premium-analytics-readiness";
import {
  users,
  enrollments,
  certificates,
  institutionalAccounts,
  institutionMemberships,
  institutionalStaffMembers,
  cpdAttendees,
  cpdEvents,
  analyticsEvents,
  parentSafeTruthSubmissions,
  clinicalReferrals,
  adminAuditLog,
  resusGPSSessions,
  resusGPSCases,
  careSignalEvents,
  moduleSections,
  courses,
  microCourses,
  microCourseEnrollments,
  fellowshipProgress,
  payments,
  errorTracking,
  supportTickets,
  mpesaWebhookLog,
  adminAlertDispatches,
  instructorMentorships,
} from "../../drizzle/schema";
import {
  listCareSignalFacilities,
  getFacilityCareSignalDashboard,
} from "../services/facility-care-signal.service";
import { runAdminOpsAlerts } from "../lib/admin-ops-alerts";
import {
  syncFellowshipProgressForUser,
  syncFellowshipProgressBatch,
  listProvidersWithoutFellowshipProgress,
} from "../services/fellowship-progress.service";
import { rollingHoursAgo } from "../lib/report-time-windows";
import { rollupAnalyticsLastDays, rollupResusGpsLastDays } from "../lib/admin-analytics-rollup";
import {
  rollupMissionImpact,
  rollupProviderConversionFunnel,
} from "../lib/maturity-kpi-rollups";
import {
  checklistSummary,
  evaluateFellowshipLaunchChecklist,
} from "../../shared/fellowship-launch-checklist";
import { FELLOWSHIP_LAUNCH_READINESS } from "../../shared/fellowship-launch-gate";
import { getAdminPaymentLedger } from "../lib/unified-payment-admin-ledger";
import { loadAdminLifeSupportJourney } from "../lib/admin-life-support-journey";
import { buildTrainingEnrollmentLedgerView } from "../../shared/training-product-taxonomy";
import { resolveSettledRead } from "../lib/section-read";

/** EAT = UTC+3. Report "this month" uses calendar month in EAT per PLATFORM_SOURCE_OF_TRUTH. */
function startOfMonthEAT(year: number, month: number): Date {
  return new Date(Date.UTC(year, month - 1, 1, -3, 0, 0, 0));
}

function endOfMonthEAT(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 0, 20, 59, 59, 999));
}

/** PSOT §18.3 north-star: distinct individual providers with completed payment in rolling 30×24h. */
async function countActivePayingProviders30d(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>
): Promise<number> {
  const since = rollingHoursAgo(30);

  const [paymentRows, microRows] = await Promise.all([
    db
      .selectDistinct({ userId: payments.userId })
      .from(payments)
      .innerJoin(users, eq(payments.userId, users.id))
      .where(
        and(
          eq(payments.status, "completed"),
          gte(payments.createdAt, since),
          eq(users.userType, "individual")
        )
      ),
    db
      .selectDistinct({ userId: microCourseEnrollments.userId })
      .from(microCourseEnrollments)
      .innerJoin(users, eq(microCourseEnrollments.userId, users.id))
      .where(
        and(
          eq(microCourseEnrollments.paymentStatus, "completed"),
          gte(microCourseEnrollments.updatedAt, since),
          eq(users.userType, "individual")
        )
      ),
  ]);

  const ids = new Set<number>();
  for (const row of paymentRows) ids.add(row.userId);
  for (const row of microRows) ids.add(row.userId);
  return ids.size;
}

export const adminStatsRouter = router({
  /** What is waiting for an admin, per area. Drives the badges in the admin sidebar and overview. */
  getPendingCounts: adminProcedure.query(async () => {
    const db = await getDb();
    const out = { credentials: 0, elearningProof: 0, ierpEvidence: 0, finalExam: 0 };
    if (!db) return out;
    const count = async (query: ReturnType<typeof sql>) => {
      try {
        const [rows] = (await db.execute(query)) as any;
        return Number(rows?.[0]?.n ?? 0);
      } catch (error) {
        console.warn("[admin-stats] pending count failed:", error instanceof Error ? error.message : error);
        return 0;
      }
    };
    out.credentials = await count(sql`SELECT COUNT(*) AS n FROM professionalCredentials WHERE status = 'pending'`);
    out.elearningProof = await count(sql`SELECT COUNT(*) AS n FROM enrollments WHERE elearningProofSubmittedAt IS NOT NULL AND elearningProofVerifiedAt IS NULL AND elearningProofRejectedAt IS NULL AND programType IN ('acls','pals','nrp')`);
    out.ierpEvidence = await count(sql`SELECT COUNT(DISTINCT programEnrollmentId) AS n FROM ierpPhase1Evidence WHERE status = 'submitted'`);
    out.finalExam = await count(sql`SELECT COUNT(*) AS n FROM final_exam_records WHERE status = 'submitted'`);
    return out;
  }),

  /**
   * Report for admin: registered users, BLS/ACLS applications and certifications this month,
   * parent Safe-Truth usage, ResusGPS/analytics in last 7 days.
   */
  getReport: adminProcedure
    .input(
      z
        .object({
          month: z.number().min(1).max(12).optional(),
          year: z.number().min(2020).max(2100).optional(),
          lastDays: z.number().min(1).max(90).optional(),
        })
        .optional()
    )
    .query(ttlQuery(60_000, async ({ input }) => {
      const db = await getDb();
      if (!db) {
        return {
          ok: false,
          error: "Database not available",
          usersByType: { individual: 0, institutional: 0 },
          enrollmentsThisMonth: { bls: 0, acls: 0, pals: 0, fellowship: 0 },
          certificatesThisMonth: { bls: 0, acls: 0, pals: 0, fellowship: 0 },
          parentSafeTruthThisMonth: 0,
          referralsThisMonth: 0,
          conversionFunnel: { enrolled: 0, completed: 0, conversionPercent: 0 },
          topProtocolsViewed: [] as { protocol: string; count: number }[],
          analyticsLastDays: { count: 0, eventTypes: [] as { eventType: string; count: number }[] },
          resusGpsAnalyticsLastDays: {
            totalEvents: 0,
            eventTypes: [] as { eventType: string; count: number }[],
          },
          fellowshipStatsLastDays: {
            totalSessions: 0,
            totalCases: 0,
          },
          growthKpis: { activePayingProviders30d: 0 },
        };
      }

      const now = new Date();
      const year = input?.year ?? now.getFullYear();
      const month = input?.month ?? now.getMonth() + 1;
      const periodStart = startOfMonthEAT(year, month);
      const periodEnd = endOfMonthEAT(year, month);
      const lastDays = input?.lastDays ?? 7;
      const analyticsSince = rollingHoursAgo(lastDays);

      const results = await Promise.all([
        db
        .select({
          userType: users.userType,
          count: sql<number>`count(*)`
        })
        .from(users)
        .groupBy(users.userType),
        db
        .select({
          programType: enrollments.programType,
          count: sql<number>`count(*)`
        })
        .from(enrollments)
        .where(and(gte(enrollments.createdAt, periodStart), lte(enrollments.createdAt, periodEnd)))
        .groupBy(enrollments.programType),
        db
        .select({
          programType: certificates.programType,
          count: sql<number>`count(*)`
        })
        .from(certificates)
        .where(and(gte(certificates.issueDate, periodStart), lte(certificates.issueDate, periodEnd)))
        .groupBy(certificates.programType),
        db
        .select({ count: sql<number>`count(*)` })
        .from(parentSafeTruthSubmissions)
        .where(
          and(
            gte(parentSafeTruthSubmissions.createdAt, periodStart),
            lte(parentSafeTruthSubmissions.createdAt, periodEnd)
          )
        ),
        db
        .select({ count: sql<number>`count(*)` })
        .from(clinicalReferrals)
        .where(
          and(
            gte(clinicalReferrals.createdAt, periodStart),
            lte(clinicalReferrals.createdAt, periodEnd)
          )
        ),
        db
        .select({
          eventType: analyticsEvents.eventType,
          eventName: analyticsEvents.eventName,
          count: sql<number>`count(*)`
        })
        .from(analyticsEvents)
        .where(gte(analyticsEvents.createdAt, analyticsSince))
        .groupBy(analyticsEvents.eventType, analyticsEvents.eventName),
        db
        .select({ count: sql<number>`count(*)` })
        .from(resusGPSSessions)
        .where(gte(resusGPSSessions.createdAt, analyticsSince)),
        db
        .select({ count: sql<number>`count(*)` })
        .from(resusGPSCases)
        .where(gte(resusGPSCases.createdAt, analyticsSince)),
        db
        .select({
          outcome: careSignalEvents.outcome,
          systemGaps: careSignalEvents.systemGaps,
          status: careSignalEvents.status,
        })
        .from(careSignalEvents)
        .where(
          and(
            gte(careSignalEvents.createdAt, periodStart),
            lte(careSignalEvents.createdAt, periodEnd)
          )
        ),
        db
        .select({ count: sql<number>`count(distinct ${analyticsEvents.userId})` })
        .from(analyticsEvents)
        .where(gte(analyticsEvents.createdAt, rollingHoursAgo(lastDays))),
        db
        .select({ eventData: analyticsEvents.eventData })
        .from(analyticsEvents)
        .where(
          and(
            gte(analyticsEvents.createdAt, analyticsSince),
            like(analyticsEvents.eventName, "%View Protocol%")
          )
        ),
      ]);
      // Users by type (aggregated)
      const usersCount = results[0];
      const usersByType = {
        individual: Number(usersCount.find((u) => u.userType === "individual")?.count ?? 0),
        institutional: Number(usersCount.find((u) => u.userType === "institutional")?.count ?? 0),
      };
      const totalUsers = usersByType.individual + usersByType.institutional;

      // Enrollments this month (applications by program, aggregated)
      const enrollmentsCount = results[1];
      const enrollmentsThisMonth = {
        bls: Number(enrollmentsCount.find((e) => e.programType === "bls")?.count ?? 0),
        acls: Number(enrollmentsCount.find((e) => e.programType === "acls")?.count ?? 0),
        pals: Number(enrollmentsCount.find((e) => e.programType === "pals")?.count ?? 0),
        fellowship: Number(enrollmentsCount.find((e) => e.programType === "fellowship")?.count ?? 0),
      };

      // Certificates issued this month (aggregated)
      const certsCount = results[2];
      const certificatesThisMonth = {
        bls: Number(certsCount.find((c) => c.programType === "bls")?.count ?? 0),
        acls: Number(certsCount.find((c) => c.programType === "acls")?.count ?? 0),
        pals: Number(certsCount.find((c) => c.programType === "pals")?.count ?? 0),
        fellowship: Number(certsCount.find((c) => c.programType === "fellowship")?.count ?? 0),
      };

      // Parent Safe-Truth submissions this month (count only)
      const [parentCount] = results[3];
      const parentSafeTruthThisMonth = Number(parentCount?.count ?? 0);

      // Clinical referrals this month (count only)
      const [referralsCount] = results[4];
      const referralsThisMonth = Number(referralsCount?.count ?? 0);

      // Analytics (ResusGPS / app usage) in last N days (aggregated by type/name)
      const analyticsInPeriod = results[5];
      const analyticsLastDaysRollup = rollupAnalyticsLastDays(analyticsInPeriod);
      const resusGpsAnalyticsLastDays = rollupResusGpsLastDays(analyticsInPeriod);

      // Fellowship session stats (count only)
      const [fellowshipSessionsCount] = results[6];
      
      const [fellowshipCasesCount] = results[7];

      const fellowshipStatsLastDays = {
        totalSessions: Number(fellowshipSessionsCount?.count ?? 0),
        totalCases: Number(fellowshipCasesCount?.count ?? 0),
      };
      // Care Signal metrics this month
      const careSignalThisMonth = results[8];
      const careSignalUnderReview = careSignalThisMonth.filter(
        (e) => e.status === "under_review"
      ).length;
      const careSignalGapBreakdown: Record<string, number> = {};
      for (const e of careSignalThisMonth) {
        try {
          const gaps = JSON.parse(e.systemGaps) as string[];
          for (const g of gaps) {
            careSignalGapBreakdown[g] = (careSignalGapBreakdown[g] ?? 0) + 1;
          }
        } catch { /* skip */ }
      }
      const topCareSignalGaps = Object.entries(careSignalGapBreakdown)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([gap, count]) => ({ gap, count }));
      const careSignalStats = {
        totalThisMonth: careSignalThisMonth.length,
        underReview: careSignalUnderReview,
        topGaps: topCareSignalGaps,
      };

      // Count unique active users in last N days (aggregated distinct count)
      const activeUsersResult = results[9];
      const activeUsersLastDays = Number(activeUsersResult[0]?.count ?? 0);

      // Top protocols viewed (View Protocol button clicks, last N days)
      const viewProtocolEvents = results[10];
      const protocolCounts: Record<string, number> = {};
      viewProtocolEvents.forEach((row) => {
        try {
          const data = row.eventData ? JSON.parse(row.eventData) : {};
          const protocol = (data.protocol || data.diagnosis || "Unknown").toString();
          protocolCounts[protocol] = (protocolCounts[protocol] || 0) + 1;
        } catch {
          protocolCounts["Unknown"] = (protocolCounts["Unknown"] || 0) + 1;
        }
      });
      const topProtocolsViewed = Object.entries(protocolCounts)
        .map(([protocol, count]) => ({ protocol, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      const activePayingProviders30d = await countActivePayingProviders30d(db);

      return {
        ok: true,
        periodLabel: `${periodStart.toLocaleString("default", { month: "long", timeZone: "Africa/Nairobi" })} ${year} (EAT)`,
        lastDaysLabel: `Rolling last ${lastDays} days (×24h from now)`,
        usersByType,
        totalUsers,
        enrollmentsThisMonth,
        totalEnrollmentsThisMonth:
          enrollmentsThisMonth.bls +
          enrollmentsThisMonth.acls +
          enrollmentsThisMonth.pals +
          enrollmentsThisMonth.fellowship,
        certificatesThisMonth,
        totalCertificatesThisMonth:
          certificatesThisMonth.bls +
          certificatesThisMonth.acls +
          certificatesThisMonth.pals +
          certificatesThisMonth.fellowship,
        conversionFunnel: (() => {
          const enrolled =
            enrollmentsThisMonth.bls +
            enrollmentsThisMonth.acls +
            enrollmentsThisMonth.pals +
            enrollmentsThisMonth.fellowship;
          const completed =
            certificatesThisMonth.bls +
            certificatesThisMonth.acls +
            certificatesThisMonth.pals +
            certificatesThisMonth.fellowship;
          const conversionPercent = enrolled > 0 ? Math.round((completed / enrolled) * 100) : 0;
          return { enrolled, completed, conversionPercent };
        })(),
        parentSafeTruthThisMonth,
        referralsThisMonth,
        analyticsLastDays: analyticsLastDaysRollup,
        resusGpsAnalyticsLastDays,
        fellowshipStatsLastDays,
        activeUsersLastDays,
        topProtocolsViewed,
        careSignalStats,
        growthKpis: { activePayingProviders30d },
      };
    })),

  /**
   * Financial Strategy §4.2 Premium Analytics launch-gate readiness
   * (structural gap flagged 2026-07-19). Read-only — does not gate or
   * unlock anything by itself; item #12(b) (the paywall build itself)
   * stays parked until the CEO explicitly revisits it. This just makes
   * "are we there yet?" an actual checked fact instead of a memory-based
   * judgment call re-derived each time someone asks.
   */
  getPremiumAnalyticsReadiness: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      return {
        ready: false,
        facilityCountThreshold: 10,
        consistencyMonths: 6,
        consistentContributorCount: 0,
        totalContributingFacilityCount: 0,
        facilities: [],
        summary: "Database unavailable — cannot check readiness.",
      };
    }
    return getPremiumAnalyticsReadiness_(db);
  }),

  /** Recent admin audit log rows (sanitized inputs only). */
  getAdminAuditLog: adminProcedure
    .input(z.object({ limit: z.number().min(1).max(2000).default(500) }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { rows: [] };
      const limit = input?.limit ?? 500;
      const rows = await db
        .select({
          id: adminAuditLog.id,
          adminUserId: adminAuditLog.adminUserId,
          procedurePath: adminAuditLog.procedurePath,
          inputSummary: adminAuditLog.inputSummary,
          createdAt: adminAuditLog.createdAt,
        })
        .from(adminAuditLog)
        .orderBy(desc(adminAuditLog.createdAt))
        .limit(limit);
      return { rows };
    }),

  /** List registered users (admin only); optional filter by userType. */
  getUsers: adminProcedure
    .input(
      z
        .object({
          userType: z.enum(["individual", "institutional"]).optional(),
          search: z.string().max(200).optional(),
          limit: z.number().min(1).max(500).default(100),
          offset: z.number().min(0).default(0),
        })
        .optional()
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { users: [], total: 0 };
      const limit = input?.limit ?? 100;
      const offset = input?.offset ?? 0;

      const rawSearch = input?.search?.trim().replace(/[%_\\]/g, "") ?? "";
      const searchPattern = rawSearch.length > 0 ? `%${rawSearch}%` : null;

      const parts: SQL[] = [];
      if (input?.userType) parts.push(eq(users.userType, input.userType));
      if (searchPattern) {
        const searchOr = or(like(users.email, searchPattern), like(users.name, searchPattern));
        if (searchOr) parts.push(searchOr);
      }
      const whereCombined =
        parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : and(...parts);

      const listBase = db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          userType: users.userType,
          createdAt: users.createdAt,
          instructorApprovedAt: users.instructorApprovedAt,
          instructorCertifiedAt: users.instructorCertifiedAt,
          instructorNumber: users.instructorNumber,
          instructorTier: users.instructorTier,
        })
        .from(users);
      const result = await (whereCombined ? listBase.where(whereCombined) : listBase)
        .orderBy(desc(users.createdAt))
        .limit(limit)
        .offset(offset);

      // Mentor lookup, only for the instructors on this page — a second,
      // narrow query rather than a join, since instructorMentorships is a
      // 1:1-per-mentee relation and this only matters for a handful of rows.
      const instructorIds = result.filter((u) => u.instructorTier).map((u) => u.id);
      const mentorshipByMentee = new Map<number, number>();
      if (instructorIds.length > 0) {
        const mentorships = await db
          .select({ menteeUserId: instructorMentorships.menteeUserId, mentorUserId: instructorMentorships.mentorUserId })
          .from(instructorMentorships)
          .where(inArray(instructorMentorships.menteeUserId, instructorIds));
        for (const m of mentorships) mentorshipByMentee.set(m.menteeUserId, m.mentorUserId);
      }
      const resultWithMentor = result.map((u) => ({
        ...u,
        mentorUserId: mentorshipByMentee.get(u.id) ?? null,
      }));

      const countBase = db.select({ count: sql<number>`count(*)` }).from(users);
      const countResult = await (whereCombined ? countBase.where(whereCombined) : countBase);
      const total = Number(countResult[0]?.count ?? 0);

      return { users: resultWithMentor, total };
    }),

  /**
   * Read-only life support journey for User 360: each course's phases, every Phase 2
   * requirement with what is still missing, simulation results, the Phase 3 booking
   * checks, access or fee waiver and the final exam. Admins only; never writes.
   */
  getUserLifeSupportJourney: adminProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      }
      return loadAdminLifeSupportJourney(db, input.userId);
    }),

  /**
   * Read-only Platform Admin User 360 dossier. This deliberately aggregates
   * authoritative records at read time rather than creating a second user
   * truth table. Sensitive credentials and restricted clinical narratives are
   * not returned by this surface.
   */
  getUser360: adminProcedure
    .input(z.object({ userId: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      }

      const [user] = await db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          phone: users.phone,
          role: users.role,
          userType: users.userType,
          institutionalRole: users.institutionalRole,
          providerType: users.providerType,
          cadre: users.cadre,
          cadreOther: users.cadreOther,
          loginMethod: users.loginMethod,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
          lastSignedIn: users.lastSignedIn,
          instructorApprovedAt: users.instructorApprovedAt,
          instructorCertifiedAt: users.instructorCertifiedAt,
          instructorNumber: users.instructorNumber,
          instructorTier: users.instructorTier,
          termsAcceptedAt: users.termsAcceptedAt,
          privacyAcceptedAt: users.privacyAcceptedAt,
          careSignalConsentAt: users.careSignalConsentAt,
          codeSignalConsentAt: users.codeSignalConsentAt,
          institutionalB2bAcceptedAt: users.institutionalB2bAcceptedAt,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .limit(1);

      if (!user) throw new TRPCError({ code: "NOT_FOUND", message: "User not found" });

      const [enrollmentResult, certificateResult, paymentResult, membershipResult, staffResult, cpdResult] =
        await Promise.allSettled([
          db
            .select({
              enrollmentId: enrollments.id,
              courseId: enrollments.courseId,
              courseTitle: courses.title,
              programType: enrollments.programType,
              enrollmentStatus: enrollments.enrollmentStatus,
              paymentStatus: enrollments.paymentStatus,
              closedReason: enrollments.closedReason,
              doneElsewhereMonth: enrollments.doneElsewhereMonth,
              doneElsewhereRecordedBy: enrollments.doneElsewhereRecordedBy,
              amountPaidCents: enrollments.amountPaid,
              cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
              cognitiveModulesCompletedAt: enrollments.cognitiveModulesCompletedAt,
              practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff,
              practicalSignedOffAt: enrollments.practicalSignedOffAt,
              trainingDate: enrollments.trainingDate,
              createdAt: enrollments.createdAt,
              updatedAt: enrollments.updatedAt,
            })
            .from(enrollments)
            .leftJoin(courses, eq(enrollments.courseId, courses.id))
            .where(eq(enrollments.userId, input.userId))
            .orderBy(desc(enrollments.createdAt)),
          db
            .select({
              id: certificates.id,
              enrollmentId: certificates.enrollmentId,
              certificateNumber: certificates.certificateNumber,
              programType: certificates.programType,
              readinessPathway: certificates.readinessPathway,
              issueDate: certificates.issueDate,
              expiryDate: certificates.expiryDate,
              certificateUrl: certificates.certificateUrl,
            })
            .from(certificates)
            .where(eq(certificates.userId, input.userId))
            .orderBy(desc(certificates.issueDate)),
          db
            .select({
              id: payments.id,
              enrollmentId: payments.enrollmentId,
              amountCents: payments.amount,
              paymentMethod: payments.paymentMethod,
              status: payments.status,
              transactionId: payments.transactionId,
              createdAt: payments.createdAt,
              updatedAt: payments.updatedAt,
            })
            .from(payments)
            .where(eq(payments.userId, input.userId))
            .orderBy(desc(payments.createdAt)),
          db
            .select({
              membershipId: institutionMemberships.id,
              institutionId: institutionMemberships.institutionalAccountId,
              institutionName: institutionalAccounts.companyName,
              institutionStatus: institutionalAccounts.status,
              facilityCareLevel: institutionalAccounts.facilityCareLevel,
              membershipStatus: institutionMemberships.membershipStatus,
              responsibilityRole: institutionMemberships.responsibilityRole,
              invitedEmail: institutionMemberships.invitedEmail,
              invitedAt: institutionMemberships.invitedAt,
              acceptedAt: institutionMemberships.acceptedAt,
              endedAt: institutionMemberships.endedAt,
            })
            .from(institutionMemberships)
            .innerJoin(
              institutionalAccounts,
              eq(institutionMemberships.institutionalAccountId, institutionalAccounts.id)
            )
            .where(eq(institutionMemberships.userId, input.userId))
            .orderBy(desc(institutionMemberships.updatedAt)),
          db
            .select({
              id: institutionalStaffMembers.id,
              institutionalAccountId: institutionalStaffMembers.institutionalAccountId,
              staffName: institutionalStaffMembers.staffName,
              staffEmail: institutionalStaffMembers.staffEmail,
              staffPhone: institutionalStaffMembers.staffPhone,
              staffRole: institutionalStaffMembers.staffRole,
              designation: institutionalStaffMembers.designation,
              governanceRole: institutionalStaffMembers.governanceRole,
              institutionalRole: institutionalStaffMembers.institutionalRole,
              department: institutionalStaffMembers.department,
              facilityDepartmentId: institutionalStaffMembers.facilityDepartmentId,
              enrollmentStatus: institutionalStaffMembers.enrollmentStatus,
              phaseStatus: institutionalStaffMembers.phaseStatus,
              facilityLinkStatus: institutionalStaffMembers.facilityLinkStatus,
              removedAt: institutionalStaffMembers.removedAt,
              removalReason: institutionalStaffMembers.removalReason,
              certificationStatus: institutionalStaffMembers.certificationStatus,
              certificationExpiryDate: institutionalStaffMembers.certificationExpiryDate,
              createdAt: institutionalStaffMembers.createdAt,
              updatedAt: institutionalStaffMembers.updatedAt,
            })
            .from(institutionalStaffMembers)
            .where(eq(institutionalStaffMembers.userId, input.userId))
            .orderBy(desc(institutionalStaffMembers.updatedAt)),
          db
            .select({
              attendeeId: cpdAttendees.id,
              eventId: cpdAttendees.cpdEventId,
              institutionId: cpdAttendees.institutionalAccountId,
              eventName: cpdEvents.name,
              eventDate: cpdEvents.eventDate,
              eventDateAt: cpdEvents.eventDateAt,
              cpdPoints: cpdEvents.cpdPoints,
              attendanceStatus: cpdAttendees.attendanceStatus,
              attendanceType: cpdAttendees.attendanceType,
              roleInEvent: cpdAttendees.roleInEvent,
              submittedAt: cpdAttendees.submittedAt,
              attendanceVerifiedAt: cpdAttendees.attendanceVerifiedAt,
              department: cpdAttendees.department,
            })
            .from(cpdAttendees)
            .innerJoin(cpdEvents, eq(cpdAttendees.cpdEventId, cpdEvents.id))
            .where(eq(cpdAttendees.userId, input.userId))
            .orderBy(desc(cpdAttendees.submittedAt)),
        ]);
      const enrollmentRead = resolveSettledRead(enrollmentResult, []);
      const certificateRead = resolveSettledRead(certificateResult, []);
      const paymentRead = resolveSettledRead(paymentResult, []);
      const membershipRead = resolveSettledRead(membershipResult, []);
      const staffRead = resolveSettledRead(staffResult, []);
      const cpdRead = resolveSettledRead(cpdResult, []);
      const enrollmentRows = enrollmentRead.data;
      const certificateRows = certificateRead.data;
      const paymentRows = paymentRead.data;
      const membershipRows = membershipRead.data;
      const staffRows = staffRead.data;
      const cpdRows = cpdRead.data;

      const now = Date.now();
      const currentCertificates = certificateRows.filter(
        cert => !cert.expiryDate || new Date(cert.expiryDate).getTime() >= now
      );
      const attention: Array<{ key: string; severity: "high" | "medium" | "low"; label: string; detail: string }> = [];
      // A closed enrolment (cancelled, including "BLS done elsewhere") is not waiting for payment.
      if (enrollmentRows.some(row => row.paymentStatus === "pending" && row.enrollmentStatus !== "cancelled")) {
        attention.push({ key: "pending_payment", severity: "medium", label: "Pending payment", detail: "At least one enrolment has not reached completed payment status." });
      }
      if (certificateRows.some(cert => cert.expiryDate && new Date(cert.expiryDate).getTime() < now)) {
        attention.push({ key: "expired_certificate", severity: "medium", label: "Expired certificate", detail: "At least one certificate is past its recorded expiry date." });
      }
      if (staffRows.some(row => row.facilityLinkStatus === "pending")) {
        attention.push({ key: "pending_institution_link", severity: "medium", label: "Institution link pending", detail: "An operational staff record is awaiting facility-link resolution." });
      }
      if (staffRows.some(row => row.removedAt && row.facilityLinkStatus === "linked")) {
        attention.push({ key: "staff_record_conflict", severity: "high", label: "Staff record needs review", detail: "A retained staff record contains both removal history and linked status." });
      }
      if (membershipRows.some(row => row.membershipStatus === "active" && !row.acceptedAt)) {
        attention.push({ key: "membership_acceptance", severity: "medium", label: "Membership acceptance missing", detail: "An active institution membership has no recorded acceptance timestamp." });
      }

      // Programme payment ledger (NERP, IERP, ILS and course payments): what is due, paid and still owed, as in the owner alerts.
      let ledger: Awaited<ReturnType<typeof getAdminPaymentLedger>>["rows"] = [];
      try { ledger = (await getAdminPaymentLedger(db, { userId: input.userId, limit: 50, offset: 0 })).rows; } catch (error) { console.error("[User360] ledger read failed", error); }

      return {
        generatedAt: new Date(),
        ledger,
        sourceBoundary: "Read-only aggregation of authoritative platform records; not a competence or licensure judgement.",
        sourceStatus: {
          enrolments: enrollmentRead.available ? "available" : "unavailable",
          certificates: certificateRead.available ? "available" : "unavailable",
          payments: paymentRead.available ? "available" : "unavailable",
          institutions: membershipRead.available ? "available" : "unavailable",
          staffRecords: staffRead.available ? "available" : "unavailable",
          cpd: cpdRead.available ? "available" : "unavailable",
        },
        user,
        summary: {
          activeInstitutionCount: membershipRows.filter(row => row.membershipStatus === "active").length,
          institutionCount: membershipRows.length,
          activeEnrolmentCount: enrollmentRows.filter(row => row.enrollmentStatus === "active").length,
          completedEnrolmentCount: enrollmentRows.filter(row => row.cognitiveModulesComplete && row.practicalSkillsSignedOff).length,
          certificateCount: certificateRows.length,
          currentCertificateCount: currentCertificates.length,
          paymentCount: paymentRows.length,
          cpdRecordCount: cpdRows.length,
          attentionCount: attention.length,
        },
        enrolments: enrollmentRows.map(row => ({
          ...row,
          /** 3 months before a 2-year BLS card taken in that month would expire; null when no month was given. */
          doneElsewhereContactFromMonth: blsRefreshDates(row.doneElsewhereMonth)?.contactFromMonth ?? null,
        })),
        certificates: certificateRows,
        payments: paymentRows.map(row => ({ ...row, transactionId: row.transactionId ? "Present" : null })),
        institutions: membershipRows,
        staffRecords: staffRows,
        cpd: cpdRows,
        attention,
        auditBoundary: "User-specific admin corrections and restricted clinical narratives are not exposed in this read-only V1 surface.",
      };
    }),

  /**
   * Approve or revoke a user as an assignable B2B session instructor (Hospital Admin schedule picker).
   */
  setInstructorApproval: adminProcedure
    .input(
      z.object({
        userId: z.number().int().positive(),
        approved: z.boolean(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database not available" });
      }
      if (input.approved) {
        const [u] = await db
          .select({
            instructorCertifiedAt: users.instructorCertifiedAt,
            instructorNumber: users.instructorNumber,
          })
          .from(users)
          .where(eq(users.id, input.userId))
          .limit(1);
        if (!u?.instructorCertifiedAt || !u.instructorNumber) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Approve only after the user has completed the Instructor Course and received an instructor number (certified).",
          });
        }
      }

      await db
        .update(users)
        .set({
          instructorApprovedAt: input.approved ? new Date() : null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, input.userId));
      return { success: true as const };
    }),

  /**
   * Platform-admin ledger: training (`enrollments`) or ADF micro-course rows with user + course labels.
   * Supports CSV-style export via higher limit (capped).
   */
  getEnrollmentLedger: adminProcedure
    .input(
      z.object({
        variant: z.enum(["training", "micro"]).default("training"),
        userId: z.number().int().positive().optional(),
        search: z.string().max(200).optional(),
        programType: z
          .enum(["bls", "acls", "pals", "fellowship", "instructor", "fellowship_diploma", "heartsaver", "nrp"])
          .optional(),
        /** true = only enrolments closed as "BLS done elsewhere"; false = hide them. */
        doneElsewhere: z.boolean().optional(),
        limit: z.number().int().min(1).max(5000).default(100),
        offset: z.number().int().min(0).default(0),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        return input.variant === "micro"
          ? { variant: "micro" as const, rows: [], total: 0 }
          : { variant: "training" as const, rows: [], total: 0 };
      }

      const rawSearch = input.search?.trim().replace(/[%_\\]/g, "") ?? "";
      const searchPattern = rawSearch.length > 0 ? `%${rawSearch}%` : null;

      if (input.variant === "training") {
        const parts: SQL[] = [];
        if (input.userId !== undefined) parts.push(eq(enrollments.userId, input.userId));
        if (searchPattern) {
          const searchOr = or(like(users.email, searchPattern), like(users.name, searchPattern));
          if (searchOr) parts.push(searchOr);
        }
        if (input.programType) parts.push(eq(enrollments.programType, input.programType));
        if (input.doneElsewhere === true) parts.push(eq(enrollments.closedReason, BLS_DONE_ELSEWHERE_REASON));
        if (input.doneElsewhere === false) parts.push(or(sql`${enrollments.closedReason} IS NULL`, ne(enrollments.closedReason, BLS_DONE_ELSEWHERE_REASON))!);
        const whereCombined =
          parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : and(...parts);

        const countBase = db
          .select({ count: sql<number>`count(*)` })
          .from(enrollments)
          .innerJoin(users, eq(enrollments.userId, users.id));
        const countRow = await (whereCombined ? countBase.where(whereCombined) : countBase);
        const total = Number(countRow[0]?.count ?? 0);

        const listBase = db
          .select({
            enrollmentId: enrollments.id,
            userId: enrollments.userId,
            userEmail: users.email,
            userName: users.name,
            courseId: enrollments.courseId,
            courseTitle: courses.title,
            programType: enrollments.programType,
            enrollmentStatus: enrollments.enrollmentStatus,
            closedReason: enrollments.closedReason,
            doneElsewhereMonth: enrollments.doneElsewhereMonth,
            doneElsewhereRecordedBy: enrollments.doneElsewhereRecordedBy,
            paymentStatus: enrollments.paymentStatus,
            amountPaid: enrollments.amountPaid,
            cognitiveModulesComplete: enrollments.cognitiveModulesComplete,
            practicalSkillsSignedOff: enrollments.practicalSkillsSignedOff,
            trainingDate: enrollments.trainingDate,
            createdAt: enrollments.createdAt,
            updatedAt: enrollments.updatedAt,
          })
          .from(enrollments)
          .innerJoin(users, eq(enrollments.userId, users.id))
          .leftJoin(courses, eq(enrollments.courseId, courses.id));

        const pageRows = await (whereCombined ? listBase.where(whereCombined) : listBase)
          .orderBy(desc(enrollments.createdAt))
          .limit(input.limit)
          .offset(input.offset);

        const ids = pageRows.map((r) => r.enrollmentId);
        let certMap = new Map<
          number,
          { issueDate: Date | null; certificateNumber: string | null }
        >();
        if (ids.length > 0) {
          const certRows = await db
            .select({
              enrollmentId: certificates.enrollmentId,
              issueDate: certificates.issueDate,
              certificateNumber: certificates.certificateNumber,
            })
            .from(certificates)
            .where(inArray(certificates.enrollmentId, ids));
          for (const c of certRows) {
            const prev = certMap.get(c.enrollmentId);
            const curTs = c.issueDate ? new Date(c.issueDate).getTime() : 0;
            const prevTs = prev?.issueDate ? new Date(prev.issueDate).getTime() : -1;
            if (!prev || curTs >= prevTs) {
              certMap.set(c.enrollmentId, {
                issueDate: c.issueDate,
                certificateNumber: c.certificateNumber,
              });
            }
          }
        }

        const rows = pageRows.map((r) => {
          const cert = certMap.get(r.enrollmentId);
          const doneElsewhere = r.closedReason === BLS_DONE_ELSEWHERE_REASON;
          let completionSummary = "In progress";
          if (doneElsewhere) {
            const contactFrom = blsRefreshDates(r.doneElsewhereMonth)?.contactFromMonth;
            completionSummary = r.doneElsewhereMonth
              ? `${BLS_DONE_ELSEWHERE_LABEL} (${r.doneElsewhereMonth}, contact from ${contactFrom})`
              : BLS_DONE_ELSEWHERE_LABEL;
          }
          else if (cert?.issueDate) completionSummary = "Certificate issued";
          else if (r.practicalSkillsSignedOff && r.cognitiveModulesComplete)
            completionSummary = "Skills track complete (no cert row)";
          else if (r.cognitiveModulesComplete) completionSummary = "Cognitive complete";
          else if (r.paymentStatus === "pending" && r.enrollmentStatus !== "cancelled") completionSummary = "Pending payment";

          const taxonomy = buildTrainingEnrollmentLedgerView({
            programType: r.programType,
            courseTitle: r.courseTitle,
            courseId: r.courseId,
          });

          return {
            kind: "training" as const,
            enrollmentId: r.enrollmentId,
            userId: r.userId,
            userEmail: r.userEmail,
            userName: r.userName,
            courseId: r.courseId,
            courseTitle: r.courseTitle,
            productLine: taxonomy.productLine,
            productLineLabel: taxonomy.productLineLabel,
            offeringLabel: taxonomy.offeringLabel,
            catalogTitle: taxonomy.catalogTitle,
            nomenclatureNote: taxonomy.nomenclatureNote,
            programType: r.programType,
            paymentStatus: r.paymentStatus,
            enrollmentStatus: r.enrollmentStatus,
            doneElsewhere,
            doneElsewhereMonth: r.doneElsewhereMonth ?? null,
            doneElsewhereRecordedBy: r.doneElsewhereRecordedBy ?? null,
            /** When we should get in touch about a refresher: 3 months before a 2-year card from that month would expire. */
            doneElsewhereContactFromMonth: blsRefreshDates(r.doneElsewhereMonth)?.contactFromMonth ?? null,
            amountPaidCents: r.amountPaid,
            cognitiveModulesComplete: r.cognitiveModulesComplete,
            practicalSkillsSignedOff: r.practicalSkillsSignedOff,
            trainingDate: r.trainingDate,
            createdAt: r.createdAt,
            updatedAt: r.updatedAt,
            certificateIssuedAt: cert?.issueDate ?? null,
            certificateNumber: cert?.certificateNumber ?? null,
            completionSummary,
          };
        });

        return { variant: "training" as const, rows, total };
      }

      // micro variant
      const parts: SQL[] = [];
      if (input.userId !== undefined) parts.push(eq(microCourseEnrollments.userId, input.userId));
      if (searchPattern) {
        const searchOr = or(like(users.email, searchPattern), like(users.name, searchPattern));
        if (searchOr) parts.push(searchOr);
      }
      const whereCombined =
        parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : and(...parts);

      const countBase = db
        .select({ count: sql<number>`count(*)` })
        .from(microCourseEnrollments)
        .innerJoin(users, eq(microCourseEnrollments.userId, users.id))
        .innerJoin(microCourses, eq(microCourseEnrollments.microCourseId, microCourses.id));
      const countRow = await (whereCombined ? countBase.where(whereCombined) : countBase);
      const total = Number(countRow[0]?.count ?? 0);

      const listBase = db
        .select({
          microEnrollmentId: microCourseEnrollments.id,
          userId: microCourseEnrollments.userId,
          userEmail: users.email,
          userName: users.name,
          microCourseSku: microCourses.courseId,
          microCourseTitle: microCourses.title,
          enrollmentStatus: microCourseEnrollments.enrollmentStatus,
          paymentStatus: microCourseEnrollments.paymentStatus,
          progressPercentage: microCourseEnrollments.progressPercentage,
          quizScore: microCourseEnrollments.quizScore,
          completedAt: microCourseEnrollments.completedAt,
          certificateIssuedAt: microCourseEnrollments.certificateIssuedAt,
          createdAt: microCourseEnrollments.createdAt,
          updatedAt: microCourseEnrollments.updatedAt,
        })
        .from(microCourseEnrollments)
        .innerJoin(users, eq(microCourseEnrollments.userId, users.id))
        .innerJoin(microCourses, eq(microCourseEnrollments.microCourseId, microCourses.id));

      const rows = await (whereCombined ? listBase.where(whereCombined) : listBase)
        .orderBy(desc(microCourseEnrollments.createdAt))
        .limit(input.limit)
        .offset(input.offset);

      return {
        variant: "micro" as const,
        rows: rows.map((r) => ({
          kind: "micro" as const,
          microEnrollmentId: r.microEnrollmentId,
          userId: r.userId,
          userEmail: r.userEmail,
          userName: r.userName,
          microCourseSku: r.microCourseSku,
          microCourseTitle: r.microCourseTitle,
          enrollmentStatus: r.enrollmentStatus,
          paymentStatus: r.paymentStatus,
          progressPercentage: r.progressPercentage,
          quizScore: r.quizScore,
          completedAt: r.completedAt,
          certificateIssuedAt: r.certificateIssuedAt,
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        })),
        total,
      };
    }),

  /**
   * Platform-admin view of denormalized fellowship pillar progress (`fellowshipProgress` + user identity).
   * Only users with a `fellowshipProgress` row appear (row is created when tracking starts).
   */
  getFellowshipProgressLedger: adminProcedure
    .input(
      z.object({
        userId: z.number().int().positive().optional(),
        search: z.string().max(200).optional(),
        qualifiedOnly: z.boolean().optional(),
        limit: z.number().int().min(1).max(5000).default(100),
        offset: z.number().int().min(0).default(0),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        return { rows: [], total: 0 };
      }

      const rawSearch = input.search?.trim().replace(/[%_\\]/g, "") ?? "";
      const searchPattern = rawSearch.length > 0 ? `%${rawSearch}%` : null;

      const parts: SQL[] = [];
      if (input.userId !== undefined) parts.push(eq(fellowshipProgress.userId, input.userId));
      if (searchPattern) {
        const searchOr = or(like(users.email, searchPattern), like(users.name, searchPattern));
        if (searchOr) parts.push(searchOr);
      }
      if (input.qualifiedOnly) parts.push(eq(fellowshipProgress.isQualified, true));
      const whereCombined =
        parts.length === 0 ? undefined : parts.length === 1 ? parts[0] : and(...parts);

      const countBase = db
        .select({ count: sql<number>`count(*)` })
        .from(fellowshipProgress)
        .innerJoin(users, eq(fellowshipProgress.userId, users.id));
      const countRow = await (whereCombined ? countBase.where(whereCombined) : countBase);
      const total = Number(countRow[0]?.count ?? 0);

      const listBase = db
        .select({
          fellowshipRowId: fellowshipProgress.id,
          userId: fellowshipProgress.userId,
          userEmail: users.email,
          userName: users.name,
          userType: users.userType,
          totalCoursesRequired: fellowshipProgress.totalCoursesRequired,
          coursesCompleted: fellowshipProgress.coursesCompleted,
          coursesPercentage: fellowshipProgress.coursesPercentage,
          resusGPSCasesCompleted: fellowshipProgress.resusGPSCasesCompleted,
          conditionsWithThreshold: fellowshipProgress.conditionsWithThreshold,
          totalConditionsTaught: fellowshipProgress.totalConditionsTaught,
          resusGPSPercentage: fellowshipProgress.resusGPSPercentage,
          careSignalStreak: fellowshipProgress.careSignalStreak,
          careSignalEventsSubmitted: fellowshipProgress.careSignalEventsSubmitted,
          careSignalPercentage: fellowshipProgress.careSignalPercentage,
          isQualified: fellowshipProgress.isQualified,
          qualifiedAt: fellowshipProgress.qualifiedAt,
          overallPercentage: fellowshipProgress.overallPercentage,
          createdAt: fellowshipProgress.createdAt,
          updatedAt: fellowshipProgress.updatedAt,
        })
        .from(fellowshipProgress)
        .innerJoin(users, eq(fellowshipProgress.userId, users.id));

      const rows = await (whereCombined ? listBase.where(whereCombined) : listBase)
        .orderBy(desc(fellowshipProgress.updatedAt))
        .limit(input.limit)
        .offset(input.offset);

      return { rows, total };
    }),

  /** Providers (individual) with no `fellowshipProgress` row — admin radar. */
  getFellowshipTrackingGaps: adminProcedure
    .input(
      z.object({
        search: z.string().max(200).optional(),
        withActivityOnly: z.boolean().optional(),
        limit: z.number().int().min(1).max(500).default(100),
        offset: z.number().int().min(0).default(0),
      })
    )
    .query(async ({ input }) => {
      return listProvidersWithoutFellowshipProgress({
        search: input.search,
        withActivityOnly: input.withActivityOnly,
        limit: input.limit,
        offset: input.offset,
      });
    }),

  /** Recompute and upsert `fellowshipProgress` for one user or a batch. */
  recomputeFellowshipProgress: adminProcedure
    .input(
      z.object({
        userId: z.number().int().positive().optional(),
        limit: z.number().int().min(1).max(500).default(100),
        offset: z.number().int().min(0).default(0),
        onlyWithActivity: z.boolean().default(true),
      })
    )
    .mutation(async ({ input }) => {
      if (input.userId !== undefined) {
        const result = await syncFellowshipProgressForUser(input.userId);
        return {
          processed: 1,
          succeeded: 1,
          errors: [] as Array<{ userId: number; message: string }>,
          created: result.created,
        };
      }
      return syncFellowshipProgressBatch({
        limit: input.limit,
        offset: input.offset,
        onlyWithActivity: input.onlyWithActivity,
      });
    }),

  /** Platform ops snapshot: errors, payments, stuck enrollments, deployment hints. */
  getOpsHealthSnapshot: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) {
      return {
        ok: false,
        deployment: {
          nodeEnv: ENV.isProduction ? "production" : "development",
          appBaseUrl: ENV.appBaseUrl || null,
          mpesaMode: getMpesaDeploymentMode(),
        },
        errors: { recent: [], newCount: 0, criticalCount: 0 },
        payments: { failedRecent: [], staleMpesaPendingCount: 0 },
        enrollments: { stuckPendingPayment: [] },
        support: { openTicketCount: 0 },
      };
    }

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const [recentErrors, criticalErrors, failedPayments, staleMpesa, stuckEnrollments, openTickets] =
      await Promise.all([
        getRecentErrors(25),
        db
          .select({ id: errorTracking.id })
          .from(errorTracking)
          .where(
            and(
              eq(errorTracking.severity, "critical"),
              eq(errorTracking.status, "new")
            )
          ),
        db
          .select({
            id: payments.id,
            enrollmentId: payments.enrollmentId,
            userId: payments.userId,
            amount: payments.amount,
            status: payments.status,
            paymentMethod: payments.paymentMethod,
            transactionId: payments.transactionId,
            createdAt: payments.createdAt,
          })
          .from(payments)
          .where(and(eq(payments.status, "failed"), gte(payments.createdAt, sevenDaysAgo)))
          .orderBy(desc(payments.createdAt))
          .limit(50),
        db
          .select({ id: payments.id })
          .from(payments)
          .where(
            and(
              eq(payments.status, "pending"),
              eq(payments.paymentMethod, "mpesa"),
              lt(payments.createdAt, twentyFourHoursAgo)
            )
          ),
        db
          .select({
            id: enrollments.id,
            userId: enrollments.userId,
            programType: enrollments.programType,
            paymentStatus: enrollments.paymentStatus,
            createdAt: enrollments.createdAt,
          })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.paymentStatus, "pending"),
              ne(enrollments.enrollmentStatus, "cancelled"),
              lt(enrollments.createdAt, fortyEightHoursAgo)
            )
          )
          .orderBy(desc(enrollments.createdAt))
          .limit(50),
        db
          .select({ id: supportTickets.id })
          .from(supportTickets)
          .where(eq(supportTickets.status, "open")),
      ]);

    return {
      ok: true,
      deployment: {
        nodeEnv: process.env.NODE_ENV ?? "development",
        appBaseUrl: ENV.appBaseUrl || process.env.APP_BASE_URL || null,
        mpesaMode: getMpesaDeploymentMode(),
        renderGitCommit: process.env.RENDER_GIT_COMMIT?.slice(0, 12) ?? null,
        stagingDocsPath: "docs/STAGING_BRANCH_SETUP.md",
      },
      errors: {
        recent: recentErrors.slice(0, 25),
        newCount: recentErrors.length,
        criticalCount: criticalErrors.length,
      },
      payments: {
        failedRecent: failedPayments,
        staleMpesaPendingCount: staleMpesa.length,
      },
      enrollments: {
        stuckPendingPayment: stuckEnrollments,
      },
      support: {
        openTicketCount: openTickets.length,
      },
      schemaDrift: getLastSchemaDriftReport(),
    };
  }),

  /** M-Pesa / Daraja webhook audit log (forensics). */
  getMpesaWebhookLog: adminProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(500).default(100),
        outcome: z
          .enum([
            "received",
            "signature_rejected",
            "invalid_payload",
            "duplicate_idempotency",
            "payment_not_found",
            "payment_completed",
            "payment_failed",
            "already_finalized",
            "persist_error",
            "acknowledged",
            "error",
          ])
          .optional(),
        checkoutRequestId: z.string().max(255).optional(),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { rows: [] as typeof mpesaWebhookLog.$inferSelect[] };

      const filters: SQL[] = [];
      if (input.outcome) filters.push(eq(mpesaWebhookLog.outcome, input.outcome));
      if (input.checkoutRequestId?.trim()) {
        filters.push(eq(mpesaWebhookLog.checkoutRequestId, input.checkoutRequestId.trim()));
      }

      const rows = await db
        .select()
        .from(mpesaWebhookLog)
        .where(filters.length > 0 ? and(...filters) : undefined)
        .orderBy(desc(mpesaWebhookLog.createdAt))
        .limit(input.limit);

      return { rows };
    }),

  /** Facilities with Care Signal activity (for platform QI dashboards). */
  listCareSignalFacilities: adminProcedure
    .input(z.object({ limit: z.number().int().min(1).max(200).default(50) }).optional())
    .query(async ({ input }) => listCareSignalFacilities({ limit: input?.limit ?? 50 })),

  getFacilityCareSignalDashboard: adminProcedure
    .input(
      z.object({
        facilityId: z.number().int().positive().optional(),
        facilityName: z.string().min(1).max(255).optional(),
        lastDays: z.number().int().min(7).max(365).default(90),
      })
    )
    .query(async ({ input }) => {
      if (!input.facilityId && !input.facilityName?.trim()) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "facilityId or facilityName required" });
      }
      return getFacilityCareSignalDashboard({
        facilityId: input.facilityId,
        facilityName: input.facilityName,
        lastDays: input.lastDays,
      });
    }),

  /** Recent automated platform alert dispatches (dedupe audit). */
  getAdminAlertDispatches: adminProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100).default(30) }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { rows: [] as typeof adminAlertDispatches.$inferSelect[] };
      const rows = await db
        .select()
        .from(adminAlertDispatches)
        .orderBy(desc(adminAlertDispatches.createdAt))
        .limit(input?.limit ?? 30);
      return { rows };
    }),

  /** Manually run platform ops alert rules (same as hourly cron). */
  runAdminOpsAlertsNow: adminProcedure.mutation(async () => runAdminOpsAlerts()),

  /**
   * One-time migration: replace files.manuscdn.com CDN URLs with self-hosted
   * /assets/course-images/ paths in all moduleSections content.
   * Safe to run multiple times (idempotent).
   */
  runImageMigration: adminProcedure.mutation(async () => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: 'INTERNAL_SERVER_ERROR', message: 'Database not available' });

    const CDN_BASE = 'https://files.manuscdn.com/user_upload_by_module/session_file/310519663302160278/';
    const URL_MAP: Record<string, string> = {
      'uPVOEVMtdNNCAFxJ.jpg':  '/assets/course-images/AdultBLSAlgorithmHCP.jpg',
      'JRhqhPQjUavvvnTi.jpg':  '/assets/course-images/AdultBLSCircular.jpg',
      'dlVFAvOxSQtIQAhD.jpg':  '/assets/course-images/HeadTiltChinLift.jpg',
      'bFYHIRnhYRSgoLLr.jpg':  '/assets/course-images/SingleRescuer.jpg',
      'OiYeNjGHMerXxnuo.jpg':  '/assets/course-images/TwoRescuer.jpg',
      'zQTJdmBosnHpHqBa.jpg':  '/assets/course-images/PadPlacement.jpg',
      'EbUetJWLdlcFLPmd.jpg':  '/assets/course-images/AdultFBAO.jpg',
      'OppQyzCIqrmgrqWy.jpg':  '/assets/course-images/BLSTermination.jpg',
      'WMAFDEebhxuLTSvW.jpg':  '/assets/course-images/AdultCAAlgorithm.jpg',
      'iqTAFIaeCgYxlqIE.jpg':  '/assets/course-images/AdultCACircular.jpg',
      'RxhFLJoAuwgNJyEN.jpg':  '/assets/course-images/AdultBradycardia.jpg',
      'siCbDpWmTQthWUzd.jpg':  '/assets/course-images/AdultTachycardia.jpg',
      'UchZBrALpalLmnEq.webp': '/assets/course-images/ElectricalCardioversion.webp',
      'unzmuRCvlBKLAZbp.jpg':  '/assets/course-images/AdvancedAirway.jpg',
      'qbHRuEaQatfuaYHh.jpg':  '/assets/course-images/ALSTermination.jpg',
    };

    // Use Drizzle ORM like() — avoids MySQL parameterized LIKE escaping bug
    const cdnRows = await db
      .select({ id: moduleSections.id, content: moduleSections.content })
      .from(moduleSections)
      .where(like(moduleSections.content, '%files.manuscdn.com%'));

    if (!Array.isArray(cdnRows) || cdnRows.length === 0) {
      return { success: true, updated: 0, message: 'Already migrated — no CDN URLs found' };
    }

    let updated = 0;
    for (const row of cdnRows as any[]) {
      let newContent: string = row.content;
      let changed = false;
      for (const [filename, localPath] of Object.entries(URL_MAP)) {
        const cdnUrl = CDN_BASE + filename;
        if (newContent.includes(cdnUrl)) {
          newContent = newContent.split(cdnUrl).join(localPath);
          changed = true;
        }
      }
      if (changed) {
        await db.update(moduleSections)
          .set({ content: newContent })
          .where(eq(moduleSections.id, row.id));
        updated++;
      }
    }
    return { success: true, updated, message: `Migrated ${updated} sections to self-hosted images` };
  }),

  /** Mission impact KPIs — separate from provider growth (MATURITY_ROADMAP / PSOT §18). */
  getMissionImpactKpis: adminProcedure
    .input(z.object({ lastDays: z.number().min(7).max(90).default(30) }).optional())
    .query(async ({ input }) => {
      const db = await getDb();
      const lastDays = input?.lastDays ?? 30;
      if (!db) {
        return {
          ok: false,
          lastDays,
          missionImpact: rollupMissionImpact([]),
          activePayingProviders30d: 0,
        };
      }

      const since = rollingHoursAgo(lastDays);
      const rows = await db
        .select({
          eventType: analyticsEvents.eventType,
          eventName: analyticsEvents.eventName,
          userId: analyticsEvents.userId,
          eventData: analyticsEvents.eventData,
        })
        .from(analyticsEvents)
        .where(gte(analyticsEvents.createdAt, since));

      const [activePayingProviders30d, careSignalDbReporters] = await Promise.all([
        countActivePayingProviders30d(db),
        db
          .selectDistinct({ userId: careSignalEvents.userId })
          .from(careSignalEvents)
          .where(gte(careSignalEvents.createdAt, since)),
      ]);

      const missionImpact = rollupMissionImpact(rows);
      missionImpact.careSignalActiveReporters30d = Math.max(
        missionImpact.careSignalActiveReporters30d,
        careSignalDbReporters.length
      );

      return {
        ok: true,
        lastDays,
        missionImpact,
        activePayingProviders30d,
      };
    }),

  /** Provider conversion funnel from provider_conversion events (CONVERSION plan). */
  getProviderConversionFunnel: adminProcedure
    .input(z.object({ lastDays: z.number().min(7).max(90).default(30) }).optional())
    .query(ttlQuery(60_000, async ({ input }) => {
      const db = await getDb();
      const lastDays = input?.lastDays ?? 30;
      if (!db) {
        return { ok: false, funnel: rollupProviderConversionFunnel([], lastDays) };
      }

      const since = rollingHoursAgo(lastDays);
      const rows = await db
        .select({
          eventType: analyticsEvents.eventType,
          eventName: analyticsEvents.eventName,
          userId: analyticsEvents.userId,
        })
        .from(analyticsEvents)
        .where(
          and(
            gte(analyticsEvents.createdAt, since),
            eq(analyticsEvents.eventType, "provider_conversion")
          )
        );

      return {
        ok: true,
        // The rollup never reads the (large) event payload, so it is not fetched.
        funnel: rollupProviderConversionFunnel(rows.map((r) => ({ ...r, eventData: null })), lastDays),
      };
    })),

  /** Fellowship §11 launch checklist — engineering automation + manual rows. */
  getFellowshipLaunchChecklist: adminProcedure.query(async () => {
    const db = await getDb();
    let careSignalEventsTableReady = false;
    if (db) {
      try {
        await db.select({ id: careSignalEvents.id }).from(careSignalEvents).limit(1);
        careSignalEventsTableReady = true;
      } catch {
        careSignalEventsTableReady = false;
      }
    }

    const items = evaluateFellowshipLaunchChecklist({
      careSignalEventsTableReady,
      careSignalEatBucketingTested: true,
      fellowTitleAutomationOnly: !FELLOWSHIP_LAUNCH_READINESS.fellowTitleEnabled,
      resusGpsDepthRulesImplemented: true,
      microCourseCompletionPipelineReady: true,
      streakGraceCatchUpTested: true,
      singleFellowshipDashboard: true,
      fellowBadgeGated: !FELLOWSHIP_LAUNCH_READINESS.fellowTitleEnabled,
      safeTruthNamingCorrect: true,
      privacyPolicyPublished: false,
      careSignalConsentImplemented: true,
      appealsProcessDocumented: true,
      accreditedListReady: false,
    });

    return {
      items,
      summary: checklistSummary(items),
      fellowTitleEnabled: FELLOWSHIP_LAUNCH_READINESS.fellowTitleEnabled,
    };
  }),
  /** Read-only clinical outcomes pilot config (CEO-gated env). */
    getClinicalPilotStatus: adminProcedure.query(() => {
    return {
      enabled: ENV.clinicalOutcomesPilotEnabled,
      pilotFacilityIds: ENV.pilotFacilityIds,
      onboardingDoc: "docs/PILOT_ONBOARDING_CHECKLIST.md",
      mouTemplateDoc: "docs/legal/PILOT_HOSPITAL_MOU_TEMPLATE.md",
    };
  }),
  /** Cross-programme payment summaries for Global Admin reporting. Read-only. */
  getPaymentLedger: adminProcedure
    .input(
      z.object({
        userId: z.number().int().positive().optional(),
        search: z.string().max(200).optional(),
        programKey: z.enum(["nerp", "ierp", "ilsp", "independent", "other"]).optional(),
        limit: z.number().int().min(1).max(5000).default(100),
        offset: z.number().int().min(0).default(0),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) return { rows: [], total: 0 };
      const { getAdminPaymentLedger } = await import("../lib/unified-payment-admin-ledger");
      return getAdminPaymentLedger(db, input);
    }),
});
