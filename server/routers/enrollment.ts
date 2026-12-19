import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { eq, and, desc } from "drizzle-orm";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "../_core/trpc";
import { assertTrainingWorkspaceOrAdmin } from "../lib/training-workspace-guard";
import { closeBlsDoneElsewhere, findClosableBlsEnrolment, findDoneElsewhereClosure } from "../lib/bls-done-elsewhere";
import {
  createEnrollment,
  getEnrollmentsByUserId,
  createPayment,
  getPaymentsByEnrollmentId,
  createSmsReminder,
  getDb,
} from "../db";
import { enrollments, payments, courses, microCourseEnrollments } from "../../drizzle/schema";
import { issueCertificateForEnrollmentIfEligible } from "../certificates";
import { trackEvent, trackPaymentInitiation } from "../services/analytics.service";
import { ensurePaediatricSepticShockCatalog, getPaediatricSepticShockCourseId } from "../lib/ensure-paediatric-septic-shock-catalog";
import {
  getSeriouslyIllChildFellowshipCourseId,
} from "../lib/ensure-seriously-ill-child-fellowship-catalog";
import { ensureBlsCatalog } from "../lib/ensure-bls-acls-catalog";
import { getBlsV2Audience, isBlsV2Course } from "../lib/bls-course-versions";
import {
  resolveAhaCourseAnchor,
  type AhaAnchorProgramType,
} from "../lib/resolve-aha-course-anchor";
import { isAhaProgramType } from "../../shared/training-product-taxonomy";
import { isPaidEnrollmentStatus } from "../../shared/payment-success";
import { getAhaAccessDecision } from "../lib/aha-access";
import { calculateEntitlementPrice, consumeGlobalEntitlement, findActiveGlobalEntitlement, findActiveShareableEntitlement } from "../lib/global-entitlements";
import {
  INTUBATION_SAMPLE_MICRO_COURSE_ID,
  ensureIntubationSampleCourseCatalog,
  getIntubationSampleCourseId,
} from "../lib/ensure-intubation-sample-course-catalog";
import { checkOwnedMicroCourseStk } from "../lib/micro-course-stk-status";
import { canStartNewStkAttempt } from "../lib/stk-payment-policy";
import { withStkCourseLock } from "../lib/stk-course-lock";
import { getMpesaConfigReadiness } from "../lib/mpesa-config";
import { normalizeKenyanPhoneNumber } from "../../shared/kenyan-phone";
// NEW: Enrollment system imports
// @ts-ignore - dynamic imports
import type { getCourseDetails, isUserEnrolled, createEnrollment as createEnrollmentDb } from "../db-enrollment";

/** Server analytics for micro-course `enrollWithPayment` (PSoT / EVENT_TAXONOMY `course_enrollment`). */
async function trackMicroCourseEnrollWithPayment(params: {
  userId: number;
  courseIdSlug: string;
  microCourseId: number;
  enrollmentId: number;
  paymentMethod: "m-pesa" | "admin-free" | "promo-code";
  amountPaid: number;
  promoCodeId?: number | null;
}) {
  await trackEvent({
    userId: params.userId,
    eventType: "course_enrollment",
    eventName: `Micro-course enroll ${params.courseIdSlug}`,
    eventData: {
      courseType: "micro_course",
      courseId: params.courseIdSlug,
      microCourseId: params.microCourseId,
      enrollmentId: params.enrollmentId,
      paymentMethod: params.paymentMethod,
      amountPaid: params.amountPaid,
      promoCodeId: params.promoCodeId ?? undefined,
      source: "enroll_with_payment",
    },
    sessionId: `micro_enrollment_${params.enrollmentId}`,
  });
}

const enrollmentSchema = z.object({
  programType: z.enum(["bls", "acls", "pals", "fellowship", "instructor", "heartsaver", "nrp"]),
  trainingDate: z.date(),
  /**
   * PALS only — ADF catalog SKUs (legacy Paeds Resus micro-courses under programType=pals).
   * Omit for AHA PALS certification (uses canonical AHA catalog row via resolveAhaCourseAnchor).
   */
  pricingSku: z.enum(["pals", "pals_septic"]).optional(),
});

async function resolveTrainingCourseIdOnCreate(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  input: { programType: string; pricingSku?: "pals" | "pals_septic" }
): Promise<number | null> {
  if (input.programType === "pals") {
    if (input.pricingSku === "pals_septic") {
      await ensurePaediatricSepticShockCatalog(db);
      return getPaediatricSepticShockCourseId(db);
    }
    if (input.pricingSku === "pals") {
      return getSeriouslyIllChildFellowshipCourseId(db);
    }
    const anchor = await resolveAhaCourseAnchor(db, "pals");
    return anchor?.id ?? null;
  }

  if (isAhaProgramType(input.programType)) {
    let anchor = await resolveAhaCourseAnchor(db, input.programType as AhaAnchorProgramType);
    if (input.programType === "bls" && getBlsV2Audience() !== "off" && !isBlsV2Course(anchor)) {
      // New BLS enrolments must start on the current curriculum. If it has not been
      // provisioned yet, create it now (single-flight) rather than pin to the old one.
      try {
        await ensureBlsCatalog(db);
        anchor = await resolveAhaCourseAnchor(db, "bls");
      } catch (error) {
        console.error("[enrollment.create] BLS v2 provisioning failed; using existing course:", error);
      }
    }
    return anchor?.id ?? null;
  }

  return null;
}

const paymentSchema = z.object({
  enrollmentId: z.number(),
  amount: z.number(), // in cents (KES)
  paymentMethod: z.enum(["mpesa", "bank_transfer", "card"]),
  transactionId: z.string().optional(),
});

export const enrollmentRouter = router({
  // Create a new enrollment
  create: protectedProcedure
    .input(enrollmentSchema)
    .mutation(async ({ input, ctx }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      let courseId: number | null = null;

      if (db && isAhaProgramType(input.programType)) {
        const ahaAccess = await getAhaAccessDecision(db, ctx.user.id, input.programType as AhaAnchorProgramType);
        if (!ahaAccess.allowed) {
          throw new TRPCError({ code: "FORBIDDEN", message: ahaAccess.message });
        }
      }

      if (db && (input.programType === "pals" || isAhaProgramType(input.programType))) {
        courseId = await resolveTrainingCourseIdOnCreate(db, input);
        if (courseId == null) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Could not resolve course catalog for this program. Try again or contact support.",
          });
        }
      }

      let result: { id: number } | null;
      try {
        result = await createEnrollment({
          userId: ctx.user.id,
          programType: input.programType,
          trainingDate: input.trainingDate,
          paymentStatus: isAhaProgramType(input.programType) ? "pending" : "completed",
          courseId,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/courseId|Unknown column/i.test(msg)) {
          console.error("[enrollment.create] schema missing enrollments.courseId — run db:apply-0029", e);
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message:
              "Enrollment is temporarily unavailable (database update required). If you run the platform: apply migration enrollments.courseId (pnpm run db:apply-0029). Otherwise contact support.",
          });
        }
        throw e;
      }

      const enrollmentId = result?.id ?? 0;
      if (!enrollmentId) throw new Error("Failed to create enrollment");

      // Create SMS reminder for enrollment confirmation
      if (ctx.user.phone) {
        await createSmsReminder({
          enrollmentId,
          userId: ctx.user.id,
          phoneNumber: ctx.user.phone,
          reminderType: "enrollment_confirmation",
          status: "pending",
          createdAt: new Date(),
        });
      }

      await trackEvent({
        userId: ctx.user.id,
        eventType: "course_enrollment",
        eventName: `Enroll ${input.programType}`,
        eventData: {
          courseType: input.programType,
          pricingSku: input.pricingSku ?? null,
          enrollmentId,
          coursePrice: 0,
          source: "enrollment_create",
        },
        sessionId: `enrollment_${enrollmentId}`,
      });

      return { success: true, enrollmentId };
    }),

  // Get user's enrollments
  getByUserId: protectedProcedure.query(async ({ ctx }) => {
    return await getEnrollmentsByUserId(ctx.user.id);
  }),

  /** "Done BLS elsewhere": the BLS enrolment this learner could close, or the closure they already made. */
  getBlsDoneElsewhere: protectedProcedure.query(async ({ ctx }) => {
    assertTrainingWorkspaceOrAdmin(ctx.user);
    const db = await getDb();
    if (!db) return { closable: null, closure: null };
    const closable = await findClosableBlsEnrolment(db, ctx.user.id);
    const closure = closable ? null : await findDoneElsewhereClosure(db, ctx.user.id);
    return { closable, closure };
  }),

  /**
   * Learner says they did BLS somewhere else. No card or code is asked for. The month is optional and the
   * marketing box is an unticked opt-in; both are stored only when the learner provides them.
   */
  markBlsDoneElsewhere: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number().int().positive(),
        month: z.string().max(7).optional(),
        marketingOptIn: z.boolean().default(false),
      })
    )
    .mutation(async ({ input, ctx }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const result = await closeBlsDoneElsewhere(db, {
        enrollmentId: input.enrollmentId,
        actor: { kind: "learner", userId: ctx.user.id },
        month: input.month,
        marketingOptIn: input.marketingOptIn,
      });
      if (!result.ok) {
        throw new TRPCError({ code: result.code === "invalid_month" ? "BAD_REQUEST" : "PRECONDITION_FAILED", message: result.message });
      }
      return { success: true, month: result.month, marketingRecorded: result.marketingRecorded };
    }),

  /** Admin version, for learners who tell us on WhatsApp. No marketing field exists here: an admin cannot consent for a learner. */
  adminMarkBlsDoneElsewhere: adminProcedure
    .input(z.object({ enrollmentId: z.number().int().positive(), month: z.string().max(7).optional() }))
    .mutation(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const result = await closeBlsDoneElsewhere(db, {
        enrollmentId: input.enrollmentId,
        actor: { kind: "admin", userId: ctx.user.id },
        month: input.month,
      });
      if (!result.ok) {
        throw new TRPCError({ code: result.code === "invalid_month" ? "BAD_REQUEST" : result.code === "not_found" ? "NOT_FOUND" : "PRECONDITION_FAILED", message: result.message });
      }
      return { success: true, userId: result.userId, month: result.month };
    }),

  // Get enrollment details (current user only — used to lock Payment to the same enrollment as Enroll)
  getById: protectedProcedure
    .input(z.object({ enrollmentId: z.number() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      }
      const rows = await db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      let courseTitle: string | null = null;
      if (row.courseId != null) {
        const ct = await db
          .select({ title: courses.title })
          .from(courses)
          .where(eq(courses.id, row.courseId))
          .limit(1);
        courseTitle = ct[0]?.title ?? null;
      }
      return { ...row, courseTitle };
    }),

  /**
   * Validates paid enrollment for Google Ads conversion thank-you page.
   * Bank transfer: do not link here until webhook/admin marks payment completed.
   */
  getPaymentSuccessView: protectedProcedure
    .input(
      z.object({
        enrollmentId: z.number(),
        courseId: z.string().optional(),
        programType: z.string().optional(),
      })
    )
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      }
      const rows = await db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
        .limit(1);
      const row = rows[0];
      if (!row) {
        return { ok: false as const, reason: "not_found" as const };
      }
      if (!isPaidEnrollmentStatus(row.paymentStatus)) {
        return {
          ok: false as const,
          reason: "unpaid" as const,
          paymentStatus: row.paymentStatus,
        };
      }
      let courseTitle: string | null = null;
      if (row.courseId != null) {
        const ct = await db
          .select({ title: courses.title })
          .from(courses)
          .where(eq(courses.id, row.courseId))
          .limit(1);
        courseTitle = ct[0]?.title ?? null;
      }
      const courseSlug = input.courseId ?? input.programType ?? row.programType;
      return {
        ok: true as const,
        enrollmentId: row.id,
        programType: row.programType,
        courseId: courseSlug,
        courseDbId: row.courseId,
        courseTitle,
        amountPaidCents: row.amountPaid ?? 0,
      };
    }),

  // Record a payment
  recordPayment: protectedProcedure
    .input(paymentSchema)
    .mutation(async ({ input, ctx }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (db && ctx.user.role !== "admin") {
        const owned = await db
          .select({ id: enrollments.id })
          .from(enrollments)
          .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
          .limit(1);
        if (!owned.length) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Enrollment not found" });
        }
      }
      const result = await createPayment({
        enrollmentId: input.enrollmentId,
        userId: ctx.user.id,
        amount: input.amount,
        paymentMethod: input.paymentMethod,
        transactionId: input.transactionId,
        status: "pending",
        smsConfirmationSent: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const paymentId = result?.id ?? 0;
      if (!paymentId) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to record payment" });
      }

      // Create SMS reminder for payment confirmation
      if (ctx.user.phone) {
        await createSmsReminder({
          enrollmentId: input.enrollmentId,
          userId: ctx.user.id,
          phoneNumber: ctx.user.phone,
          reminderType: "payment_reminder",
          status: "pending",
          createdAt: new Date(),
        });
      }

      return { success: true, paymentId };
    }),

  // Get payments for an enrollment (only if it belongs to the current user)
  getPaymentsByEnrollmentId: protectedProcedure
    .input(z.object({ enrollmentId: z.number() }))
    .query(async ({ input, ctx }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      }
      const own = await db
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
        .limit(1);
      if (!own.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Enrollment not found" });
      }
      return await getPaymentsByEnrollmentId(input.enrollmentId);
    }),

  // Public caller-authored M-Pesa verification is disabled. Payment truth must
  // come from the provider callback/reconciliation path tied to a server order.
  verifyMpesaPayment: publicProcedure
    .input(z.object({
      transactionId: z.string(),
      amount: z.number(),
      phoneNumber: z.string(),
    }))
    .mutation(async () => {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Payment verification is only available through the signed provider callback or authenticated reconciliation flow.",
      });
    }),

  /** Redeem a shareable, course-scoped admin access code without initiating M-Pesa. */
  redeemSelfPayAccessCode: protectedProcedure
    .input(z.object({ courseId: z.string().trim().min(1), accessCode: z.string().trim().min(8).max(64) }))
    .mutation(async ({ ctx, input }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const { ensureMicroCoursesCatalog } = await import("../lib/micro-course-catalog");
      await ensureMicroCoursesCatalog();
      const { getCourseDetails, isUserEnrolled, createEnrollment: createEnrollmentDb } = await import("../db-enrollment");
      const course = await getCourseDetails(input.courseId);
      if (!course) throw new TRPCError({ code: "NOT_FOUND", message: "Self-pay course not found" });
      if (course.prerequisiteId) {
        const { hasCompletedMicroCourse } = await import("../db-enrollment");
        if (!(await hasCompletedMicroCourse(ctx.user.id, course.prerequisiteId))) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Complete the foundational course before redeeming access to this advanced course." });
        }
      }
      const entitlement = await findActiveShareableEntitlement(db, input.accessCode, input.courseId, "self_pay", new Date(), ctx.user.email);
      if (!entitlement) throw new TRPCError({ code: "BAD_REQUEST", message: "This access code is invalid, expired, exhausted, or for a different course." });
      const existingEnrollment = await db
        .select({ id: microCourseEnrollments.id })
        .from(microCourseEnrollments)
        .where(and(eq(microCourseEnrollments.userId, ctx.user.id), eq(microCourseEnrollments.microCourseId, course.id)))
        .limit(1);
      const enrollmentId = existingEnrollment[0]?.id ?? null;
      const applied = await consumeGlobalEntitlement(db, {
        entitlementId: entitlement.id,
        targetUserId: ctx.user.id,
        targetInstitutionalAccountId: null,
        programType: "self_pay",
        selfPayCourseId: input.courseId,
        resourceReference: `micro-course-enrollment-${enrollmentId ?? "new"}-${ctx.user.id}`,
        originalAmountKes: Math.ceil(course.price / 100),
        redeemedByUserId: ctx.user.id,
      });
      if (!applied) throw new TRPCError({ code: "CONFLICT", message: "This access code has just been used or is no longer available." });
      if (enrollmentId != null) {
        await db.update(microCourseEnrollments).set({ paymentStatus: "free", paymentMethod: "admin-free", entitlementId: entitlement.id, amountPaid: 0, updatedAt: new Date() }).where(eq(microCourseEnrollments.id, enrollmentId));
        return { success: true as const, alreadyEnrolled: true as const, enrollmentId, message: "Access granted. Your existing enrollment is now unlocked." };
      }
      const enrollment = await createEnrollmentDb({ userId: ctx.user.id, microCourseId: course.id, paymentMethod: "admin-free", amountPaid: 0, entitlementId: entitlement.id, paymentStatus: "free" });
      await trackMicroCourseEnrollWithPayment({ userId: ctx.user.id, courseIdSlug: input.courseId, microCourseId: course.id, enrollmentId: enrollment.insertId, paymentMethod: "admin-free", amountPaid: 0 });
      return { success: true as const, alreadyEnrolled: false as const, enrollmentId: enrollment.insertId, message: "Access granted. You can start the course now." };
    }),

  /** Redeem a shareable full-waiver code for an independent AHA life-support course. */
  redeemAhaAccessCode: protectedProcedure
    .input(z.object({ programType: z.enum(["bls", "acls", "pals", "heartsaver", "nrp", "instructor"]), accessCode: z.string().trim().min(8).max(64) }))
    .mutation(async ({ ctx, input }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      const anchor = await resolveAhaCourseAnchor(db, input.programType as AhaAnchorProgramType);
      if (!anchor) throw new TRPCError({ code: "NOT_FOUND", message: "This AHA course is not available in the catalog." });
      if (input.programType === "acls" || input.programType === "pals") {
        const [bls] = await db.select({ cognitiveModulesComplete: enrollments.cognitiveModulesComplete })
          .from(enrollments)
          .where(and(eq(enrollments.userId, ctx.user.id), eq(enrollments.programType, "bls")))
          .orderBy(desc(enrollments.updatedAt))
          .limit(1);
        if (!bls?.cognitiveModulesComplete) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Complete the BLS cognitive course before accessing this AHA course." });
        }
      }
      const entitlement = await findActiveShareableEntitlement(db, input.accessCode, input.programType, input.programType, new Date(), ctx.user.email);
      if (!entitlement) throw new TRPCError({ code: "BAD_REQUEST", message: "This access code is invalid, expired, exhausted, or for a different AHA course." });
      const [existing] = await db.select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.userId, ctx.user.id), eq(enrollments.programType, input.programType)))
        .limit(1);
      const targetEnrollmentId = existing?.id ?? 0;
      const applied = await consumeGlobalEntitlement(db, { entitlementId: entitlement.id, targetUserId: ctx.user.id, targetInstitutionalAccountId: null, programType: input.programType, selfPayCourseId: input.programType, resourceReference: `aha-enrollment-${targetEnrollmentId || "new"}-${ctx.user.id}`, originalAmountKes: 0, redeemedByUserId: ctx.user.id });
      if (!applied) throw new TRPCError({ code: "CONFLICT", message: "This access code has just been used or is no longer available." });
      if (existing) {
        await db.update(enrollments).set({ paymentStatus: "completed", amountPaid: 0, updatedAt: new Date() }).where(eq(enrollments.id, existing.id));
        return { success: true as const, alreadyEnrolled: true as const, enrollmentId: existing.id, message: "Access granted. Your existing AHA enrollment is now unlocked." };
      }
      const enrollment = await createEnrollment({ userId: ctx.user.id, programType: input.programType, courseId: anchor.id, trainingDate: new Date(), paymentStatus: "completed", amountPaid: 0, createdAt: new Date(), updatedAt: new Date() });
      if (!enrollment) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to create the AHA enrollment." });
      return { success: true as const, alreadyEnrolled: false as const, enrollmentId: enrollment.id, message: "Access granted. You can start the AHA course now." };
    }),

  // NEW: Enroll with payment (M-Pesa, admin free, or promo code)
  enrollWithPayment: protectedProcedure
    .input(
      z.object({
        courseId: z.string(), // e.g., "asthma-i"
        phoneNumber: z.string().optional(), // Required for M-Pesa
        promoCode: z.string().optional(),
        paymentPath: z.enum(["stk_push", "manual_lipa"]).optional(),
        retryStk: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const result = await withStkCourseLock(`${ctx.user.id}:${input.courseId}`, async () => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      try {
        const { ensureMicroCoursesCatalog } = await import("../lib/micro-course-catalog");
        await ensureMicroCoursesCatalog();

        const {
          validatePromoCode,
          getCourseDetails,
          calculateFinalPrice,
          isUserEnrolled,
          getPendingMpesaEnrollment,
          setEnrollmentCheckoutRequestId,
          createEnrollment: createEnrollmentDb,
          incrementPromoCodeUsage,
          isUserAdmin,
        } = await import("../db-enrollment");

        const userId = ctx.user.id;
        const db = await getDb();
        if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
        const isIntubationSample = input.courseId === INTUBATION_SAMPLE_MICRO_COURSE_ID;

        async function ensureIntubationLearningEnrollment(
          paymentStatus: "pending" | "completed",
          amountPaidCents: number
        ): Promise<number | null> {
          if (!isIntubationSample) return null;
          const db = await getDb();
          if (!db) return null;
          await ensureIntubationSampleCourseCatalog(db);
          const intubationCourseId = await getIntubationSampleCourseId(db);
          if (intubationCourseId == null) return null;

          const existing = await db
            .select({ id: enrollments.id, paymentStatus: enrollments.paymentStatus })
            .from(enrollments)
            .where(
              and(
                eq(enrollments.userId, userId),
                eq(enrollments.programType, "fellowship"),
                eq(enrollments.courseId, intubationCourseId)
              )
            )
            .orderBy(desc(enrollments.id))
            .limit(1);

          const row = existing[0];
          if (!row || (paymentStatus === "pending" && row.paymentStatus === "completed")) {
            const created = await createEnrollment({
              userId,
              programType: "fellowship",
              trainingDate: new Date(),
              paymentStatus,
              amountPaid: paymentStatus === "completed" ? amountPaidCents : 0,
              courseId: intubationCourseId,
              createdAt: new Date(),
              updatedAt: new Date(),
            });
            return created?.id ?? null;
          }

          await db
            .update(enrollments)
            .set({
              paymentStatus,
              amountPaid:
                paymentStatus === "completed"
                  ? amountPaidCents
                  : row.paymentStatus === "completed"
                    ? amountPaidCents
                    : 0,
              updatedAt: new Date(),
            })
            .where(eq(enrollments.id, row.id));
          return row.id;
        }

        const course = await getCourseDetails(input.courseId);
        if (!course) {
          throw new Error("Course not found");
        }

        if (course.prerequisiteId) {
          const { hasCompletedMicroCourse } = await import("../db-enrollment");
          const prereqMet = await hasCompletedMicroCourse(userId, course.prerequisiteId);
          if (!prereqMet) {
            const { MICRO_COURSE_CATALOG } = await import("../lib/micro-course-catalog");
            const prereqTitle =
              MICRO_COURSE_CATALOG.find((r) => r.courseId === course.prerequisiteId)?.title ??
              course.prerequisiteId;
            return {
              success: false,
              error: `Complete ${prereqTitle} before enrolling in this advanced course.`,
              prerequisiteBlocked: true,
            };
          }
        }

        const alreadyEnrolled = await isUserEnrolled(userId, course.id);
        if (alreadyEnrolled) {
          return {
            success: false,
            error: "Already enrolled in this course",
          };
        }

        const isManualLipaPath = input.paymentPath === "manual_lipa";
        const normalizedPhone = input.phoneNumber ? normalizeKenyanPhoneNumber(input.phoneNumber) : null;
        if (input.phoneNumber && !normalizedPhone) return { success: false, error: "Enter a valid Kenyan M-Pesa mobile number." };
        const readiness = getMpesaConfigReadiness();

        async function startStk(enrollmentId: number, amountCents: number, previousPaymentUnconfirmed = false) {
          const learningEnrollmentId = await ensureIntubationLearningEnrollment("pending", amountCents);
          if (!normalizedPhone) return { success: false, error: "Phone number required for M-Pesa payment" };
          if (!readiness.stkPushOffered) return { success: false, error: "M-Pesa checkout is unavailable on this server. Contact support or use manual payment." };
          const { initiateStkPush } = await import("../mpesa");
          const { buildStkAccountReference } = await import("../lib/daraja-account-reference");
          // Persist reservation before the external request. An uncertain transport
          // outcome must not create repeated prompts when the modal is reopened.
          await setEnrollmentCheckoutRequestId(enrollmentId, "STK_IN_FLIGHT");
          const mpesaResult = await initiateStkPush({ phoneNumber: normalizedPhone,
            amount: Math.ceil(amountCents / 100),
            accountReference: buildStkAccountReference({ enrollmentId, learnerName: ctx.user.name, userId }),
            transactionDesc: course!.title, orderId: `ENROLL-${enrollmentId}` });
          if (!mpesaResult.success || !mpesaResult.checkoutRequestID) {
            return { success: true, enrollmentId, paymentMethod: "m-pesa", amountPaid: amountCents,
              learningEnrollmentId, previousPaymentUnconfirmed: true,
              message: mpesaResult.error || "Payment request outcome is not confirmed. Check your M-Pesa SMS before retrying." };
          }
          try { await setEnrollmentCheckoutRequestId(enrollmentId, mpesaResult.checkoutRequestID); }
          catch (error) {
            console.error("[M-Pesa STK] accepted but checkout persistence failed", JSON.stringify({ enrollmentId, checkoutRequestId: mpesaResult.checkoutRequestID }));
            throw error;
          }
          void trackPaymentInitiation(userId, Math.ceil(amountCents / 100), "m-pesa", `stk_${mpesaResult.checkoutRequestID}`)
            .catch(err => console.error("[Analytics] trackPaymentInitiation:", err));
          return { success: true, enrollmentId, paymentMethod: "m-pesa", amountPaid: amountCents,
            learningEnrollmentId, checkoutRequestId: mpesaResult.checkoutRequestID, previousPaymentUnconfirmed,
            message: "Safaricom accepted the payment request. Delivery to your phone is not yet confirmed." };
        }

        const pendingMpesaEnrollment = await getPendingMpesaEnrollment(userId, course.id);
        if (pendingMpesaEnrollment) {
          const amountCents = pendingMpesaEnrollment.amountPaid ?? course.price;
          const checkout = pendingMpesaEnrollment.transactionId;
          const providerCheckout = Boolean(checkout && checkout.startsWith("ws_"));
          const status = providerCheckout ? await checkOwnedMicroCourseStk({ enrollmentId: pendingMpesaEnrollment.id, userId, checkoutRequestId: checkout! }) : null;
          if (status?.status === "completed") {
            const learningEnrollmentId = await ensureIntubationLearningEnrollment("completed", amountCents);
            return { success: true, paymentCompleted: true, enrollmentId: pendingMpesaEnrollment.id,
              paymentMethod: "m-pesa", amountPaid: amountCents, checkoutRequestId: checkout, learningEnrollmentId,
              message: "Payment confirmed. Your course is active." };
          }
          const canRetry = status?.resultCode !== "2031" && canStartNewStkAttempt({ outcome: status?.status ?? "pending",
            explicitRetry: input.retryStk === true, updatedAt: pendingMpesaEnrollment.createdAt });
          if (isManualLipaPath || !canRetry) {
            const learningEnrollmentId = await ensureIntubationLearningEnrollment("pending", amountCents);
            return { success: true, enrollmentId: pendingMpesaEnrollment.id, paymentMethod: "m-pesa", amountPaid: amountCents,
              checkoutRequestId: providerCheckout ? checkout : undefined, learningEnrollmentId,
              previousPaymentUnconfirmed: true, message: status?.errorMessage || "Previous payment is not confirmed. No new prompt was sent. Check your M-Pesa SMS before an explicit retry." };
          }
          if (!normalizedPhone) return { success: false, error: "Phone number required for M-Pesa retry" };
          // Never overwrite the previous checkout: late callbacks remain resolvable.
          const nextAttempt = await createEnrollmentDb({ userId, microCourseId: course.id, paymentMethod: "m-pesa",
            amountPaid: amountCents, promoCodeId: pendingMpesaEnrollment.promoCodeId ?? undefined,
            entitlementId: pendingMpesaEnrollment.entitlementId ?? undefined });
          return await startStk(nextAttempt.insertId, amountCents, status?.status === "pending" || !status);
        }
        const namedEntitlement = await findActiveGlobalEntitlement(db, { programType: "self_pay", userId, selfPayCourseId: input.courseId });
        const namedEntitlementPrice = namedEntitlement ? calculateEntitlementPrice(Math.ceil(course.price / 100), namedEntitlement.benefitType, namedEntitlement.discountPercent) : null;

        if (namedEntitlement && namedEntitlementPrice) {
          if (namedEntitlementPrice.effectiveAmountKes === 0) {
            const learningEnrollmentId = await ensureIntubationLearningEnrollment("completed", 0);
            const enrollment = await createEnrollmentDb({
              userId,
              microCourseId: course.id,
              paymentMethod: "admin-free",
              amountPaid: 0,
              entitlementId: namedEntitlement.id,
              paymentStatus: "free",
            });
            const applied = await consumeGlobalEntitlement(db, {
              entitlementId: namedEntitlement.id,
              targetUserId: userId,
              programType: "self_pay",
              selfPayCourseId: input.courseId,
              resourceReference: `micro-course-enrollment-${enrollment.insertId}`,
              originalAmountKes: namedEntitlementPrice.originalAmountKes,
              redeemedByUserId: userId,
            });
            if (!applied) return { success: false, error: "This named entitlement is no longer available. Refresh and try again." };
            await trackMicroCourseEnrollWithPayment({ userId, courseIdSlug: input.courseId, microCourseId: course.id, enrollmentId: enrollment.insertId, paymentMethod: "admin-free", amountPaid: 0 });
            return { success: true, enrollmentId: enrollment.insertId, message: "Enrollment successful — sponsored access", paymentMethod: "admin-free", amountPaid: 0, learningEnrollmentId };
          }
          if (!input.phoneNumber) return { success: false, error: "Phone number required for the discounted M-Pesa payment" };
          const discountedAmountCents = namedEntitlementPrice.effectiveAmountKes * 100;
          const enrollment = await createEnrollmentDb({ userId, microCourseId: course.id, paymentMethod: "m-pesa", amountPaid: discountedAmountCents, entitlementId: namedEntitlement.id });
          const applied = await consumeGlobalEntitlement(db, { entitlementId: namedEntitlement.id, targetUserId: userId, programType: "self_pay", resourceReference: `micro-course-enrollment-${enrollment.insertId}`, originalAmountKes: namedEntitlementPrice.originalAmountKes, redeemedByUserId: userId });
          if (!applied) return { success: false, error: "This named entitlement is no longer available. Refresh and try again." };
          const learningEnrollmentId = await ensureIntubationLearningEnrollment("pending", discountedAmountCents);
          if (isManualLipaPath) return { success: true, enrollmentId: enrollment.insertId, message: "Discounted access reserved. Complete Paybill payment, then submit your M-Pesa reference for verification.", paymentMethod: "m-pesa", amountPaid: discountedAmountCents, learningEnrollmentId };
          return await startStk(enrollment.insertId, discountedAmountCents);

        }

        const isAdmin = await isUserAdmin(userId);
        if (isAdmin) {
          const learningEnrollmentId = await ensureIntubationLearningEnrollment("completed", 0);
          const enrollment = await createEnrollmentDb({
            userId,
            microCourseId: course.id,
            paymentMethod: "admin-free",
            amountPaid: 0,
          });

          await trackMicroCourseEnrollWithPayment({
            userId,
            courseIdSlug: input.courseId,
            microCourseId: course.id,
            enrollmentId: enrollment.insertId,
            paymentMethod: "admin-free",
            amountPaid: 0,
          });

          return {
            success: true,
            enrollmentId: enrollment.insertId,
            message: "Admin enrollment successful",
            paymentMethod: "admin-free",
            learningEnrollmentId,
          };
        }

        if (input.promoCode) {
          const promoValidation = await validatePromoCode(input.promoCode);
          if (!promoValidation.valid) {
            return {
              success: false,
              error: promoValidation.error,
            };
          }
          const promoDiscount = promoValidation.discountPercent ?? 0;
          const promoCodeId = promoValidation.id;
          if (!promoCodeId) {
            return {
              success: false,
              error: "Promo code metadata missing",
            };
          }

          const finalPrice = Math.ceil(calculateFinalPrice(course.price, promoDiscount) / 100) * 100;
          if (finalPrice > 0 && !normalizedPhone && !isManualLipaPath) return { success: false, error: "Phone number required for the discounted M-Pesa payment" };
          const learningEnrollmentId = await ensureIntubationLearningEnrollment(finalPrice === 0 ? "completed" : "pending", finalPrice);
          const enrollment = await createEnrollmentDb({ userId, microCourseId: course.id,
            paymentMethod: finalPrice === 0 ? "promo-code" : "m-pesa", promoCodeId,
            amountPaid: finalPrice, paymentStatus: finalPrice === 0 ? "free" : "pending" });
          await incrementPromoCodeUsage(promoCodeId);
          await trackMicroCourseEnrollWithPayment({ userId, courseIdSlug: input.courseId, microCourseId: course.id,
            enrollmentId: enrollment.insertId, paymentMethod: finalPrice === 0 ? "promo-code" : "m-pesa", amountPaid: finalPrice, promoCodeId });
          if (finalPrice === 0 || isManualLipaPath) return { success: true, enrollmentId: enrollment.insertId,
            message: finalPrice === 0 ? "Enrollment successful - Free course via promo code" : "Discount applied. Complete manual M-Pesa payment for verification.",
            paymentMethod: finalPrice === 0 ? "promo-code" : "m-pesa", amountPaid: finalPrice, learningEnrollmentId };
          return await startStk(enrollment.insertId, finalPrice);
        }

        if (!input.phoneNumber) {
          return {
            success: false,
            error: "Phone number required for M-Pesa payment. Use an approved access code or administrator grant for free access.",
          };
        }

        const enrollment = await createEnrollmentDb({
          userId,
          microCourseId: course.id,
          paymentMethod: "m-pesa",
          amountPaid: course.price,
        });
        const learningEnrollmentId = await ensureIntubationLearningEnrollment("pending", course.price);

        await trackMicroCourseEnrollWithPayment({
          userId,
          courseIdSlug: input.courseId,
          microCourseId: course.id,
          enrollmentId: enrollment.insertId,
          paymentMethod: "m-pesa",
          amountPaid: course.price,
        });

        if (isManualLipaPath) {
          return {
            success: true,
            enrollmentId: enrollment.insertId,
            message:
              "Manual Lipa na M-Pesa selected. Complete Paybill payment, then submit your M-Pesa reference for verification.",
            paymentMethod: "m-pesa",
            amountPaid: course.price,
            learningEnrollmentId,
          };
        }

        return await startStk(enrollment.insertId, Math.ceil(course.price / 100) * 100);
      } catch (error) {
        console.error("[Enrollment] Error in enrollWithPayment:", error);
        return {
          success: false,
          error:
            error instanceof Error ? error.message : "Enrollment failed",
        };
      }
      });
      return { previousPaymentUnconfirmed: false, paymentCompleted: false, ...result };
    }),

  submitManualMpesaReference: protectedProcedure
    .input(
      z.object({
        microEnrollmentId: z.number().int().positive(),
        receiptCode: z.string().min(6).max(40),
        payerPhone: z.string().min(9).max(20).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      }
      const enrollmentRows = await db
        .select()
        .from(microCourseEnrollments)
        .where(
          and(
            eq(microCourseEnrollments.id, input.microEnrollmentId),
            eq(microCourseEnrollments.userId, ctx.user.id)
          )
        )
        .limit(1);
      const row = enrollmentRows[0];
      if (!row) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Micro-course enrollment not found" });
      }
      const normalizedReceipt = input.receiptCode.trim().toUpperCase();
      await db
        .update(microCourseEnrollments)
        .set({
          paymentMethod: "m-pesa",
          paymentStatus: row.paymentStatus === "free" ? "free" : "pending",
          transactionId: normalizedReceipt,
          updatedAt: new Date(),
        })
        .where(eq(microCourseEnrollments.id, row.id));

      await trackEvent({
        userId: ctx.user.id,
        eventType: "payment_initiation",
        eventName: "Manual Lipa na M-Pesa reference submitted",
        eventData: {
          enrollmentId: row.id,
          microCourseId: row.microCourseId,
          paymentMethod: "m-pesa",
          paymentPath: "manual_lipa",
          receiptCode: normalizedReceipt,
          payerPhone: input.payerPhone ?? null,
          amountCents: row.amountPaid ?? null,
        },
        sessionId: `micro_enrollment_${row.id}`,
      });

      return {
        success: true as const,
        enrollmentId: row.id,
        receiptCode: normalizedReceipt,
        message:
          "M-Pesa reference received. We will verify payment and activate your enrollment once confirmed.",
      };
    }),

  // NEW: Validate promo code before enrollment
  validatePromo: protectedProcedure
    .input(z.object({ code: z.string(), coursePrice: z.number() }))
    .query(async ({ input, ctx }) => {
      assertTrainingWorkspaceOrAdmin(ctx.user);
      try {
        const { validatePromoCode, calculateFinalPrice } = await import("../db-enrollment");
        const validation = await validatePromoCode(input.code);
        if (!validation.valid) {
          return { valid: false, error: validation.error };
        }
        const discountPercent = validation.discountPercent ?? 0;

        const finalPrice = calculateFinalPrice(
          input.coursePrice,
          discountPercent
        );
        const savings = input.coursePrice - finalPrice;

        return {
          valid: true,
          discountPercent,
          originalPrice: input.coursePrice,
          finalPrice,
          savings,
          description: validation.description,
        };
      } catch (error) {
        console.error("[Enrollment] Error validating promo:", error);
        return { valid: false, error: "Error validating promo code" };
      }
    }),

  /**
   * After bank/wire proof is verified offline, mark enrollment paid and issue certificate (admin).
   * Use when STK/C2B is unavailable or for institutional settlements.
   */
  adminConfirmOfflinePayment: adminProcedure
    .input(
      z.object({
        enrollmentId: z.number().int().positive(),
        amountPaid: z.number().int().min(0).optional(),
        internalNote: z.string().max(500).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
      }
      const enrRows = await db
        .select()
        .from(enrollments)
        .where(eq(enrollments.id, input.enrollmentId))
        .limit(1);
      if (!enrRows.length) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Enrollment not found" });
      }
      const enrollment = enrRows[0];

      if (input.internalNote?.trim()) {
        console.info(
          `[adminConfirmOfflinePayment] enrollment=${input.enrollmentId} note=${input.internalNote.trim().slice(0, 200)}`
        );
      }

      const pendingList = await db
        .select()
        .from(payments)
        .where(and(eq(payments.enrollmentId, input.enrollmentId), eq(payments.status, "pending")));

      const pendingSum = pendingList.reduce((s, p) => s + (p.amount ?? 0), 0);
      // Parentheses required: cannot mix ?? and || without disambiguation (esbuild / TS5076).
      let amount =
        (input.amountPaid ?? pendingSum) || enrollment.amountPaid || 0;

      for (const p of pendingList) {
        await db
          .update(payments)
          .set({ status: "completed", updatedAt: new Date() })
          .where(eq(payments.id, p.id));
      }

      if (pendingList.length === 0) {
        await db.insert(payments).values({
          enrollmentId: input.enrollmentId,
          userId: enrollment.userId,
          amount: amount || 0,
          paymentMethod: "bank_transfer",
          transactionId: `admin-offline-${Date.now()}`,
          status: "completed",
          smsConfirmationSent: false,
          createdAt: new Date(),
          updatedAt: new Date(),
        } as typeof payments.$inferInsert);
      }

      await db
        .update(enrollments)
        .set({
          paymentStatus: "completed",
          amountPaid: amount,
          updatedAt: new Date(),
        })
        .where(eq(enrollments.id, input.enrollmentId));

      const cert = await issueCertificateForEnrollmentIfEligible(input.enrollmentId);
      return {
        success: true as const,
        certificateIssued: cert.issued,
        certificateError: cert.error ?? null,
        amountApplied: amount,
      };
    }),
});
