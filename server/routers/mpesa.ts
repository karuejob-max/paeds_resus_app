import { hasSwitched, SWITCHED_MESSAGE } from "../lib/code-ready-switch";
import { z } from "zod";
import { publicProcedure, protectedProcedure, adminProcedure, router } from "../_core/trpc";
import { getMpesaAccessToken, initiateStkPush, queryStk } from "../mpesa";
import { getDb } from "../db";
import { payments, enrollments, microCourseEnrollments, microCourses, nerpOfferEnrollments, nerpOfferCourses } from "../../drizzle/schema";
import { eq, and, desc, lt } from "drizzle-orm";
import { reconcilePaymentRowByStkQuery } from "../mpesa-reconciliation";
import { getMpesaDeploymentMode, getMpesaEnvironmentSource } from "../lib/mpesa-env";
import { getMpesaConfigReadiness } from "../lib/mpesa-config";
import { checkOwnedMicroCourseStk } from "../lib/micro-course-stk-status";
import { buildStkAccountReference } from "../lib/daraja-account-reference";
import { isAhaProgramType, type AhaProgramType } from "../../shared/aha-pathways";
import { resolveBlsAclsBundle, resolvePrice } from "../../shared/service-pricing";
import { BLS_ACLS_BUNDLE_CODE } from "../../shared/aha-bundle";
import { ensureAhaEnrollment } from "../lib/aha-bundle";
import { loadPriceRows } from "../lib/service-pricing";
import { trackEvent, trackPaymentInitiation } from "../services/analytics.service";
import { validateNerpPaymentAmount } from "../lib/nerp-offer";
import {
  INTUBATION_SAMPLE_MICRO_COURSE_ID,
  ensureIntubationSampleCourseCatalog,
  getIntubationSampleCourseId,
} from "../lib/ensure-intubation-sample-course-catalog";

async function syncIntubationLearningEnrollmentOnMicroPaymentSuccess(params: {
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>;
  userId: number;
  microEnrollmentId: number;
  amountPaidCents: number | null;
}) {
  const microEnrollmentRows = await params.db
    .select({ microCourseId: microCourseEnrollments.microCourseId })
    .from(microCourseEnrollments)
    .where(
      and(
        eq(microCourseEnrollments.id, params.microEnrollmentId),
        eq(microCourseEnrollments.userId, params.userId)
      )
    )
    .limit(1);
  const microEnrollment = microEnrollmentRows[0];
  if (!microEnrollment) return;

  const microCourseRows = await params.db
    .select({ courseId: microCourses.courseId })
    .from(microCourses)
    .where(eq(microCourses.id, microEnrollment.microCourseId))
    .limit(1);
  const microCourse = microCourseRows[0];
  if (!microCourse || microCourse.courseId !== INTUBATION_SAMPLE_MICRO_COURSE_ID) return;

  await ensureIntubationSampleCourseCatalog(params.db);
  const intubationCourseId = await getIntubationSampleCourseId(params.db);
  if (intubationCourseId == null) return;

  const linked = await params.db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, params.userId),
        eq(enrollments.programType, "fellowship"),
        eq(enrollments.courseId, intubationCourseId)
      )
    )
    .orderBy(desc(enrollments.id))
    .limit(1);
  if (!linked.length) return;

  await params.db
    .update(enrollments)
    .set({
      paymentStatus: "completed",
      amountPaid: params.amountPaidCents ?? 0,
      updatedAt: new Date(),
    })
    .where(eq(enrollments.id, linked[0].id));
}

async function checkMicroStatusAndSync(input: { enrollmentId: number; checkoutRequestId: string }, userId: number) {
  const result = await checkOwnedMicroCourseStk({ ...input, userId });
  if (result.status === "completed") {
    const db = await getDb();
    if (!db) throw new Error("Payment database unavailable");
    await syncIntubationLearningEnrollmentOnMicroPaymentSuccess({ db, userId,
      microEnrollmentId: input.enrollmentId, amountPaidCents: result.enrollment.amountPaid });
  }
  const { enrollment: _enrollment, ...publicResult } = result;
  return publicResult;
}

export const mpesaRouter = router({
  /**
   * Prefetch Daraja OAuth token while the user enters their phone number.
   * Cuts one sequential HTTPS round-trip from the critical path on cold cache.
   */
  warmDarajaAuth: protectedProcedure.mutation(async () => {
    try {
      await getMpesaAccessToken();
      return { ok: true as const };
    } catch (e) {
      console.error("[M-Pesa] warmDarajaAuth failed:", e);
      return { ok: false as const };
    }
  }),

  /**
   * Initiate M-Pesa STK Push payment
   */
  initiatePayment: protectedProcedure
    .input(
      z.object({
        phoneNumber: z.string().min(9).max(13),
        amount: z.number().positive(),
        courseId: z.string(),
        courseName: z.string(),
        orderId: z.string().optional(),
        enrollmentId: z.number().optional(), // when coming from Enroll page: use existing enrollment, only create payment
        nerpOfferEnrollmentId: z.number().int().positive().optional(),
        installmentNumber: z.number().int().min(1).optional(),
        /** BLS + ACLS combo: one payment, both courses. Only valid while a combo offer is running. */
        bundleCode: z.literal(BLS_ACLS_BUNDLE_CODE).optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const orderId = input.orderId || `ORDER-${Date.now()}`;
        const db = await getDb();
        if (!db) throw new Error("Database not available");

        let enrollmentId: number;
        let bundleCode: string | null = null;
        if (input.bundleCode) {
          const offer = resolveBlsAclsBundle(await loadPriceRows(db));
          if (!offer) return { success: false, error: "The BLS + ACLS combo offer is not running right now. Please choose the courses separately." };
          if (input.courseId !== "bls" || Number(input.amount) !== offer.priceKes) {
            return { success: false, error: `The BLS + ACLS combo is KES ${offer.priceKes.toLocaleString()}.` };
          }
          if (input.nerpOfferEnrollmentId) return { success: false, error: "The combo cannot be used with a NERP offer." };
          bundleCode = BLS_ACLS_BUNDLE_CODE;
        }
        const independentPriceKes = isAhaProgramType(input.courseId) ? resolvePrice(input.courseId, await loadPriceRows(db))?.priceKes ?? null : null;
        if (!bundleCode && independentPriceKes !== null && !input.nerpOfferEnrollmentId && Number(input.amount) !== independentPriceKes) {
          return {
            success: false,
            error: `The ${input.courseName} AHA Direct requires the full KES ${independentPriceKes.toLocaleString()} payment.`,
          };
        }

        if (input.nerpOfferEnrollmentId) {
          if (!input.enrollmentId || !input.installmentNumber) {
            return { success: false, error: "NERP checkout requires an enrollment and installment number." };
          }
          const offerRows = await db
            .select()
            .from(nerpOfferEnrollments)
            .where(and(eq(nerpOfferEnrollments.id, input.nerpOfferEnrollmentId), eq(nerpOfferEnrollments.userId, ctx.user!.id), eq(nerpOfferEnrollments.status, "active")))
            .limit(1);
          const offer = offerRows[0];
          if (!offer) return { success: false, error: "NERP offer not found or no longer active." };
          if (await hasSwitched(db, ctx.user!.id)) return { success: false, error: SWITCHED_MESSAGE };
          const linked = await db
            .select({ id: nerpOfferCourses.id })
            .from(nerpOfferCourses)
            .where(and(eq(nerpOfferCourses.nerpOfferEnrollmentId, offer.id), eq(nerpOfferCourses.enrollmentId, input.enrollmentId)))
            .limit(1);
          if (!linked[0]) return { success: false, error: "The selected course is not linked to this NERP offer." };
          const paid = Number(offer.amountPaidKes ?? 0);
          const paymentCheck = validateNerpPaymentAmount({
            amountKes: input.amount,
            amountPaidKes: paid,
            totalAmountKes: Number(offer.totalAmountKes),
          });
          if (!paymentCheck.valid) return { success: false, error: paymentCheck.reason };
          if (input.installmentNumber !== Number(offer.nextInstallmentNumber)) {
            return { success: false, error: "This payment number is no longer current. Refresh and try again." };
          }
          enrollmentId = input.enrollmentId;
        } else if (bundleCode) {
          // The combo is paid against the BLS enrolment; the ACLS enrolment is made now so it is ready to unlock.
          enrollmentId = await ensureAhaEnrollment(db, ctx.user!.id, "bls");
          await ensureAhaEnrollment(db, ctx.user!.id, "acls");
        } else if (input.enrollmentId) {
          const existing = await db.select().from(enrollments).where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user!.id))).limit(1);
          if (!existing.length) {
            return { success: false, error: "Enrollment not found or access denied." };
          }
          enrollmentId = existing[0].id;
        } else {
          const enrollmentRecord = await db.insert(enrollments).values({
            userId: ctx.user?.id || 0,
            programType: input.courseId as any,
            trainingDate: new Date(),
            paymentStatus: "pending",
            amountPaid: 0,
          } as any);
          enrollmentId = (enrollmentRecord as any)[0]?.id ?? 0;
          if (!enrollmentId) {
            const list = await db.select().from(enrollments).where(eq(enrollments.userId, ctx.user!.id)).orderBy(desc(enrollments.id)).limit(1);
            enrollmentId = list[0]?.id ?? 0;
          }
          await trackEvent({
            userId: ctx.user!.id,
            eventType: "course_enrollment",
            eventName: `Enroll ${input.courseId}`,
            eventData: {
              courseType: input.courseId,
              enrollmentId,
              coursePrice: 0,
              source: "mpesa_initiate",
            },
            sessionId: `enrollment_${enrollmentId}`,
          });
        }

        const accountReference = buildStkAccountReference({
          enrollmentId,
          learnerName: ctx.user?.name,
          userId: ctx.user?.id ?? 0,
        });

        const tokenWarm = getMpesaAccessToken();
        await tokenWarm;

        const mpesaResponse = await initiateStkPush({
          phoneNumber: input.phoneNumber,
          amount: input.amount,
          accountReference,
          transactionDesc: `Payment for ${input.courseName}`,
          orderId: orderId,
        });

        if (!mpesaResponse.success) {
          return {
            success: false,
            error: mpesaResponse.error || "Payment initiation failed",
          };
        }

        const paymentRecord = await db.insert(payments).values({
          enrollmentId,
          userId: ctx.user?.id || 0,
          amount: input.amount,
          paymentMethod: "mpesa",
          transactionId: mpesaResponse.checkoutRequestID || "",
          status: "pending",
          nerpOfferEnrollmentId: input.nerpOfferEnrollmentId ?? null,
          installmentNumber: input.installmentNumber ?? null,
          bundleCode,
        } as any);

        const paymentId = (paymentRecord as any)[0]?.id ?? null;

        const checkoutId = mpesaResponse.checkoutRequestID || "";
        void trackPaymentInitiation(
          ctx.user!.id,
          input.amount,
          "mpesa",
          checkoutId ? `stk_${checkoutId}` : `stk_order_${orderId}`,
        ).catch((err) => console.error("[Analytics] trackPaymentInitiation:", err));

        return {
          success: true,
          checkoutRequestID: mpesaResponse.checkoutRequestID,
          customerMessage: mpesaResponse.customerMessage,
          orderId,
          paymentId,
          enrollmentId,
        };
      } catch (error: any) {
        console.error("Error initiating M-Pesa payment:", error);
        return {
          success: false,
          error: error.message || "Payment initiation failed",
        };
      }
    }),

  /**
   * Query payment status
   */
  queryPaymentStatus: protectedProcedure
    .input(
      z.object({
        checkoutRequestID: z.string(),
      })
    )
    .query(async ({ input }) => {
      try {
        const status = await queryStk(input.checkoutRequestID);
        return {
          success: true,
          status,
        };
      } catch (error: any) {
        console.error("Error querying payment status:", error);
        return {
          success: false,
          error: error.message || "Query failed",
        };
      }
    }),

  /** Both polling endpoints use the stored learner-owned checkout, never a supplied successful unrelated payment. */
  checkPaymentStatus: protectedProcedure
    .input(z.object({ checkoutRequestId: z.string().min(1), enrollmentId: z.coerce.number().int().positive() }))
    .mutation(async ({ input, ctx }) => checkMicroStatusAndSync(input, ctx.user.id)),

  reconcilePayment: protectedProcedure
    .input(z.object({ checkoutRequestId: z.string().min(1), enrollmentId: z.coerce.number().int().positive() }))
    .mutation(async ({ input, ctx }) => checkMicroStatusAndSync(input, ctx.user.id)),

  /**
   * Poll local DB for STK outcome (webhook updates this row; transactionId stays as CheckoutRequestID).
   */
  getPaymentByCheckoutRequestId: protectedProcedure
    .input(z.object({ checkoutRequestID: z.string().min(1) }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        return { ok: false as const, found: false as const, status: null as null };
      }
      const row = await db
        .select()
        .from(payments)
        .where(and(eq(payments.transactionId, input.checkoutRequestID), eq(payments.userId, ctx.user.id)))
        .orderBy(desc(payments.id))
        .limit(1);
      if (!row.length) {
        return { ok: true as const, found: false as const, status: null as null };
      }

      const pay = row[0];
      // Pending M-Pesa: sync from Daraja STK Query when webhook missed or delayed (same path as mock reconcile).
      if (
        pay.status === "pending" &&
        pay.paymentMethod === "mpesa" &&
        typeof pay.transactionId === "string" &&
        pay.transactionId.trim().length > 0
      ) {
        await reconcilePaymentRowByStkQuery(pay.id);
        const again = await db
          .select()
          .from(payments)
          .where(and(eq(payments.transactionId, input.checkoutRequestID), eq(payments.userId, ctx.user.id)))
          .orderBy(desc(payments.id))
          .limit(1);
        if (again.length) {
          return {
            ok: true as const,
            found: true as const,
            status: again[0].status as string | null,
            payment: again[0],
          };
        }
      }

      return {
        ok: true as const,
        found: true as const,
        status: pay.status as string | null,
        payment: pay,
      };
    }),

  /**
   * Poll by enrollment (fallback if checkout lookup fails).
   */
  getPaymentStatusForEnrollment: protectedProcedure
    .input(z.object({ enrollmentId: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const db = await getDb();
      if (!db) {
        return { ok: false as const, error: "no_db" as const };
      }
      const enr = await db
        .select()
        .from(enrollments)
        .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
        .limit(1);
      if (!enr.length) {
        return { ok: false as const, error: "enrollment_not_found" as const };
      }
      const pay = await db
        .select()
        .from(payments)
        .where(and(eq(payments.enrollmentId, input.enrollmentId), eq(payments.userId, ctx.user.id)))
        .orderBy(desc(payments.id))
        .limit(1);
      const latest = pay[0];
      if (
        latest &&
        latest.status === "pending" &&
        latest.paymentMethod === "mpesa" &&
        typeof latest.transactionId === "string" &&
        latest.transactionId.trim().length > 0
      ) {
        await reconcilePaymentRowByStkQuery(latest.id);
        const payAgain = await db
          .select()
          .from(payments)
          .where(and(eq(payments.enrollmentId, input.enrollmentId), eq(payments.userId, ctx.user.id)))
          .orderBy(desc(payments.id))
          .limit(1);
        const enrAgain = await db
          .select()
          .from(enrollments)
          .where(and(eq(enrollments.id, input.enrollmentId), eq(enrollments.userId, ctx.user.id)))
          .limit(1);
        return {
          ok: true as const,
          enrollmentPaymentStatus: enrAgain[0]?.paymentStatus ?? enr[0].paymentStatus,
          paymentStatus: payAgain[0]?.status ?? null,
        };
      }
      return {
        ok: true as const,
        enrollmentPaymentStatus: enr[0].paymentStatus,
        paymentStatus: latest?.status ?? null,
      };
    }),

  /**
   * Get payment history for user
   */
  getPaymentHistory: protectedProcedure.query(async ({ ctx }) => {
    try {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const userPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.userId, ctx.user?.id || 0));

      return {
        success: true,
        payments: userPayments,
      };
    } catch (error: any) {
      console.error("Error fetching payment history:", error);
      return {
        success: false,
        error: error.message || "Failed to fetch payment history",
      };
    }
  }),

  /**
   * Get payment details
   */
  getPaymentDetails: protectedProcedure
    .input(z.object({ paymentId: z.string() }))
    .query(async ({ input, ctx }) => {
      try {
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        const payment = await db
          .select()
          .from(payments)
          .where(eq(payments.id, parseInt(input.paymentId)));

        if (!payment.length) {
          return {
            success: false,
            error: "Payment not found",
          };
        }

        // Verify ownership
        if (!payment.length || payment[0].userId !== (ctx.user?.id || 0)) {
          return {
            success: false,
            error: "Unauthorized",
          };
        }

        return {
          success: true,
          payment: payment[0],
        };
      } catch (error: any) {
        console.error("Error fetching payment details:", error);
        return {
          success: false,
          error: error.message || "Failed to fetch payment details",
        };
      }
    }),

  /**
   * Retry failed payment
   */
  retryPayment: protectedProcedure
    .input(
      z.object({
        paymentId: z.string(),
        phoneNumber: z.string(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      try {
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        const payment = await db
          .select()
          .from(payments)
          .where(eq(payments.id, parseInt(input.paymentId)));

        if (!payment.length) {
          return {
            success: false,
            error: "Payment not found",
          };
        }

        const paymentRecord = payment[0];

        // Verify ownership
        if (paymentRecord.userId !== (ctx.user?.id || 0)) {
          return {
            success: false,
            error: "Unauthorized",
          };
        }

        // Only retry failed or pending payments
        if (!paymentRecord || !paymentRecord.status || !["failed", "pending"].includes(paymentRecord.status as string)) {
          return {
            success: false,
            error: "Payment cannot be retried",
          };
        }

        // Initiate new M-Pesa payment
        const accountReference = buildStkAccountReference({
          enrollmentId: paymentRecord.enrollmentId,
          learnerName: ctx.user?.name,
          userId: ctx.user?.id ?? 0,
        });

        const tokenWarm = getMpesaAccessToken();
        await tokenWarm;

        const mpesaResponse = await initiateStkPush({
          phoneNumber: input.phoneNumber,
          amount: paymentRecord.amount,
          accountReference,
          transactionDesc: `Retry payment for course`,
          orderId: `ORDER-RETRY-${Date.now()}`,
        } as any);

        if (!mpesaResponse.success) {
          return {
            success: false,
            error: mpesaResponse.error || "Payment retry failed",
          };
        }

        // Update payment record
        await db!
          .update(payments)
          .set({
            status: "pending",
            transactionId: (mpesaResponse.checkoutRequestID as string) || "",
            updatedAt: new Date(),
          })
          .where(eq(payments.id, parseInt(input.paymentId)));

        return {
          success: true,
          checkoutRequestID: mpesaResponse.checkoutRequestID,
          customerMessage: mpesaResponse.customerMessage,
        };
      } catch (error: any) {
        console.error("Error retrying payment:", error);
        return {
          success: false,
          error: error.message || "Payment retry failed",
        };
      }
    }),

  /**
   * Get payment statistics (admin only)
   */
  getPaymentStats: adminProcedure.query(async () => {
    try {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const allPayments: any[] = await db!.select().from(payments);

      const stats = {
        totalPayments: allPayments.length,
        totalRevenue: allPayments.reduce((sum: number, p: any) => sum + p.amount, 0),
        successfulPayments: allPayments.filter((p: any) => p.status === "completed")
          .length,
        pendingPayments: allPayments.filter((p: any) => p.status === "pending")
          .length,
        failedPayments: allPayments.filter((p: any) => p.status === "failed").length,
        averageTransactionValue:
          allPayments.length > 0
            ? allPayments.reduce((sum: number, p: any) => sum + p.amount, 0) /
              allPayments.length
            : 0,
      };

      return {
        success: true,
        stats,
      };
    } catch (error: any) {
      console.error("Error fetching payment stats:", error);
      return {
        success: false,
        error: error.message || "Failed to fetch payment stats",
      };
    }
  }),

  /**
   * MPESA-8: List stale M-Pesa payments still pending (admin reconciliation).
   */
  getStaleMpesaPendingForReconciliation: adminProcedure
    .input(
      z.object({
        olderThanHours: z.number().min(1).max(720).default(24),
        limit: z.number().min(1).max(500).default(100),
      })
    )
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      const cutoff = new Date(Date.now() - input.olderThanHours * 60 * 60 * 1000);
      const rows = await db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.status, "pending"),
            eq(payments.paymentMethod, "mpesa"),
            lt(payments.createdAt, cutoff)
          )
        )
        .orderBy(desc(payments.id))
        .limit(input.limit);
      return {
        olderThanHours: input.olderThanHours,
        count: rows.length,
        payments: rows,
      };
    }),

  /**
   * MPESA-8: Run Daraja STK Query for one payment row and finalize if Safaricom reports success.
   */
  adminReconcileMpesaPayment: adminProcedure
    .input(z.object({ paymentId: z.number().int().positive() }))
    .mutation(async ({ input }) => {
      return reconcilePaymentRowByStkQuery(input.paymentId);
    }),

  /**
   * Learner-facing: whether to promote STK vs bank (no secrets). Honors DISABLE_MPESA_STK.
   */
  getClientPaymentCapabilities: protectedProcedure.query(async () => {
    const readiness = getMpesaConfigReadiness();
    return {
      mpesaEnvironment: getMpesaDeploymentMode(),
      stkPushOffered: readiness.stkPushOffered,
      stkDisabledByConfig: readiness.disabled,
      bankTransferAvailable: true,
      paybillNumber: readiness.shortcode,
      accountNumber: process.env.MPESA_ACCOUNT?.trim() || null,
      userMessage: readiness.stkPushOffered ? null :
        "M-Pesa checkout is currently unavailable. Use the supported manual payment route or contact support.",
    };
  }),

  getOperationalReadiness: adminProcedure.query(async () => {
    const db = await getDb();
    const config = getMpesaConfigReadiness();
    return { databaseConnected: !!db, mpesaEnvironment: getMpesaDeploymentMode(),
      mpesaEnvironmentSource: getMpesaEnvironmentSource(),
      consumerKeySet: config.consumerKeySet, consumerSecretSet: config.consumerSecretSet,
      shortcodeSet: config.shortcodeSet, passkeySet: config.passkeySet, callbackUrlSet: config.callbackUrlSet,
      callbackIpAllowlistSet: Boolean(process.env.MPESA_CALLBACK_IP_ALLOWLIST?.trim()),
      disableStkFlagSet: config.disabled, allRequiredForStk: config.allRequiredForStk };
  }),
});
