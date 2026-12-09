import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { eq } from "drizzle-orm";
import { providerProfiles } from "../drizzle/schema";
import { ENV } from "./_core/env";
import { sdk } from "./_core/sdk";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import * as db from "./db";
import { getUserByEmail, createUserWithPassword, insertAdminAuditLog, updateUserContactInfo } from "./db";
import { syncProviderProfileFacility } from "./services/facility-registry.service";
import { normalizeEmailForAuth } from "@shared/normalize-email";
import { normalizeUserPhone } from "@shared/user-phone";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

const authEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.string().email({ message: "Enter a valid email address" }));
import * as bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { sendEmail } from "./email-service";
import { trackEvent } from "./services/analytics.service";
import { enrollmentRouter } from "./routers/enrollment";
import { instructorRouter } from "./routers/instructor";
import { certificateRouter } from "./routers/certificates";
import { completionRecordsRouter } from "./routers/completion-records";
import { smsRouter } from "./routers/sms";
import { aiLearningRouter } from "./routers/ai-learning";
import { notificationsRouter } from "./routers/notifications";
import { securityRouter } from "./routers/security";
import { securityIntegrationRouter } from './routers/security-integration';
import { microCoursesRouter } from './routers/micro-courses'; // Legacy micro-courses router
import { googleWorkspaceRouter } from "./routers/google-workspace";
import { personalizationRouter } from "./routers/personalization";
import { paymentsRouter } from "./routers/payments";
import { collaborationRouter } from "./routers/collaboration";
import { gamificationRouter } from "./routers/gamification";
import { aiContentRouter } from "./routers/ai-content";
import { aiContentGeneration } from "./routers/ai-content-generation";
import { analyticsRouter } from "./routers/analytics";
import { searchRecommendationsRouter } from "./routers/search-recommendations";
import { liveTrainingRouter } from "./routers/live-training";
import { cmsRouter } from "./routers/cms";
import { emailAutomationRouter } from "./routers/email-automation";
import { emailCampaignsRouter } from "./routers/email-campaigns";
import { chatSupportRouter } from "./routers/chat-support";
import { aiAssistantRouter } from "./routers/ai-assistant";
import { careSignalEventsRouter } from "./routers/care-signal-events";
import { codeSignalEventsRouter } from "./routers/code-signal-events";
import { careSignalReviewRouter } from "./routers/care-signal-review";
import { sampleHistoryRouter } from "./routers/sample-history";
import { reportingRouter } from "./routers/reporting";
import { mobileRouter } from "./routers/mobile-features";
import { enterpriseRouter } from "./routers/enterprise";
import { advancedAnalyticsRouter } from "./routers/advanced-analytics";
import { marketplaceRouter } from "./routers/marketplace";
import { mpesaRouter } from "./routers/mpesa";
import { feedbackRouter } from "./routers/feedback";
import { eventsRouter } from "./routers/events";
import { performanceRouter } from "./routers/performance";
import { supportRouter } from "./routers/support";
import { dashboardsRouter } from "./routers/dashboards";
import { predictionsRouter } from "./routers/predictions";
import { emailRouter } from "./routers/email";
import { parentSafeTruthRouter } from "./routers/parent-safetruth";
import { safeTruthV1Router } from "./routers/safe-truth-v1";
import { adminStatsRouter } from "./routers/admin-stats";
import { finalExamRouter } from "./routers/final-exam";
import { trainingJourneyRouter } from "./routers/training-journey";
import { adminTeamRouter } from "./routers/admin-team";
import { facilitiesRouter } from "./routers/facilities";
import { facilityLinkingRouter } from "./routers/facility-linking";
import { referralsRouter } from "./routers/referrals";
import { myYearRouter } from "./routers/my-year";
import { referralProgramRouter, recordReferral } from "./routers/referral-program";
import { institutionRouter } from "./routers/institution";
import { institutionStaff360Router } from "./routers/institution-staff-360";
import { institutionAdminsRouter } from "./routers/institution-admins";
import { adminIssuesRouter } from "./routers/admin-issues";
import { completeFourRouter } from "./routers/complete-four";
import { adminMarketingRouter } from "./routers/admin-marketing";
import { institutionInternsRouter } from "./routers/institution-interns";
import { institutionDepartmentStaffRouter } from "./routers/institution-department-staff";
import { institutionRecoveryRouter } from "./routers/institution-recovery";
import { institutionVerificationRouter } from "./routers/institution-verification";
import { institutionBrandingRouter } from "./routers/institution-branding";
import { checkFullName } from "../shared/person-name";
import { personNameRouter } from "./routers/person-name";
import { credentialCheckRouter } from "./routers/credential-check";
import { institutionMemberReviewRouter } from "./routers/institution-member-review";
import { institutionLicenceFollowupRouter } from "./routers/institution-licence-followup";
import { dutyRotaRouter } from "./routers/duty-rota";
import { readinessBriefRouter } from "./routers/readiness-brief";
import { pricingRouter } from "./routers/pricing";
import { iersRouter } from "./routers/iers";
import { iersShiftTeamRouter } from "./routers/iers-shift-team";
import { iersReadinessRouter } from "./routers/iers-readiness";
import { iersTargetedReportsRouter } from "./routers/iers-targeted-reports";
import { iersAdaptiveLearningRouter } from "./routers/iers-adaptive-learning";
import { iersNotificationsRouter } from "./routers/iers-notifications";
import { cpdRouter } from "./routers/cpd";
import { institutionLearningRouter } from "./routers/institution-learning";
import { institutionAccountabilityRouter } from "./routers/institution-accountability";
import { institutionPerformanceRouter } from "./routers/institution-performance";
import { institutionProductsRouter } from "./routers/institution-products";
import { institutionalQiRouter } from "./routers/institutional-qi";
import { institutionalBillingRouter } from "./routers/institutional-billing";
import { institutionalNotificationsRouter } from "./routers/institutional-notifications";
import { institutionalLifeSupportRouter } from "./routers/institutional-life-support";
import { ilsContractsRouter } from "./routers/ils-contracts";
import { productionSecurityRouter } from "./routers/production-security";
import { predictiveAnalyticsRouter } from "./routers/predictive-analytics";
import { localizationRouter } from "./routers/localization";
import { mobileSyncRouter } from "./routers/mobile-sync";
import { incidentAlertsRouter } from "./routers/incident-alerts";
import { emrIntegrationRouter } from "./routers/emr-integration";
import { telemedicineRouter } from "./routers/telemedicine";
import { vitalsRouter } from "./routers/vitals";
import { cprClockRouter } from "./routers/cprClock";
import { cprOverrideRouter } from "./routers/cpr-override";
import { emergencyProtocolsRouter } from "./routers/emergencyProtocols";
import { alertsRouter } from "./routers/alerts";
import { diagnosisRouter } from "./routers/diagnosis";
import { learningRouter } from "./routers/learning";
import { outcomesRouter } from "./routers/outcomes";
import { investigationsRouter } from "./routers/investigations";
import { curriculumRouter } from "./routers/curriculum";
import { videoGenerationRouter } from "./routers/video-generation";
import { liveInstructorRouter } from "./routers/live-instructor";
import { hospitalLeaderboardsRouter } from "./routers/hospital-leaderboards";
import { realTimeAnalyticsRouter } from "./routers/real-time-analytics";
import { smsWhatsappRouter } from "./routers/sms-whatsapp";
import { aiAdaptiveLearningRouter } from "./routers/ai-adaptive-learning";
import { autonomousOperationsRouter } from "./routers/autonomous-operations";
import { executionTrackingRouter } from "./routers/execution-tracking";
import { revenueGenerationRouter } from "./routers/revenue-generation";
import { kaizenContinuousImprovementRouter } from "./routers/kaizen-continuous-improvement";
import { alutaContinuaRouter } from "./routers/aluta-continua";
import { regionalHubsRouter } from "./routers/regional-hubs";
import { complianceAutomationRouter } from "./routers/compliance-automation";
import { clinicalDecisionSupportRouter } from "./routers/clinical-decision-support";
import { patientMonitoringRouter } from "./routers/patient-monitoring";
import { researchSynthesisRouter } from "./routers/research-synthesis";
import { capacityBuildingRouter } from "./routers/capacity-building";
import { qualityImprovementRouter } from "./routers/quality-improvement";
import { continentalScalingRouter } from "./routers/continental-scaling";
import { automatedGradingRouter } from "./routers/automated-grading";
// Removed non-existent router imports to fix TypeScript errors
// These will be added back when the routers are implemented
import { patientRouter } from "./routers/patients";
import { interventionRouter } from "./routers/interventions";
import { providerRouter } from "./routers/provider";
import { cprSessionRouter } from "./routers/cpr-session";
import { cprEventLinkRouter } from "./routers/cpr-event-link";
import { guidelinesRouter } from "./routers/guidelines";
import { fellowshipPathwaysRouter } from "./routers/fellowship-pathways";
import { recommendationEngineRouter } from "./routers/recommendation-engine";
import { streakTrackingRouter } from "./routers/streak-tracking";
import { resusAutoLaunch } from "./routers/resus-auto-launch";
import { adminNotifications } from "./routers/admin-notifications";
import { ownerAlertsRouter } from "./routers/owner-alerts";
import { aclsDrillsRouter } from "./routers/acls-drills";
import { aclsTeamRouter } from "./routers/acls-team";
import { acquisitionRouter } from "./routers/acquisition";
import { aclsReviewRouter } from "./routers/acls-review";
import { institutionDepartmentReconciliation } from "./routers/institution-department-reconciliation";
import { facilityBenchmarking } from "./routers/facility-benchmarking";
import { coursesRouter } from "./routers/courses";
import { ierpRouter } from "./routers/ierp";
import { ierpCampaignsRouter } from "./routers/ierp-campaigns";
import { fellowshipRouter } from "./routers/fellowship";
import { professionalProgressRouter } from "./routers/professional-progress";
import { resusEventRouter } from "./routers/resus-event";
import { kaizenMetricsRouter } from "./routers/kaizen-metrics";
import { legalRouter } from "./routers/legal";
import { contentSafetyRouter } from "./routers/content-safety";
import { adminFeedbackRouter } from "./routers/platform-feedback";
import { adminLearningRouter } from "./routers/admin-learning";
import { adminEntitlementsRouter } from "./routers/admin-entitlements";
import { nerpRouter } from "./routers/nerp";
import { nerpCampaignsRouter } from "./routers/nerp-campaigns";
import { promotionalCampaignsRouter } from "./routers/promotional-campaigns";
import { practiceLabRouter } from "./routers/practice-lab";
import { challengeRouter } from "./routers/challenge";
import { blsPracticeRouter } from "./routers/bls-practice";
import { palsPracticeRouter } from "./routers/pals-practice";
import { nrpPracticeRouter } from "./routers/nrp-practice";
import { fpkbRouter } from "./routers/fpkb";

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => {
      if (!opts.ctx.user) return null;
      const { passwordHash: _passwordHash, ...safeUser } = opts.ctx.user;
      return safeUser;
    }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      if (ctx.user) {
        await db.createAuditLog({
          userId: ctx.user.id,
          action: 'LOGOUT',
          details: { ip: ctx.req.ip },
          timestamp: new Date(),
        }).catch(() => {});
      }
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
    register: publicProcedure
      .input(z.object({
        email: authEmailSchema,
        password: z.string().min(8).refine(
          (p) => /[a-zA-Z]/.test(p) && /\d/.test(p),
          "Password must contain at least one letter and one number"
        ),
        name: z.string().min(1, "Enter your full name as it should appear on your certificate").max(200),
        onlyTwoNames: z.boolean().optional(),
        userType: z.enum(["individual", "institutional"]),
        phoneMode: z.enum(["ke", "intl"]).optional(),
        phoneValue: z.string().max(64).optional(),
        referralCode: z.string().max(16).optional(),
        acceptTerms: z.literal(true, { message: "You must accept the Terms of Use" }),
        acceptPrivacy: z.literal(true, { message: "You must accept the Privacy Policy" }),
        acceptResusGpsIntendedUse: z.literal(true, {
          message: "You must acknowledge ResusGPS intended use",
        }),
      }))
      .mutation(async ({ input, ctx }) => {
        const email = normalizeEmailForAuth(input.email);
        const nameCheck = checkFullName(input.name, { onlyTwoNames: input.onlyTwoNames === true });
        if (!nameCheck.ok) throw new Error(nameCheck.message);
        const existing = await getUserByEmail(email);
        if (existing) throw new Error("Email already registered");
        let phone: string | null = null;
        if (input.phoneValue != null && String(input.phoneValue).trim() !== "") {
          const mode = input.phoneMode ?? "intl";
          const normalized = normalizeUserPhone({ mode, value: input.phoneValue });
          if (!normalized) {
            throw new Error(
              mode === "ke"
                ? "Enter a valid Kenya mobile number (9 digits after 0 or +254)."
                : "Enter a valid international number with country code (e.g. +447700900123)."
            );
          }
          phone = normalized;
        }
        const openId = `email:${email}`;
        const passwordHash = await bcrypt.hash(input.password, 10);
        const { id: userId } = await createUserWithPassword({
          openId,
          email,
          name: nameCheck.name,
          passwordHash,
          userType: input.userType,
          phone,
        });
        try {
          const { getDb: getNameDb } = await import("./db");
          const { userNameConfirmations } = await import("../drizzle/schema");
          const nameDb = await getNameDb();
          // They typed their name for the first time just now, so it counts as confirmed.
          if (nameDb) await nameDb.insert(userNameConfirmations).values({ userId, confirmedName: nameCheck.name, onlyTwoNames: input.onlyTwoNames === true }).onDuplicateKeyUpdate({ set: { confirmedName: nameCheck.name } });
        } catch (error) { console.warn("[register] name confirmation not recorded:", error instanceof Error ? error.message : error); }
        const { LEGAL_DOCUMENT_VERSIONS } = await import("@shared/legal-versions");
        const { recordRegistrationConsent, recordResusGpsAck } = await import("./lib/legal-consent");
        const ua = ctx.req.headers?.["user-agent"];
        const consentMeta = {
          ipAddress: ctx.req.ip,
          userAgent: typeof ua === "string" ? ua : undefined,
        };
        await recordRegistrationConsent(userId, {
          termsVersion: LEGAL_DOCUMENT_VERSIONS.termsOfUse,
          privacyVersion: LEGAL_DOCUMENT_VERSIONS.privacyPolicy,
          ...consentMeta,
        });
        if (input.acceptResusGpsIntendedUse) {
          await recordResusGpsAck(userId, LEGAL_DOCUMENT_VERSIONS.resusGpsDisclaimer, consentMeta);
        }
        await recordReferral(userId, input.referralCode);
        return { success: true };
      }),
    loginWithPassword: publicProcedure
      .input(
        z.object({
          email: authEmailSchema,
          password: z.string().min(1, "Password is required"),
        })
      )
      .mutation(async ({ input, ctx }) => {
        const email = normalizeEmailForAuth(input.email);
        const user = await getUserByEmail(email);
        if (!user?.passwordHash) {
          if (user && user.loginMethod && user.loginMethod !== "email") {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "This email is registered with a different sign-in method. Use the original provider sign-in, or reset your password to set one.",
            });
          }
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
        }
        const ok = await bcrypt.compare(input.password, user.passwordHash);
        if (!ok) {
          throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid email or password" });
        }
        const sessionMaxAgeMs = ENV.sessionMaxAgeMs;
        const sessionToken = await sdk.createSessionToken(user.openId, {
          name: user.name ?? "",
          expiresInMs: sessionMaxAgeMs,
        });
        const cookieOptions = getSessionCookieOptions(ctx.req);
        ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: sessionMaxAgeMs });
        await db.createAuditLog({
          userId: user.id,
          action: 'LOGIN_SUCCESS',
          details: { email, ip: ctx.req.ip },
          timestamp: new Date(),
        }).catch(() => {});
        return { success: true };
      }),
    updateUserType: protectedProcedure
      .input(z.object({ userType: z.enum(["individual", "institutional"]) }))
      .mutation(async ({ input, ctx }) => {
        await db.updateUserType(ctx.user.id, input.userType);
        if (input.userType === "individual") {
          await trackEvent({
            userId: ctx.user.id,
            eventType: "provider_conversion",
            eventName: "user_type_updated_to_provider",
            pageUrl: "/home",
            eventData: {
              selectedUserType: input.userType,
            },
            sessionId: `user_type_${ctx.user.id}`,
          });
        }
        return { success: true };
      }),
    requestPasswordReset: publicProcedure
      .input(z.object({ email: authEmailSchema }))
      .mutation(async ({ input }) => {
        const email = normalizeEmailForAuth(input.email);
        const user = await getUserByEmail(email);
        if (!user) return { success: true }; // Don't leak whether the address exists
        const deliverTo = (user.email?.trim() || email).toLowerCase();
        const token = randomBytes(32).toString("hex");
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        await db.createPasswordResetToken(user.id, token, expiresAt);
        const baseUrl = (ENV.appBaseUrl || "https://www.paedsresus.com").replace(/\/$/, "");
        const resetLink = `${baseUrl}/reset-password?token=${token}`;
        // Always prefer SES for auth mail (avoids SendGrid accepting mail that never arrives).
        const result = await sendEmail(
          deliverTo,
          "passwordReset",
          {
            userName: user.name || "User",
            resetLink,
          },
          "ses"
        );
        if (!result.success) {
          console.error(`[Auth] Failed to send password reset email to ${deliverTo}:`, result.error);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "We could not send the reset email. Please try again shortly or contact support@paedsresus.com.",
          });
        }
        return { success: true };
      }),
    resetPassword: publicProcedure
      .input(z.object({
        token: z.string().min(1),
        newPassword: z.string().min(8).refine(
          (p) => /[a-zA-Z]/.test(p) && /\d/.test(p),
          "Password must contain at least one letter and one number"
        ),
      }))
      .mutation(async ({ input }) => {
        const row = await db.getPasswordResetTokenByToken(input.token);
        if (!row) throw new Error("Invalid or expired reset link");
        if (new Date() > row.expiresAt) {
          await db.deletePasswordResetToken(input.token);
          throw new Error("Reset link has expired. Please request a new one.");
        }
        const passwordHash = await bcrypt.hash(input.newPassword, 10);
        await db.updateUserPasswordById(row.userId, passwordHash);
        await db.deletePasswordResetToken(input.token);
        await db.createAuditLog({
          userId: row.userId,
          action: 'PASSWORD_RESET',
          details: { method: 'reset_token' },
          timestamp: new Date(),
        }).catch(() => {});
        return { success: true };
      }),
    changePassword: protectedProcedure
      .input(z.object({
        currentPassword: z.string(),
        newPassword: z.string().min(8).refine(
          (p) => /[a-zA-Z]/.test(p) && /\d/.test(p),
          "Password must contain at least one letter and one number"
        ),
      }))
      .mutation(async ({ input, ctx }) => {
        const user = await db.getUserById(ctx.user.id);
        if (!user?.passwordHash) throw new Error("User not found");
        const ok = await bcrypt.compare(input.currentPassword, user.passwordHash);
        if (!ok) throw new Error("Current password is incorrect");
        const passwordHash = await bcrypt.hash(input.newPassword, 10);
        await db.updateUserPasswordById(ctx.user.id, passwordHash);
        await db.createAuditLog({
          userId: ctx.user.id,
          action: 'PASSWORD_CHANGED',
          details: { method: 'user_initiated' },
          timestamp: new Date(),
        }).catch(() => {});
        return { success: true };
      }),
     updateMyProfile: protectedProcedure
      .input(
        z.object({
          name: z.string().min(1, "Name is required").max(200),
          phoneMode: z.enum(["ke", "intl"]).optional(),
          phoneValue: z.string().max(64).optional(),
          cadre: z.string().trim().max(128).optional().nullable(),
          cadreOther: z.string().trim().max(128).optional().nullable(),
        })
      )
      .mutation(async ({ input, ctx }) => {
        let phone: string | null = ctx.user.phone ?? null;
        if (input.phoneValue !== undefined) {
          if (input.phoneValue == null || String(input.phoneValue).trim() === "") {
            phone = null;
          } else {
            const mode = input.phoneMode ?? "intl";
            const normalized = normalizeUserPhone({ mode, value: input.phoneValue });
            if (!normalized) {
              throw new Error(
                mode === "ke"
                  ? "Enter a valid Kenya mobile number (9 digits after 0 or +254)."
                  : "Enter a valid international number with country code (e.g. +447700900123)."
              );
            }
            phone = normalized;
          }
        }
        await updateUserContactInfo(ctx.user.id, {
          name: input.name.trim(),
          phone,
          cadre: input.cadre !== undefined ? input.cadre : undefined,
          cadreOther: input.cadreOther !== undefined ? input.cadreOther : undefined,
        });

        // Cadre is edited from Account settings, while facility/department are
        // held in providerProfiles. Re-run the existing facility sync after the
        // identity update so a provider who has just declared Staff/RN is
        // reconciled into the canonical institutional roster. The sync helper
        // deliberately preserves pending link status until an institution has
        // already granted and the provider has accepted membership.
        const profileDb = await db.getDb();
        if (profileDb) {
          const [providerProfile] = await profileDb
            .select({ facilityId: providerProfiles.facilityId })
            .from(providerProfiles)
            .where(eq(providerProfiles.userId, ctx.user.id))
            .limit(1);
          if (providerProfile?.facilityId != null) {
            await syncProviderProfileFacility(ctx.user.id, providerProfile.facilityId);
          }
        }

        await db.createAuditLog({
          userId: ctx.user.id,
          action: "PROFILE_UPDATED",
          details: {
            fields: [
              "name",
              input.phoneValue !== undefined ? "phone" : null,
              input.cadre !== undefined ? "cadre" : null,
              input.cadreOther !== undefined ? "cadreOther" : null,
            ].filter((f): f is string => f !== null)
          },
          timestamp: new Date(),
        }).catch(() => {});
        return { success: true };
      }),
  }),
  enrollment: enrollmentRouter,
  instructor: instructorRouter,
  certificates: certificateRouter,
  completionRecords: completionRecordsRouter,
  notifications: notificationsRouter,
  payments: paymentsRouter,
  emailCampaigns: emailCampaignsRouter,
  // institutionOnboarding: institutionOnboardingRouter, // Replaced by institution router
  chatSupport: chatSupportRouter,
  aiAssistant: aiAssistantRouter,
  careSignalEvents: careSignalEventsRouter,
  codeSignalEvents: codeSignalEventsRouter,
  careSignalReview: careSignalReviewRouter,
  sampleHistory: sampleHistoryRouter,
  mpesa: mpesaRouter,
  feedback: feedbackRouter,
  events: eventsRouter,
  performance: performanceRouter,
  support: supportRouter,
  dashboards: dashboardsRouter,
  // Mock / planning routers: off in production unless ENABLE_ASPIRATIONAL_APIS=true (see server/_core/env.ts).
  ...(ENV.exposeAspirationalApis
    ? {
        sms: smsRouter,
        analytics: analyticsRouter,
        email: emailRouter,
        predictions: predictionsRouter,
        predictiveAnalytics: predictiveAnalyticsRouter,
        realTimeAnalytics: realTimeAnalyticsRouter,
        autonomousOperations: autonomousOperationsRouter,
        executionTracking: executionTrackingRouter,
        revenueGeneration: revenueGenerationRouter,
        kaizen: kaizenContinuousImprovementRouter,
        // Unused by the client and backed by generated data: only exposed when ENABLE_ASPIRATIONAL_APIS=true.
        aiLearning: aiLearningRouter,
        security: securityRouter,
        googleWorkspace: googleWorkspaceRouter,
        personalization: personalizationRouter,
        collaboration: collaborationRouter,
        gamification: gamificationRouter,
        aiContent: aiContentRouter,
        searchRecommendations: searchRecommendationsRouter,
        liveTraining: liveTrainingRouter,
        cms: cmsRouter,
        emailAutomation: emailAutomationRouter,
        reporting: reportingRouter,
        mobile: mobileRouter,
        enterprise: enterpriseRouter,
        advancedAnalytics: advancedAnalyticsRouter,
        marketplace: marketplaceRouter,
        localization: localizationRouter,
        mobileSync: mobileSyncRouter,
        incidentAlerts: incidentAlertsRouter,
        emrIntegration: emrIntegrationRouter,
        telemedicine: telemedicineRouter,
        recommendationEngine: recommendationEngineRouter,
        smsWhatsapp: smsWhatsappRouter,
        // Moved here: these return invented data (e.g. a fake hospital leaderboard naming real hospitals), unused by the client.
        curriculum: curriculumRouter,
        videoGeneration: videoGenerationRouter,
        liveInstructor: liveInstructorRouter,
        hospitalLeaderboards: hospitalLeaderboardsRouter,
        alutaContinua: alutaContinuaRouter,
        regionalHubs: regionalHubsRouter,
        complianceAutomation: complianceAutomationRouter,
        clinicalDecisionSupport: clinicalDecisionSupportRouter,
        patientMonitoring: patientMonitoringRouter,
        researchSynthesis: researchSynthesisRouter,
        capacityBuilding: capacityBuildingRouter,
        qualityImprovement: qualityImprovementRouter,
        continentalScaling: continentalScalingRouter,
        automatedGrading: automatedGradingRouter,
      }
    : {}),
  parentSafeTruth: parentSafeTruthRouter,
  safeTruthV1: safeTruthV1Router,
  adminStats: adminStatsRouter,
  finalExam: finalExamRouter,
  trainingJourney: trainingJourneyRouter,
  adminTeam: adminTeamRouter,
  adminLearning: adminLearningRouter,
  adminEntitlements: adminEntitlementsRouter,
  nerp: nerpRouter,
  nerpCampaigns: nerpCampaignsRouter,
  promotionalCampaigns: promotionalCampaignsRouter,
  facilities: facilitiesRouter,
  facilityLinking: facilityLinkingRouter,
  fpkb: fpkbRouter,
  referrals: referralsRouter,
  referralProgram: referralProgramRouter,
  myYear: myYearRouter,
  institution: institutionRouter,
  institutionStaff360: institutionStaff360Router,
  institutionProducts: institutionProductsRouter,
  institutionalQi: institutionalQiRouter,
  institutionalBilling: institutionalBillingRouter,
  institutionalLifeSupport: institutionalLifeSupportRouter,
  ilsContracts: ilsContractsRouter,
  institutionAdmins: institutionAdminsRouter,
  institutionInterns: institutionInternsRouter,
  adminIssues: adminIssuesRouter,
  completeFour: completeFourRouter,
  adminMarketing: adminMarketingRouter,
  institutionDepartmentStaff: institutionDepartmentStaffRouter,
  institutionRecovery: institutionRecoveryRouter,
  institutionVerification: institutionVerificationRouter,
  institutionBranding: institutionBrandingRouter,
  personName: personNameRouter,
  credentialCheck: credentialCheckRouter,
  institutionMemberReview: institutionMemberReviewRouter,
  institutionLicenceFollowup: institutionLicenceFollowupRouter,
  dutyRota: dutyRotaRouter,
  readinessBrief: readinessBriefRouter,
  pricing: pricingRouter,
  iers: iersRouter,
  iersShiftTeam: iersShiftTeamRouter,
  iersReadiness: iersReadinessRouter,
  iersTargetedReports: iersTargetedReportsRouter,
  iersAdaptiveLearning: iersAdaptiveLearningRouter,
  iersNotifications: iersNotificationsRouter,
  cpd: cpdRouter,
  institutionLearning: institutionLearningRouter,
  institutionAccountability: institutionAccountabilityRouter,
  institutionPerformance: institutionPerformanceRouter,
  institutionalNotifications: institutionalNotificationsRouter,
  productionSecurity: productionSecurityRouter,
  vitals: vitalsRouter,
  cprClock: cprClockRouter,
  cprSession: cprSessionRouter,
  cprEventLink: cprEventLinkRouter,
  cprOverride: cprOverrideRouter,
  guidelines: guidelinesRouter,
  fellowshipPathways: fellowshipPathwaysRouter,
  streakTracking: streakTrackingRouter,
  emergencyProtocols: emergencyProtocolsRouter,
  alerts: alertsRouter,
  diagnosis: diagnosisRouter,
  learning: learningRouter,
  outcomes: outcomesRouter,
  investigations: investigationsRouter,
  aiAdaptiveLearning: aiAdaptiveLearningRouter,
  /** Operational KPI dashboard (/kaizen-dashboard); DB-backed metrics — not the aspirational Kaizen *continuous improvement* mock router. */
  kaizenMetrics: kaizenMetricsRouter,
  // TODO: Re-add these routers after implementation
  // aiContentGeneration,
  // globalInfrastructure,
  // predictiveIntervention,
  // exponentialScaling,
  // aiPersonalization,
  // globalCoordination,
  // autonomousGlobalOps,
  // healthcareWorkerCommunity,
  // directRevenue,
  // realTimeImpact,
  // peerAdoption,
  // healthcareWorkerDirect,
  // viralReferral,
  // coreExponential,
  // TODO: Re-add these routers after implementation
  // kaizenAutomation: kaizenAutomationRouter,
  // kaizenIntegration: kaizenIntegrationRouter,
  // kaizenRealMetrics: kaizenRealMetricsRouter,
  // kaizenFeedbackLoop: kaizenFeedbackLoopRouter,
  // kaizenTOC: kaizenTOCRouter,
  // ml: mlRouter,
  // autonomousOrchestration: autonomousOrchestrationRouter,
  patients: patientRouter,
  interventions: interventionRouter,
  provider: providerRouter,
  resusAutoLaunch,
  adminNotifications,
  ownerAlerts: ownerAlertsRouter,
  aclsDrills: aclsDrillsRouter,
  aclsTeam: aclsTeamRouter,
  acquisition: acquisitionRouter,
  aclsReview: aclsReviewRouter,
  institutionDepartmentReconciliation,
  facilityBenchmarking,
  securityIntegration: securityIntegrationRouter,
  microCourses: microCoursesRouter,
  courses: coursesRouter,
  ierp: ierpRouter,
  ierpCampaigns: ierpCampaignsRouter,
  fellowship: fellowshipRouter,
  professionalProgress: professionalProgressRouter,
  resusEvent: resusEventRouter,
  legal: legalRouter,
  contentSafety: contentSafetyRouter,
  adminFeedback: adminFeedbackRouter,
  practiceLab: practiceLabRouter,
  challenge: challengeRouter,
  blsPractice: blsPracticeRouter,
  palsPractice: palsPracticeRouter,
  nrpPractice: nrpPracticeRouter,
});

export type AppRouter = typeof appRouter;
