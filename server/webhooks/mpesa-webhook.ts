import type { Request, Response } from "express";
import { getDb } from "../db";
import {
  payments,
  enrollments,
  institutionSubscriptionPaymentIntents,
  institutionSubscriptionPayments,
  institutionSubscriptionEvents,
  institutionalProducts,
  institutionProductSubscriptions,
  institutionalProductCapabilities,
  institutionProductEntitlements,
  institutionalTrainingOrders,
} from "../../drizzle/schema";
import { and, eq } from "drizzle-orm";
import { issueCertificateForEnrollmentIfEligible } from "../certificates";
import { runWithRetries } from "../lib/async-retry";
import { logStructured } from "../lib/structured-log";
import { trackPaymentCompletion } from "../services/analytics.service";
import { reconcileInstitutionMpesaIntent } from "../lib/institution-mpesa-reconciliation";
import { applyNerpPaymentCompletion } from "../lib/nerp-offer";
import { applyBundlePaymentCompletion } from "../lib/aha-bundle";
import {
  applyInstitutionalLifeSupportPaymentCompletion,
  applyInstitutionalLifeSupportPaymentFailure,
  validateIlsInstitutionalPaymentAmount,
} from "../lib/institutional-life-support-payments";
import { reconcileIerpMpesaPayment } from "../lib/ierp-payment-reconciliation";
import { reconcileCodeReadyMpesaPayment } from "../lib/code-ready-checkout";
import {
  parseStkCallback,
  reconcileMicroCourseStkCallback,
  MpesaCallbackRetryError,
} from "../lib/micro-course-mpesa-callback";
import { classifyStkResult } from "../lib/stk-payment-policy";
import { failBulkGroup, settleBulkGroup } from "../lib/bulk-payment-group";
import {
  attachMpesaWebhookLogging,
  type MpesaWebhookLogBuilder,
} from "../lib/mpesa-webhook-log";
import crypto from "crypto";

/**
 * Legacy opt-in gateway HMAC check. Standard Daraja STK callbacks are often
 * unsigned; this header is not provider payment verification. Micro-course
 * access is independently verified via authenticated server-side STK query.
 */
function verifyMpesaSignature(body: string, signature: string): boolean {
  try {
    // Get the Initiator Password (Passkey) from environment
    const passkey = process.env.MPESA_PASSKEY || "";

    if (!passkey) {
      console.warn(
        "[M-Pesa] MPESA_PASSKEY not set; skipping signature verification (development mode)"
      );
      return true; // Allow if passkey not configured (for development)
    }

    // Compute HMAC-SHA256 of the body using the passkey
    const computedSignature = crypto
      .createHmac("sha256", passkey)
      .update(body)
      .digest("base64");

    // Constant-time compare only when lengths match (timingSafeEqual throws on mismatch — treat as invalid)
    const computedBuf = Buffer.from(computedSignature, "utf8");
    const receivedBuf = Buffer.from(signature, "utf8");
    if (computedBuf.length !== receivedBuf.length) {
      console.warn("[M-Pesa] Signature length mismatch");
      return false;
    }
    const isValid = crypto.timingSafeEqual(computedBuf, receivedBuf);

    if (!isValid) {
      console.warn("[M-Pesa] Signature verification failed");
    }

    return isValid;
  } catch (error) {
    console.error("[M-Pesa] Signature verification error:", error);
    return false;
  }
}

function isSignatureRequired(): boolean {
  const raw =
    process.env.MPESA_REQUIRE_CALLBACK_SIGNATURE?.trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

/**
 * Daraja STK callbacks commonly do not send a signature header.
 * Keep verification available, but don't block callbacks unless explicitly required.
 */
function validateOptionalDarajaSignature(
  req: Request,
  res: Response,
  scope: "webhook" | "query" | "timeout" | "c2b"
): boolean {
  const signature = req.headers["x-daraja-signature"] as string | undefined;
  const required = isSignatureRequired();

  if (!signature) {
    if (required) {
      console.warn(
        `[M-Pesa] ${scope}: Missing X-Daraja-Signature header (required=true)`
      );
      res.status(401).json({ error: "Unauthorized: missing signature" });
      return false;
    }
    console.warn(
      `[M-Pesa] ${scope}: Missing X-Daraja-Signature header; continuing because MPESA_REQUIRE_CALLBACK_SIGNATURE is not enabled`
    );
    return true;
  }

  const rawBody =
    typeof req.body === "string" ? req.body : JSON.stringify(req.body);
  if (!verifyMpesaSignature(rawBody, signature)) {
    console.error(`[M-Pesa] ${scope}: Signature verification failed`);
    res.status(401).json({ error: "Unauthorized: invalid signature" });
    return false;
  }

  return true;
}

/**
 * C2B URL Validation Handler
 * Daraja sends this when registering a C2B URL to verify it's working
 * Must respond with specific format for Daraja to accept the URL
 */
export async function handleC2BValidation(req: Request, res: Response) {
  const log: MpesaWebhookLogBuilder = {
    callbackType: "c2b_validation",
    outcome: "acknowledged",
  };
  attachMpesaWebhookLogging(res, log, req.body);
  try {
    console.log("[M-Pesa] C2B URL validation request received");

    // Daraja expects this specific response format for validation
    return res.status(200).json({
      ResponseCode: "00000000",
      ResponseDesc: "Accept the service request",
    });
  } catch (error) {
    console.error("[M-Pesa] C2B validation error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * C2B Confirmation Handler
 * Receives payment confirmations from M-Pesa after customer initiates payment via USSD/STK
 * Updates payment records with M-Pesa transaction details
 */
export async function handleC2BConfirmation(req: Request, res: Response) {
  const log: MpesaWebhookLogBuilder = {
    callbackType: "c2b_confirmation",
    outcome: "acknowledged",
  };
  attachMpesaWebhookLogging(res, log, req.body);
  try {
    if (!validateOptionalDarajaSignature(req, res, "c2b")) {
      return;
    }

    const body = req.body;
    console.log("[M-Pesa] C2B confirmation received:", {
      transactionId: body?.TransID,
      phoneNumber: body?.MSISDN,
      amount: body?.TransAmount,
    });

    // Extract C2B payment details
    const {
      TransID,
      TransTime,
      TransAmount,
      BusinessShortCode,
      BillRefNumber,
      InvoiceNumber,
      OrgAccountBalance,
      ThirdPartyTransID,
      MSISDN,
      FirstName,
      MiddleName,
      LastName,
    } = body;

    const db = await getDb();
    if (!db) {
      console.error("[M-Pesa] C2B confirmation: Database unavailable");
      return res.status(500).json({ error: "Database unavailable" });
    }

    // Look up payment by reference (could be enrollmentId or custom reference)
    // BillRefNumber or InvoiceNumber might contain our reference
    const reference = BillRefNumber || InvoiceNumber || "";

    console.log(
      `[M-Pesa] C2B confirmation: Looking up payment with reference: ${reference}`
    );

    // For now, log the C2B confirmation
    // In production, you might want to:
    // 1. Match against your payment records using BillRefNumber
    // 2. Update payment status
    // 3. Reconcile amounts

    console.log(
      `[M-Pesa] C2B payment confirmed: ${TransAmount} KES from ${MSISDN} (${FirstName} ${LastName}) - Receipt: ${TransID}`
    );

    // Respond with success
    return res.status(200).json({
      ResponseCode: "00000000",
      ResponseDesc: "Accept the service request",
    });
  } catch (error) {
    console.error("[M-Pesa] C2B confirmation error:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * M-Pesa Webhook Handler
 * Receives payment callbacks from M-Pesa and updates payment status
 * Validates webhook signature before processing
 * MPESA-4: Implements idempotency to prevent duplicate webhook processing
 */
export async function handleMpesaWebhook(req: Request, res: Response) {
  const log: MpesaWebhookLogBuilder = {
    callbackType: "stk",
    outcome: "received",
  };
  attachMpesaWebhookLogging(res, log, req.body);
  try {
    if (!validateOptionalDarajaSignature(req, res, "webhook")) {
      log.outcome = "signature_rejected";
      return;
    }

    const Body = req.body?.Body;

    if (!Body) {
      log.outcome = "invalid_payload";
      return res.status(400).json({ error: "Invalid webhook payload" });
    }

    const stkCallback = Body.stkCallback;

    if (!stkCallback) {
      log.outcome = "invalid_payload";
      return res.status(400).json({ error: "Missing STK callback" });
    }

    let { ResultCode, ResultDesc, CallbackMetadata, CheckoutRequestID } =
      stkCallback;

    // MPESA-4: Require CheckoutRequestID before touching DB (validates payload; avoids 500 when DB test-mocked)
    const idempotencyKey =
      typeof CheckoutRequestID === "string"
        ? CheckoutRequestID.trim()
        : String(CheckoutRequestID ?? "").trim();

    log.checkoutRequestId = idempotencyKey || null;
    log.resultCode = Number.isSafeInteger(Number(ResultCode))
      ? Number(ResultCode) : null;
    log.resultDesc =
      typeof ResultDesc === "string" ? ResultDesc : String(ResultDesc ?? "");

    if (!idempotencyKey) {
      console.warn("[M-Pesa] Missing CheckoutRequestID for idempotency check");
      log.outcome = "invalid_payload";
      return res.status(400).json({ error: "Missing CheckoutRequestID" });
    }

    const callback = parseStkCallback(req.body);
    if (!callback) {
      log.outcome = "invalid_payload";
      return res.status(400).json({ error: "Invalid STK callback fields" });
    }
    ResultCode = callback.resultCode;

    logStructured("mpesa_stk_callback", {
      checkoutRequestId: idempotencyKey,
      resultCode: ResultCode,
      resultDesc:
        typeof ResultDesc === "string"
          ? ResultDesc.slice(0, 200)
          : String(ResultDesc ?? ""),
    });

    const db = await getDb();

    if (!db) {
      return res.status(500).json({ error: "Database unavailable" });
    }

    // enrollWithPayment uses microCourseEnrollments, NOT payments/enrollments.
    // Reconcile its stored checkout before any legacy ledger idempotency shortcut.
    try {
      const microResult = await reconcileMicroCourseStkCallback(db, callback);
      if (microResult) {
        log.enrollmentId = microResult.enrollmentId;
        log.amountCents = microResult.amountCents;
        log.mpesaReceiptNumber = microResult.receipt;
        log.outcome = microResult.duplicate ? "already_finalized"
          : microResult.status === "completed" ? "payment_completed" : "payment_failed";
        return res.status(200).json({ success: true, message: microResult.duplicate
          ? "Micro-course payment already finalized"
          : microResult.status === "completed" ? "Micro-course payment verified" : "Micro-course payment failure recorded" });
      }
    } catch (error) {
      log.outcome = error instanceof MpesaCallbackRetryError ? "error" : "persist_error";
      log.errorMessage = error instanceof Error ? error.message : String(error);
      return res.status(503).json({ error: "Payment reconciliation unavailable; callback may be retried" });
    }

    // Check if this webhook has already been processed
    const existingPayment = await db
      .select()
      .from(payments)
      .where(eq(payments.idempotencyKey, idempotencyKey))
      .limit(1);

    if (existingPayment.length > 0) {
      console.info(
        `[M-Pesa] Webhook already processed for CheckoutRequestID: ${idempotencyKey}. Skipping duplicate.`
      );
      log.outcome = "duplicate_idempotency";
      log.paymentId = existingPayment[0]?.id ?? null;
      return res
        .status(200)
        .json({ success: true, message: "Webhook already processed" });
    }

    // We store checkoutRequestID in payments.transactionId when initiating STK push; callback sends CheckoutRequestID and (on success) MpesaReceiptNumber in metadata
    const lookupId = idempotencyKey;

    const metadata = CallbackMetadata?.Item || [];
    let phoneNumber = "";
    let amount = 0;
    let mpesaReceiptNumber = "";

    for (const item of metadata) {
      if (item.Name === "PhoneNumber") phoneNumber = item.Value;
      if (item.Name === "Amount") amount = item.Value;
      if (item.Name === "MpesaReceiptNumber") mpesaReceiptNumber = item.Value;
    }

    const institutionResult = await reconcileInstitutionMpesaIntent(db, {
      checkoutRequestId: lookupId,
      resultCode:
        typeof ResultCode === "number" ? ResultCode : Number(ResultCode),
      resultDesc:
        typeof ResultDesc === "string" ? ResultDesc : String(ResultDesc ?? ""),
      amount: Number.isFinite(Number(amount)) ? Number(amount) : null,
      phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
      mpesaReceiptNumber: mpesaReceiptNumber
        ? String(mpesaReceiptNumber).trim()
        : null,
    });
    if (institutionResult) {
      log.paymentId = institutionResult.paymentId ?? null;
      log.outcome =
        institutionResult.status === "completed"
          ? "payment_completed"
          : institutionResult.status === "failed"
            ? "payment_failed"
            : "acknowledged";
      return res.status(200).json({
        success: true,
        message: institutionResult.duplicate
          ? "Institutional payment already processed"
          : institutionResult.status === "completed"
            ? "Institutional payment verified"
            : institutionResult.status === "failed"
              ? "Institutional payment failure recorded"
              : "Institutional callback acknowledged",
      });
    }

    const ierpResult = await reconcileIerpMpesaPayment(db, {
      checkoutRequestId: lookupId,
      resultCode:
        typeof ResultCode === "number" ? ResultCode : Number(ResultCode),
      resultDesc:
        typeof ResultDesc === "string" ? ResultDesc : String(ResultDesc ?? ""),
      amount: Number.isFinite(Number(amount)) ? Number(amount) : null,
      phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
      mpesaReceiptNumber: mpesaReceiptNumber
        ? String(mpesaReceiptNumber).trim()
        : null,
    });
    if (ierpResult) {
      log.paymentId = ierpResult.paymentId;
      log.outcome =
        ierpResult.status === "completed"
          ? "payment_completed"
          : ierpResult.status === "failed"
            ? "payment_failed"
            : "acknowledged";
      return res
        .status(200)
        .json({
          success: true,
          message:
            ierpResult.status === "amount_mismatch"
              ? "IERP payment received for manual reconciliation"
              : ierpResult.duplicate
                ? "IERP payment already processed"
                : ierpResult.status === "completed"
                  ? "IERP payment verified"
                  : "IERP payment failure recorded",
        });
    }

    // Success: ResultCode 0
    if (ResultCode === 0) {
      // Find payment by CheckoutRequestID (stored in transactionId at initiation)
      const paymentRecords = await db
        .select()
        .from(payments)
        .where(eq(payments.transactionId, lookupId));

      if (paymentRecords.length === 0) {
        // Code Ready keeps its own payment requests, outside the course ledger.
        const codeReady = await reconcileCodeReadyMpesaPayment(db, {
          checkoutRequestId: lookupId,
          resultCode: Number(ResultCode),
          resultDesc: String(ResultDesc ?? ""),
          amount: Number.isFinite(Number(amount)) ? Number(amount) : null,
          mpesaReceiptNumber: mpesaReceiptNumber ? String(mpesaReceiptNumber).trim() : null,
        });
        if (codeReady) {
          log.paymentId = codeReady.paymentId;
          log.outcome = codeReady.status === "completed" ? "payment_completed" : codeReady.status === "failed" ? "payment_failed" : "acknowledged";
          return res.status(200).json({ success: true, message: "Code Ready payment processed" });
        }
        console.warn(`Payment not found for CheckoutRequestID: ${lookupId}`);
        log.outcome = "payment_not_found";
        // Callback can race checkout persistence after STK initiation. Do not
        // irreversibly acknowledge an event whose owning row is not visible yet.
        return res.status(503).json({ error: "Checkout not stored yet; callback may be retried" });
      }

      const payment = paymentRecords[0];
      log.paymentId = payment.id;
      log.enrollmentId = payment.enrollmentId ?? null;
      log.amountCents =
        typeof amount === "number" ? Math.round(amount * 100) : null;
      log.mpesaReceiptNumber = mpesaReceiptNumber || null;

      if (payment.institutionalTrainingOrderId) {
        const orderRows = await db
          .select({
            totalAmountKes: institutionalTrainingOrders.totalAmountKes,
          })
          .from(institutionalTrainingOrders)
          .where(
            eq(
              institutionalTrainingOrders.id,
              payment.institutionalTrainingOrderId
            )
          )
          .limit(1);
        const order = orderRows[0];
        const amountCheck = order
          ? validateIlsInstitutionalPaymentAmount({
              orderTotalAmountKes: order.totalAmountKes,
              ledgerAmountCents: payment.amount,
              receivedAmountKes: Number.isFinite(Number(amount))
                ? Number(amount)
                : null,
            })
          : {
              valid: false as const,
              reason: "ILS order was not found for the payment callback.",
            };
        if (!amountCheck.valid) {
          const reason = amountCheck.reason;
          await db
            .update(payments)
            .set({
              status: "failed",
              phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
              idempotencyKey,
              updatedAt: new Date(),
            })
            .where(
              and(eq(payments.id, payment.id), eq(payments.status, "pending"))
            );
          await applyInstitutionalLifeSupportPaymentFailure(
            db,
            payment.id,
            reason
          );
          log.outcome = "payment_failed";
          return res.status(200).json({
            success: true,
            message: "Institutional payment requires reconciliation",
          });
        }
      }

      // Idempotent: row-level + MPESA-4 global key (above)
      // A cancelled pending payment is terminal too: a late callback must not
      // resurrect access or complete the cancelled enrollment.
      if (payment.status === "cancelled") {
        console.log(
          `[M-Pesa] Cancelled payment ${payment.id} acknowledged; ignoring callback`
        );
        log.outcome = "already_finalized";
        return res
          .status(200)
          .json({ success: true, message: "Already finalized" });
      }
      if (
        payment.status === "completed" ||
        payment.idempotencyKey === idempotencyKey
      ) {
        console.log(
          `[M-Pesa] Already completed for checkout ${lookupId}; acknowledging`
        );
        log.outcome = "already_finalized";
        return res
          .status(200)
          .json({ success: true, message: "Already processed" });
      }

      if (mpesaReceiptNumber) {
        console.log(
          `[M-Pesa] Receipt: ${mpesaReceiptNumber} for checkout ${lookupId}`
        );
      }

      // MPESA-4 migration 0088: persist the receipt/phone we already parse
      // above (previously only logged, never written to the row itself).
      const normalizedReceipt = mpesaReceiptNumber
        ? String(mpesaReceiptNumber).trim()
        : null;
      const normalizedPhone = phoneNumber ? String(phoneNumber).trim() : null;

      let paymentSettled = false;
      try {
        await runWithRetries(
          async () => {
            await db
              .update(payments)
              .set({
                status: "completed",
                // Keep transactionId = CheckoutRequestID so clients can poll by checkout id; receipt now also lives in its own column below.
                mpesaReceiptNumber: normalizedReceipt,
                phoneNumber: normalizedPhone,
                idempotencyKey: idempotencyKey,
                updatedAt: new Date(),
              })
              .where(
                and(eq(payments.id, payment.id), eq(payments.status, "pending"))
              );

            const currentPaymentRows = await db
              .select({ status: payments.status })
              .from(payments)
              .where(eq(payments.id, payment.id))
              .limit(1);
            if (currentPaymentRows[0]?.status !== "completed") {
              log.outcome = "already_finalized";
              return;
            }
            paymentSettled = true;

            if (payment.enrollmentId) {
              const enrollmentRecords = await db
                .select()
                .from(enrollments)
                .where(eq(enrollments.id, payment.enrollmentId));

              if (enrollmentRecords.length > 0) {
                const enrollment = enrollmentRecords[0];
                await db
                  .update(enrollments)
                  .set({
                    paymentStatus: "completed",
                    amountPaid: amount,
                    updatedAt: new Date(),
                  })
                  .where(eq(enrollments.id, enrollment.id));

                const certResult =
                  await issueCertificateForEnrollmentIfEligible(
                    payment.enrollmentId
                  );
                if (certResult.issued) {
                  console.log(
                    `Certificate issued for enrollment ${payment.enrollmentId}`
                  );
                } else if (certResult.error) {
                  console.warn(
                    `Certificate not issued for enrollment ${payment.enrollmentId}:`,
                    certResult.error
                  );
                }
              }
            }
            await applyInstitutionalLifeSupportPaymentCompletion(
              db,
              payment.id
            );
            await applyNerpPaymentCompletion(db, payment.id);
            await applyBundlePaymentCompletion(db, payment.id);
            // One STK push may have paid for a whole institutional batch: settle every enrolment in it.
            await settleBulkGroup(db, lookupId);
          },
          { retries: 3, delayMs: 300, label: "mpesa-webhook-payment-complete" }
        );
      } catch (persistError) {
        console.error(
          "[M-Pesa] Persist failed after retries (returning 500 for Daraja retry):",
          persistError
        );
        log.outcome = "persist_error";
        log.errorMessage =
          persistError instanceof Error
            ? persistError.message
            : String(persistError);
        return res.status(500).json({
          error: "Transient persistence failure; callback may be retried",
        });
      }

      if (!paymentSettled) {
        log.outcome = "already_finalized";
        return res.status(200).json({
          success: true,
          message: "Already finalized",
        });
      }

      log.outcome = "payment_completed";

      await trackPaymentCompletion(
        payment.userId,
        payment.amount,
        "mpesa",
        mpesaReceiptNumber || lookupId,
        `mpesa_${lookupId}`
      );

      console.log(
        `[M-Pesa] Payment verified: ${lookupId} -> ${mpesaReceiptNumber} for ${phoneNumber}`
      );
      return res
        .status(200)
        .json({ success: true, message: "Payment verified" });
    } else {
      // Nonterminal processing/provider errors must not become payment failures.
      if (classifyStkResult({ resultCode: ResultCode, resultDesc: ResultDesc }) === "pending") {
        log.outcome = "acknowledged";
        return res.status(200).json({ success: true, message: "Callback acknowledged; payment not yet confirmed" });
      }
      // Known terminal STK outcomes (cancel, timeout, insufficient funds).
      console.warn(`Payment failed for CheckoutRequestID: ${lookupId}`);
      const paymentRecords = await db
        .select()
        .from(payments)
        .where(eq(payments.transactionId, lookupId));

      if (paymentRecords.length > 0) {
        const payment = paymentRecords[0];
        log.paymentId = payment.id;
        if (
          payment.status === "failed" ||
          payment.status === "completed" ||
          payment.status === "cancelled"
        ) {
          log.outcome = "already_finalized";
          return res
            .status(200)
            .json({ success: true, message: "Already finalized" });
        }
        await db
          .update(payments)
          .set({
            status: "failed",
            phoneNumber: phoneNumber ? String(phoneNumber).trim() : null,
            idempotencyKey: idempotencyKey,
            updatedAt: new Date(),
          })
          .where(and(eq(payments.id, payment.id), eq(payments.status, "pending")));
        await applyInstitutionalLifeSupportPaymentFailure(
          db,
          payment.id,
          String(ResultDesc || "M-Pesa payment failed.")
        );
        await failBulkGroup(db, lookupId, "Bulk M-Pesa payment failed or was cancelled; no payment was taken.");
        log.outcome = "payment_failed";
      } else {
        log.outcome = "payment_not_found";
        return res.status(503).json({ error: "Checkout not stored yet; callback may be retried" });
      }
      return res
        .status(200)
        .json({ success: true, message: "Payment failure recorded" });
    }
  } catch (error) {
    console.error("[M-Pesa] Webhook handler error:", error);
    log.outcome = "error";
    log.errorMessage = error instanceof Error ? error.message : String(error);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * M-Pesa Query Webhook Handler
 * Handles responses from payment status queries
 */
export async function handleMpesaQueryWebhook(req: Request, res: Response) {
  const log: MpesaWebhookLogBuilder = {
    callbackType: "stk_query",
    outcome: "acknowledged",
  };
  attachMpesaWebhookLogging(res, log, req.body);
  try {
    if (!validateOptionalDarajaSignature(req, res, "query")) {
      log.outcome = "signature_rejected";
      return;
    }

    console.log("[M-Pesa] Query webhook received (not yet implemented)");
    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[M-Pesa] Query webhook error:", error);
    log.outcome = "error";
    log.errorMessage = error instanceof Error ? error.message : String(error);
    return res.status(500).json({ error: "Internal server error" });
  }
}

/**
 * M-Pesa Timeout Webhook Handler
 * Handles user timeout (no PIN entry) callbacks
 */
export async function handleMpesaTimeoutWebhook(req: Request, res: Response) {
  // Backward-compatible callers must not bypass checkout-bound reconciliation
  // simply because a real nested STK callback has a nonzero result code.
  if (req.body?.Body?.stkCallback) return handleMpesaWebhook(req, res);
  const log: MpesaWebhookLogBuilder = {
    callbackType: "stk_timeout",
    outcome: "received",
  };
  attachMpesaWebhookLogging(res, log, req.body);
  try {
    if (!validateOptionalDarajaSignature(req, res, "timeout")) {
      log.outcome = "signature_rejected";
      return;
    }

    const { Body } = req.body;
    if (!Body) {
      log.outcome = "invalid_payload";
      return res.status(400).json({ error: "Invalid webhook payload" });
    }
    // Safaricom sends CheckoutRequestID inside Body.stkCallback, not directly on Body
    const stkCallback = Body.stkCallback;
    const CheckoutRequestID =
      stkCallback?.CheckoutRequestID ?? Body.CheckoutRequestID;
    const ResultCode = stkCallback?.ResultCode ?? Body.ResultCode;
    const ResultDesc = stkCallback?.ResultDesc ?? Body.ResultDesc ?? "";
    log.checkoutRequestId =
      typeof CheckoutRequestID === "string"
        ? CheckoutRequestID
        : String(CheckoutRequestID ?? "");
    log.resultCode =
      typeof ResultCode === "number" ? ResultCode : Number(ResultCode);
    log.resultDesc =
      typeof ResultDesc === "string" ? ResultDesc : String(ResultDesc ?? "");
    logStructured("mpesa_stk_timeout", {
      checkoutRequestId: CheckoutRequestID,
      resultCode: ResultCode,
      resultDesc:
        typeof ResultDesc === "string"
          ? ResultDesc.slice(0, 200)
          : String(ResultDesc ?? ""),
    });
    console.log(
      `[M-Pesa] User timeout for CheckoutRequestID: ${CheckoutRequestID} (ResultCode: ${ResultCode})`
    );

    // Update payment status to timeout
    const db = await getDb();
    if (db) {
      const ierpResult = await reconcileIerpMpesaPayment(db, {
        checkoutRequestId:
          typeof CheckoutRequestID === "string"
            ? CheckoutRequestID
            : String(CheckoutRequestID ?? ""),
        resultCode:
          typeof ResultCode === "number" ? ResultCode : Number(ResultCode),
        resultDesc:
          typeof ResultDesc === "string"
            ? ResultDesc
            : String(ResultDesc ?? ""),
        amount: null,
        phoneNumber: null,
        mpesaReceiptNumber: null,
      });
      if (ierpResult) {
        log.outcome =
          ierpResult.status === "failed"
            ? "payment_failed"
            : "already_finalized";
        return res
          .status(200)
          .json({
            success: true,
            message: ierpResult.duplicate
              ? "IERP payment already finalized"
              : "IERP payment failure recorded",
          });
      }

      const paymentRecords = await db
        .select()
        .from(payments)
        .where(eq(payments.transactionId, CheckoutRequestID));

      if (paymentRecords.length > 0) {
        const payment = paymentRecords[0];
        log.paymentId = payment.id;
        if (payment.status === "completed" || payment.status === "failed" || payment.status === "cancelled") {
          log.outcome = "already_finalized";
          return res.status(200).json({ success: true });
        }
        await db
          .update(payments)
          .set({
            status: "failed",
            updatedAt: new Date(),
          })
          .where(and(eq(payments.id, payment.id), eq(payments.status, "pending")));
        await applyInstitutionalLifeSupportPaymentFailure(
          db,
          payment.id,
          String(ResultDesc || "M-Pesa payment timed out.")
        );
        log.outcome = "payment_failed";
      } else {
        const codeReady = await reconcileCodeReadyMpesaPayment(db, {
          checkoutRequestId: String(CheckoutRequestID ?? ""),
          resultCode: Number(ResultCode),
          resultDesc: String(ResultDesc ?? ""),
          amount: null,
          mpesaReceiptNumber: null,
        });
        log.outcome = codeReady ? (codeReady.status === "failed" ? "payment_failed" : "already_finalized") : "payment_not_found";
      }
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    console.error("[M-Pesa] Timeout webhook error:", error);
    log.outcome = "error";
    log.errorMessage = error instanceof Error ? error.message : String(error);
    return res.status(500).json({ error: "Internal server error" });
  }
}
