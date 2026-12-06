import { randomUUID } from "crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { institutionalAccounts, institutionalIlsContracts } from "../../drizzle/schema";
import { assertInstitutionAccess } from "../lib/institution-access";
import { emitOwnerAlert } from "../lib/owner-alerts";
import { ILS_CONTRACT_TERMS_VERSION, ilsContractNumber } from "../lib/ils-contract";
import { storageGet, storagePut } from "../storage";
import { sendEmail } from "../email";

export const ALLOWED_UPLOAD_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function decodeUpload(base64: string): Buffer {
  const buffer = Buffer.from(base64.replace(/^data:[^;]+;base64,/, ""), "base64");
  if (!buffer.length || buffer.length > MAX_UPLOAD_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "The file must be between 1 byte and 5 MB." });
  return buffer;
}
export const safeName = (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);

function requireAdmin(role: string) {
  if (role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: "Only Paeds Resus administrators can do this." });
}

export const ilsContractsRouter = router({
  /** Latest agreement for an institution and whether it may place paid ILSP orders. */
  getStatus: protectedProcedure.input(z.object({ institutionId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) return { contract: null, approved: false };
    await assertInstitutionAccess(db, ctx.user, input.institutionId);
    const rows = await db.select().from(institutionalIlsContracts).where(eq(institutionalIlsContracts.institutionalAccountId, input.institutionId)).orderBy(desc(institutionalIlsContracts.id));
    const approved = rows.find(r => r.status === "approved");
    const current = approved ?? rows.find(r => r.status !== "cancelled") ?? null;
    return {
      approved: !!approved,
      contract: current ? { id: current.id, number: ilsContractNumber(current.id, current.createdAt), status: current.status, signedFileName: current.signedFileName, signedUploadedAt: current.signedUploadedAt, reviewNote: current.reviewNote, signerName: current.signerName } : null,
    };
  }),

  /** Institution (or admin) generates the agreement. Idempotent: reuses an open one. */
  request: protectedProcedure.input(z.object({ institutionId: z.number().int().positive() })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    await assertInstitutionAccess(db, ctx.user, input.institutionId);
    const [open] = await db.select().from(institutionalIlsContracts).where(and(eq(institutionalIlsContracts.institutionalAccountId, input.institutionId), inArray(institutionalIlsContracts.status, ["sent", "signed_uploaded", "approved", "rejected"]))).orderBy(desc(institutionalIlsContracts.id)).limit(1);
    if (open && open.status !== "rejected") return { id: open.id };
    const [created] = await db.insert(institutionalIlsContracts).values({ institutionalAccountId: input.institutionId, termsVersion: ILS_CONTRACT_TERMS_VERSION, requestedByUserId: ctx.user.id }).$returningId();
    return { id: created.id };
  }),

  uploadSigned: protectedProcedure.input(z.object({
    contractId: z.number().int().positive(),
    signerName: z.string().trim().min(2).max(255),
    signerTitle: z.string().trim().min(2).max(255),
    fileName: z.string().trim().min(1).max(255),
    contentType: z.enum(ALLOWED_UPLOAD_TYPES),
    fileBase64: z.string().min(10),
  })).mutation(async ({ ctx, input }) => {
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const [contract] = await db.select().from(institutionalIlsContracts).where(eq(institutionalIlsContracts.id, input.contractId)).limit(1);
    if (!contract) throw new TRPCError({ code: "NOT_FOUND", message: "Agreement not found." });
    await assertInstitutionAccess(db, ctx.user, contract.institutionalAccountId);
    if (contract.status === "approved") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This agreement is already approved." });
    if (contract.status === "cancelled") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This agreement was cancelled. Generate a new one." });
    const buffer = decodeUpload(input.fileBase64);
    const stored = await storagePut(`ils-contracts/${contract.institutionalAccountId}/${randomUUID()}-${safeName(input.fileName)}`, buffer, input.contentType);
    await db.update(institutionalIlsContracts).set({ status: "signed_uploaded", signedFileKey: stored.key, signedFileName: safeName(input.fileName), signedUploadedAt: new Date(), signedUploadedByUserId: ctx.user.id, signerName: input.signerName, signerTitle: input.signerTitle, reviewNote: null, updatedAt: new Date() }).where(eq(institutionalIlsContracts.id, contract.id));
    const [account] = await db.select({ companyName: institutionalAccounts.companyName }).from(institutionalAccounts).where(eq(institutionalAccounts.id, contract.institutionalAccountId)).limit(1);
    try {
      await emitOwnerAlert(db, { event: "review_waiting", dedupeKey: `ils-contract-signed-${contract.id}-${Date.now()}`, title: "Signed ILSP agreement to review", body: `${account?.companyName ?? "An institution"} uploaded its signed agreement ${ilsContractNumber(contract.id, contract.createdAt)}, signed by ${input.signerName} (${input.signerTitle}). Approve it so they can pay.`, actionUrl: "/admin/institutional-payments" });
    } catch (e) { console.warn("[ils-contract] owner alert failed:", e instanceof Error ? e.message : e); }
    return { success: true as const };
  }),

  /** Admin: agreements waiting for review, with institution names. */
  adminListPending: protectedProcedure.query(async ({ ctx }) => {
    requireAdmin(ctx.user.role);
    const db = await getDb();
    if (!db) return [];
    const rows = await db.select({ c: institutionalIlsContracts, companyName: institutionalAccounts.companyName }).from(institutionalIlsContracts).innerJoin(institutionalAccounts, eq(institutionalAccounts.id, institutionalIlsContracts.institutionalAccountId)).where(eq(institutionalIlsContracts.status, "signed_uploaded")).orderBy(desc(institutionalIlsContracts.signedUploadedAt));
    return rows.map(({ c, companyName }) => ({ id: c.id, number: ilsContractNumber(c.id, c.createdAt), companyName, signerName: c.signerName, signerTitle: c.signerTitle, signedUploadedAt: c.signedUploadedAt }));
  }),

  /** Admin: every institution with its latest agreement state, for uploading a signed copy on its behalf. */
  adminListInstitutions: protectedProcedure.query(async ({ ctx }) => {
    requireAdmin(ctx.user.role);
    const db = await getDb();
    if (!db) return [];
    const [accounts, contracts] = await Promise.all([
      db.select({ id: institutionalAccounts.id, companyName: institutionalAccounts.companyName }).from(institutionalAccounts).orderBy(desc(institutionalAccounts.id)).limit(300),
      db.select().from(institutionalIlsContracts).orderBy(desc(institutionalIlsContracts.id)),
    ]);
    return accounts.map(a => {
      const mine = contracts.filter(c => c.institutionalAccountId === a.id && c.status !== "cancelled");
      const current: (typeof contracts)[number] | null = mine.find(c => c.status === "approved") ?? mine[0] ?? null;
      return { institutionId: a.id, companyName: a.companyName, contractId: current?.id ?? null, number: current ? ilsContractNumber(current.id, current.createdAt) : null, status: (current?.status ?? "none") as "none" | "sent" | "signed_uploaded" | "approved" | "rejected" | "cancelled" };
    });
  }),

  adminSignedFileUrl: protectedProcedure.input(z.object({ contractId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    requireAdmin(ctx.user.role);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const [c] = await db.select().from(institutionalIlsContracts).where(eq(institutionalIlsContracts.id, input.contractId)).limit(1);
    if (!c?.signedFileKey) throw new TRPCError({ code: "NOT_FOUND", message: "No signed copy uploaded." });
    return { url: (await storageGet(c.signedFileKey)).url, fileName: c.signedFileName };
  }),

  adminReview: protectedProcedure.input(z.object({ contractId: z.number().int().positive(), decision: z.enum(["approve", "reject"]), note: z.string().trim().max(1000).optional() })).mutation(async ({ ctx, input }) => {
    requireAdmin(ctx.user.role);
    const db = await getDb();
    if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
    const [c] = await db.select().from(institutionalIlsContracts).where(eq(institutionalIlsContracts.id, input.contractId)).limit(1);
    if (!c) throw new TRPCError({ code: "NOT_FOUND", message: "Agreement not found." });
    if (c.status !== "signed_uploaded") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Only an agreement with an uploaded signed copy can be reviewed." });
    if (input.decision === "reject" && !input.note) throw new TRPCError({ code: "BAD_REQUEST", message: "Say what needs fixing so the institution can re-upload." });
    await db.update(institutionalIlsContracts).set({ status: input.decision === "approve" ? "approved" : "rejected", reviewedByUserId: ctx.user.id, reviewedAt: new Date(), reviewNote: input.note ?? null, updatedAt: new Date() }).where(eq(institutionalIlsContracts.id, c.id));
    const [account] = await db.select().from(institutionalAccounts).where(eq(institutionalAccounts.id, c.institutionalAccountId)).limit(1);
    const number = ilsContractNumber(c.id, c.createdAt);
    if (account?.contactEmail) {
      const approved = input.decision === "approve";
      try {
        await sendEmail({
          to: account.contactEmail,
          subject: approved ? `Your Paeds Resus agreement ${number} is approved` : `Action needed: agreement ${number}`,
          htmlBody: approved
            ? `<p>Dear ${account.contactName},</p><p>Your signed Institutional Life Support Programme agreement (${number}) is approved. You can now add your staff numbers and place your first order in your institution portal, then pay by M-Pesa or bank transfer.</p><p>Paeds Resus Limited<br/>0706 781 260 | 0710 606 854</p>`
            : `<p>Dear ${account.contactName},</p><p>We could not approve agreement ${number} yet: ${input.note}</p><p>Please upload a corrected signed copy in your institution portal.</p><p>Paeds Resus Limited<br/>0706 781 260 | 0710 606 854</p>`,
          textBody: approved ? `Your signed agreement ${number} is approved. You can now place your first order in your institution portal.` : `Agreement ${number} needs attention: ${input.note}. Please upload a corrected signed copy.`,
        });
      } catch (e) { console.warn("[ils-contract] email failed:", e instanceof Error ? e.message : e); }
    }
    return { success: true as const };
  }),
});

/** Blocks paid ILSP orders until the institution's agreement is approved. Platform admins can order on an institution's behalf. */
export async function assertIlsContractApproved(db: any, user: { role: string }, institutionId: number): Promise<void> {
  if (user.role === "admin") return;
  const [row] = await db.select({ id: institutionalIlsContracts.id }).from(institutionalIlsContracts).where(and(eq(institutionalIlsContracts.institutionalAccountId, institutionId), eq(institutionalIlsContracts.status, "approved"))).limit(1);
  if (!row) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Sign the Paeds Resus agreement first. Download it from the Agreement card, sign it, upload the signed copy, and we will approve it so you can pay." });
}
