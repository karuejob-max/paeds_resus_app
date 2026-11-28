import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import {
  institutionalPaymentProviderEvents,
  institutionalPaymentAttempts,
  institutionalPricingAuditEvents,
  institutionalCommercialContracts,
  institutionalSubscriptionInvoices,
  institutionProductSubscriptions,
  institutionalProducts,
} from "../../drizzle/schema";
import { assertInstitutionAccess } from "../lib/institution-access";
import { assertInstitutionProductRole } from "../lib/institution-product-roles";
import { buildInstitutionalQuote, buildInvoiceNumber, paymentProviderFor, renewalPolicyFor } from "../lib/institutional-billing";
import { createInstitutionalCheckoutAction } from "../lib/institutional-payment-adapter";
import { assertInstitutionalInvoiceTransition } from "../lib/institutional-trust-invariants";
import { CustomQuoteRequiredError, DEFAULT_KES_PER_USD, type DataSharingStatus, type FacilityLevel, type PricingTier } from "@shared/institutional-pricing";

async function dbOrThrow() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database connection failed" });
  return db;
}

const productSchema = z.enum(["iers", "cpd_portal"]);

async function assertBillingAdmin(db: Awaited<ReturnType<typeof dbOrThrow>>, user: { id: number; role: string; email: string | null }, institutionId: number, product: "iers" | "cpd_portal") {
  await assertInstitutionProductRole(db, user as never, institutionId, product, product === "iers" ? ["iers_chair", "iers_governance", "iers_coordinator"] : ["cpd_coordinator", "cpd_reviewer"]);
}

async function getProductId(db: Awaited<ReturnType<typeof dbOrThrow>>, productKey: "iers" | "cpd_portal") {
  const [product] = await db.select({ id: institutionalProducts.id }).from(institutionalProducts).where(eq(institutionalProducts.productKey, productKey)).limit(1);
  if (!product) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `Institutional product ${productKey} is not registered.` });
  return product.id;
}

function quoteOrThrow(input: Parameters<typeof buildInstitutionalQuote>[0]) {
  try {
    return buildInstitutionalQuote(input);
  } catch (error) {
    if (error instanceof CustomQuoteRequiredError)
      throw new TRPCError({ code: "PRECONDITION_FAILED", message: `${error.message} Contact Paeds Resus for a custom quote.` });
    throw error;
  }
}

export const institutionalBillingRouter = router({
  createCommercialContract: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), product: productSchema, facilityLevel: z.enum(["level_4", "level_5", "level_6"]).optional(), staffCount: z.number().int().positive().optional(), pricingTier: z.enum(["founding_partner", "standard"]).default("standard"), dataSharingStatus: z.enum(["consented", "consented_anonymous", "private_mode", "lapsed"]).default("private_mode"), fxRateKesPerUsd: z.number().positive().default(DEFAULT_KES_PER_USD), termYears: z.number().int().min(1).max(5).default(1), startsAt: z.coerce.date().optional(), notes: z.string().trim().max(4000).optional() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only a Paeds Resus platform administrator may approve commercial contracts." });
      const db = await dbOrThrow();
      const quote = quoteOrThrow({ product: input.product, facilityLevel: input.facilityLevel as FacilityLevel | undefined, staffCount: input.staffCount, pricingTier: input.pricingTier as PricingTier, dataSharingStatus: input.dataSharingStatus as DataSharingStatus, fxRateKesPerUsd: input.fxRateKesPerUsd, termYears: input.termYears });
      const now = new Date();
      const startsAt = input.startsAt ?? now;
      const endsAt = new Date(startsAt.getTime() + input.termYears * 365 * 24 * 60 * 60 * 1000);
      const contractNumber = `PR-${input.institutionalAccountId}-${now.getTime()}`;
      const [created] = await db.insert(institutionalCommercialContracts).values({ institutionalAccountId: input.institutionalAccountId, productKey: input.product, contractNumber, pricingTier: input.pricingTier, facilityLevel: input.facilityLevel ?? null, verifiedStaffCount: input.staffCount ?? null, termYears: quote.termYears, currency: quote.currency, amountCents: quote.amountCents, fxRateKesPerUsd: quote.fxRateKesPerUsd.toString(), dataSharingStatus: input.dataSharingStatus, status: "approved", approvedByUserId: ctx.user.id, approvedAt: now, startsAt, endsAt, notes: input.notes ?? null }).$returningId();
      return { contractId: created.id, contractNumber, amountCents: quote.amountCents, currency: quote.currency, startsAt, endsAt, quote };
    }),

  getQuote: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), product: productSchema, facilityLevel: z.enum(["level_4", "level_5", "level_6"]).optional(), staffCount: z.number().int().positive().optional(), pricingTier: z.enum(["founding_partner", "standard"]).default("standard"), dataSharingStatus: z.enum(["consented", "consented_anonymous", "private_mode", "lapsed"]).default("private_mode"), fxRateKesPerUsd: z.number().positive().default(DEFAULT_KES_PER_USD), termYears: z.number().int().min(1).max(5).default(1) }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      await assertInstitutionAccess(db, ctx.user, input.institutionalAccountId);
      return quoteOrThrow({ product: input.product, facilityLevel: input.facilityLevel as FacilityLevel | undefined, staffCount: input.staffCount, pricingTier: input.pricingTier as PricingTier, dataSharingStatus: input.dataSharingStatus as DataSharingStatus, fxRateKesPerUsd: input.fxRateKesPerUsd, termYears: input.termYears });
    }),

  setConsentAndPricing: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), product: productSchema, facilityLevel: z.enum(["level_4", "level_5", "level_6"]).optional(), verifiedStaffCount: z.number().int().positive().optional(), pricingTier: z.enum(["founding_partner", "standard"]), dataSharingStatus: z.enum(["consented", "consented_anonymous", "private_mode", "lapsed"]), reason: z.string().trim().min(3).max(2000) }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      await assertBillingAdmin(db, ctx.user, input.institutionalAccountId, input.product);
      const productId = await getProductId(db, input.product);
      const [current] = await db.select().from(institutionProductSubscriptions).where(and(eq(institutionProductSubscriptions.institutionalAccountId, input.institutionalAccountId), eq(institutionProductSubscriptions.productId, productId))).limit(1);
      const now = new Date();
      const foundingStart = input.pricingTier === "founding_partner" ? current?.foundingPartnerStartedAt ?? now : current?.foundingPartnerStartedAt ?? null;
      const foundingEnd = input.pricingTier === "founding_partner" ? current?.foundingPartnerEndsAt ?? new Date(Date.UTC(now.getUTCFullYear() + 5, now.getUTCMonth(), now.getUTCDate())) : current?.foundingPartnerEndsAt ?? null;
      const changes = { facilityLevel: input.facilityLevel ?? null, verifiedStaffCount: input.verifiedStaffCount ?? null, pricingTier: input.pricingTier, dataSharingStatus: input.dataSharingStatus, dataSharingConsentedAt: input.dataSharingStatus === "consented" || input.dataSharingStatus === "consented_anonymous" ? now : current?.dataSharingConsentedAt ?? null, dataSharingLapsedAt: input.dataSharingStatus === "lapsed" ? now : null, foundingPartnerStartedAt: foundingStart, foundingPartnerEndsAt: foundingEnd, commitmentTermYears: input.pricingTier === "founding_partner" ? 5 : current?.commitmentTermYears ?? 1, lastStaffCountAttestationAt: input.verifiedStaffCount ? now : current?.lastStaffCountAttestationAt ?? null, updatedAt: now };
      if (current) {
        await db.update(institutionProductSubscriptions).set(changes).where(eq(institutionProductSubscriptions.id, current.id));
      } else {
        await db.insert(institutionProductSubscriptions).values({ institutionalAccountId: input.institutionalAccountId, productId, subscriptionStatus: "trial", source: "contract", ...changes, createdAt: now });
      }
      await db.insert(institutionalPricingAuditEvents).values({ institutionalAccountId: input.institutionalAccountId, subscriptionId: current?.id ?? null, eventType: "pricing_consent_updated", actorUserId: ctx.user.id, previousValue: current ? { pricingTier: current.pricingTier, dataSharingStatus: current.dataSharingStatus } : null, currentValue: { pricingTier: input.pricingTier, dataSharingStatus: input.dataSharingStatus, facilityLevel: input.facilityLevel, verifiedStaffCount: input.verifiedStaffCount }, reason: input.reason });
      return { success: true, pricingTier: input.pricingTier, dataSharingStatus: input.dataSharingStatus, foundingPartnerEndsAt: foundingEnd };
    }),

  issueInvoice: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), contractId: z.number().int().positive(), dueAt: z.coerce.date().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const [contract] = await db.select().from(institutionalCommercialContracts).where(and(eq(institutionalCommercialContracts.id, input.contractId), eq(institutionalCommercialContracts.institutionalAccountId, input.institutionalAccountId), eq(institutionalCommercialContracts.status, "approved"))).limit(1);
      if (!contract) throw new TRPCError({ code: "NOT_FOUND", message: "An approved commercial contract is required before issuing an invoice." });
      if (contract.endsAt && contract.endsAt.getTime() < Date.now()) throw new TRPCError({ code: "BAD_REQUEST", message: "The commercial contract has expired." });
      await assertBillingAdmin(db, ctx.user, input.institutionalAccountId, contract.productKey as "iers" | "cpd_portal");
      const productId = await getProductId(db, contract.productKey as "iers" | "cpd_portal");
      const [subscription] = await db.select().from(institutionProductSubscriptions).where(and(eq(institutionProductSubscriptions.institutionalAccountId, input.institutionalAccountId), eq(institutionProductSubscriptions.productId, productId))).limit(1);
      const now = new Date();
      const dueAt = input.dueAt ?? new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const fx = Number(contract.fxRateKesPerUsd ?? DEFAULT_KES_PER_USD);
      const [created] = await db.insert(institutionalSubscriptionInvoices).values({ institutionalAccountId: input.institutionalAccountId, productId, subscriptionId: subscription?.id ?? null, commercialContractId: contract.id, invoiceNumber: buildInvoiceNumber(now), baseAmountUsdCents: Math.round(contract.amountCents / fx), amountCents: contract.amountCents, currency: contract.currency, fxRateKesPerUsd: contract.fxRateKesPerUsd, status: "issued", issuedAt: now, dueAt, renewalForSubscriptionId: subscription?.id ?? null, metadata: { product: contract.productKey, contractNumber: contract.contractNumber, pricingTier: contract.pricingTier, termYears: contract.termYears } }).$returningId();
      return { invoiceId: created.id, amountCents: contract.amountCents, currency: contract.currency, dueAt, invoiceStatus: "issued" as const, contractNumber: contract.contractNumber };
    }),

  listInvoices: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), product: productSchema.optional(), limit: z.number().int().min(1).max(100).default(50) }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      await assertInstitutionAccess(db, ctx.user, input.institutionalAccountId);
      const conditions = [eq(institutionalSubscriptionInvoices.institutionalAccountId, input.institutionalAccountId)];
      if (input.product) conditions.push(eq(institutionalSubscriptionInvoices.productId, await getProductId(db, input.product)));
      return db.select().from(institutionalSubscriptionInvoices).where(and(...conditions)).orderBy(desc(institutionalSubscriptionInvoices.createdAt)).limit(input.limit);
    }),

  createPaymentIntent: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), invoiceId: z.number().int().positive(), paymentMethod: z.enum(["mpesa", "bank_transfer", "card"]), autoRenewRequested: z.boolean().default(false), idempotencyKey: z.string().trim().min(8).max(255).optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      const [invoice] = await db.select().from(institutionalSubscriptionInvoices).where(and(eq(institutionalSubscriptionInvoices.id, input.invoiceId), eq(institutionalSubscriptionInvoices.institutionalAccountId, input.institutionalAccountId))).limit(1);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
      if (!["issued", "overdue", "payment_pending", "disputed"].includes(invoice.status)) throw new TRPCError({ code: "CONFLICT", message: `Invoice is not payable in its current state: ${invoice.status}.` });
      await assertInstitutionAccess(db, ctx.user, input.institutionalAccountId);
      const provider = paymentProviderFor(input.paymentMethod);
      const policy = renewalPolicyFor(input.paymentMethod, input.autoRenewRequested);
      const idempotencyKey = input.idempotencyKey ?? `invoice:${invoice.id}:${input.paymentMethod}:${invoice.paymentAttemptCount ?? 0}`;
      const [existingAttempt] = await db.select().from(institutionalPaymentAttempts).where(eq(institutionalPaymentAttempts.idempotencyKey, idempotencyKey)).limit(1);
      if (existingAttempt) return { invoiceId: invoice.id, provider, paymentMethod: input.paymentMethod, ...policy, amountCents: invoice.amountCents, currency: invoice.currency, paymentAttemptId: existingAttempt.id, checkout: createInstitutionalCheckoutAction({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, amountCents: invoice.amountCents, currency: invoice.currency, customerEmail: ctx.user.email ?? "", paymentMethod: input.paymentMethod }) };
      const now = new Date();
      const [attempt] = await db.insert(institutionalPaymentAttempts).values({ institutionalAccountId: input.institutionalAccountId, invoiceId: invoice.id, provider, paymentMethod: input.paymentMethod, idempotencyKey, amountCents: invoice.amountCents, currency: invoice.currency, status: "pending", initiatedAt: now }).$returningId();
      await db.update(institutionalSubscriptionInvoices).set({ status: "payment_pending", provider, paymentMethod: input.paymentMethod, paymentAttemptCount: (invoice.paymentAttemptCount ?? 0) + 1, lastPaymentAttemptAt: now, updatedAt: now }).where(eq(institutionalSubscriptionInvoices.id, invoice.id));
      const checkout = createInstitutionalCheckoutAction({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, amountCents: invoice.amountCents, currency: invoice.currency, customerEmail: ctx.user.email ?? "", paymentMethod: input.paymentMethod });
      return { invoiceId: invoice.id, provider, paymentMethod: input.paymentMethod, ...policy, amountCents: invoice.amountCents, currency: invoice.currency, paymentAttemptId: attempt.id, checkout };
    }),

  listPaymentAttempts: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), invoiceId: z.number().int().positive().optional(), limit: z.number().int().min(1).max(100).default(50) }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      await assertInstitutionAccess(db, ctx.user, input.institutionalAccountId);
      const conditions = [eq(institutionalPaymentAttempts.institutionalAccountId, input.institutionalAccountId)];
      if (input.invoiceId) conditions.push(eq(institutionalPaymentAttempts.invoiceId, input.invoiceId));
      return db.select().from(institutionalPaymentAttempts).where(and(...conditions)).orderBy(desc(institutionalPaymentAttempts.createdAt)).limit(input.limit);
    }),

  reconcilePaymentAttempt: protectedProcedure
    .input(z.object({ attemptId: z.number().int().positive(), reconciliationStatus: z.enum(["matched", "mismatch", "refunded", "disputed"]), providerPaymentReference: z.string().trim().max(255).optional(), note: z.string().trim().min(3).max(2000) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only the platform billing administrator may reconcile payments." });
      const db = await dbOrThrow();
      const [attempt] = await db.select().from(institutionalPaymentAttempts).where(eq(institutionalPaymentAttempts.id, input.attemptId)).limit(1);
      if (!attempt) throw new TRPCError({ code: "NOT_FOUND", message: "Payment attempt not found." });
      const now = new Date();
      const terminalStatus = input.reconciliationStatus === "matched" ? "settled" : input.reconciliationStatus === "refunded" ? "refunded" : input.reconciliationStatus === "mismatch" || input.reconciliationStatus === "disputed" ? "disputed" : attempt.status;
      const invoiceStatus = input.reconciliationStatus === "matched" ? "reconciled" : input.reconciliationStatus === "refunded" ? "refunded" : input.reconciliationStatus === "mismatch" || input.reconciliationStatus === "disputed" ? "disputed" : "payment_received";
      const [invoice] = await db.select({ status: institutionalSubscriptionInvoices.status }).from(institutionalSubscriptionInvoices).where(eq(institutionalSubscriptionInvoices.id, attempt.invoiceId)).limit(1);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
      if (invoice.status !== invoiceStatus) assertInstitutionalInvoiceTransition(invoice.status, invoiceStatus);
      await db.update(institutionalPaymentAttempts).set({ status: terminalStatus, reconciliationStatus: input.reconciliationStatus, reconciliationNote: input.note, providerPaymentReference: input.providerPaymentReference ?? attempt.providerPaymentReference, settledAt: input.reconciliationStatus === "matched" ? now : attempt.settledAt, refundedAt: input.reconciliationStatus === "refunded" ? now : attempt.refundedAt, updatedAt: now }).where(eq(institutionalPaymentAttempts.id, attempt.id));
      await db.update(institutionalSubscriptionInvoices).set({ status: invoiceStatus, reconciliationStatus: input.reconciliationStatus, reconciliationNote: input.note, providerPaymentReference: input.providerPaymentReference ?? undefined, paidAt: input.reconciliationStatus === "matched" ? now : undefined, settledAt: input.reconciliationStatus === "matched" ? now : undefined, updatedAt: now }).where(eq(institutionalSubscriptionInvoices.id, attempt.invoiceId));
      return { success: true, attemptId: attempt.id, reconciliationStatus: input.reconciliationStatus };
    }),

  recordRefund: protectedProcedure
    .input(z.object({ invoiceId: z.number().int().positive(), amountCents: z.number().int().positive(), reason: z.string().trim().min(3).max(2000) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only the platform billing administrator may record refunds." });
      const db = await dbOrThrow();
      const [invoice] = await db.select().from(institutionalSubscriptionInvoices).where(eq(institutionalSubscriptionInvoices.id, input.invoiceId)).limit(1);
      if (!invoice) throw new TRPCError({ code: "NOT_FOUND", message: "Invoice not found." });
      const alreadyRefunded = invoice.refundedAmountCents ?? 0;
      if (alreadyRefunded + input.amountCents > invoice.amountCents) throw new TRPCError({ code: "BAD_REQUEST", message: "Refund exceeds the invoice amount." });
      const now = new Date();
      const fullyRefunded = alreadyRefunded + input.amountCents === invoice.amountCents;
      await db.update(institutionalSubscriptionInvoices).set({ refundedAmountCents: alreadyRefunded + input.amountCents, refundedAt: now, refundReason: input.reason, reconciliationStatus: "refunded", status: fullyRefunded ? "cancelled" : invoice.status, updatedAt: now }).where(eq(institutionalSubscriptionInvoices.id, invoice.id));
      return { success: true, invoiceId: invoice.id, refundedAmountCents: alreadyRefunded + input.amountCents, fullyRefunded };
    }),

  getLaunchOverview: protectedProcedure
    .input(z.object({ institutionalAccountId: z.number().int().positive(), product: productSchema }))
    .query(async ({ ctx, input }) => {
      const db = await dbOrThrow();
      await assertBillingAdmin(db, ctx.user, input.institutionalAccountId, input.product);
      const productId = await getProductId(db, input.product);
      const [subscription] = await db.select().from(institutionProductSubscriptions).where(and(eq(institutionProductSubscriptions.institutionalAccountId, input.institutionalAccountId), eq(institutionProductSubscriptions.productId, productId))).limit(1);
      const invoices = await db.select().from(institutionalSubscriptionInvoices).where(and(eq(institutionalSubscriptionInvoices.institutionalAccountId, input.institutionalAccountId), eq(institutionalSubscriptionInvoices.productId, productId))).orderBy(desc(institutionalSubscriptionInvoices.createdAt)).limit(20);
      const attempts = await db.select().from(institutionalPaymentAttempts).where(eq(institutionalPaymentAttempts.institutionalAccountId, input.institutionalAccountId)).orderBy(desc(institutionalPaymentAttempts.createdAt)).limit(20);
      return { subscription: subscription ?? null, invoices, attempts, launchGates: { consentConfigured: Boolean(subscription?.dataSharingStatus), paymentProviderConfigured: Boolean(process.env.PESAPAL_CONSUMER_KEY || process.env.MPESA_CONSUMER_KEY), webhookSecretConfigured: Boolean(process.env.INSTITUTIONAL_PAYMENT_WEBHOOK_SECRET), reconciliationReady: attempts.every(attempt => attempt.reconciliationStatus !== "unreconciled") } };
    }),

  recordProviderEvent: protectedProcedure
    .input(z.object({ provider: z.enum(["pesapal", "direct_mpesa", "bank_transfer"]), providerEventId: z.string().trim().min(1).max(255), eventType: z.string().trim().min(1).max(128), invoiceId: z.number().int().positive().optional(), paymentId: z.number().int().positive().optional(), payload: z.record(z.string(), z.unknown()) }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only the platform billing administrator may record provider events." });
      const db = await dbOrThrow();
      const [created] = await db.insert(institutionalPaymentProviderEvents).values({ provider: input.provider, providerEventId: input.providerEventId, eventType: input.eventType, invoiceId: input.invoiceId ?? null, paymentId: input.paymentId ?? null, payload: input.payload, status: "received" }).$returningId();
      return { id: created.id, status: "received" as const };
    }),
});
