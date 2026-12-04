import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { adminProcedure, protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { storageGet, storagePut } from "../storage";
import { isPhase2CompleteForCourse } from "../lib/external-training-completion";
import { FINAL_EXAM_COURSES, finalExamPassed, type FinalExamCourse } from "../../shared/final-exam";

const MAX_BYTES = 10 * 1024 * 1024;
const course = z.enum(FINAL_EXAM_COURSES);
const score = z.number().int().min(0).max(100);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db as any;
}

export const finalExamRouter = router({
  /** Learner: record the final online exam result for one course, with the certificate and the score. */
  submit: protectedProcedure
    .input(z.object({
      programType: course,
      score,
      certificate: z.object({
        fileName: z.string().trim().min(1).max(255),
        contentType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
        dataBase64: z.string().min(1).max(20_000_000),
      }),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      if (!(await isPhase2CompleteForCourse(db, ctx.user.id, input.programType))) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The final exam opens after you finish Phase 2 (online simulations) for this course." });
      }
      if (!finalExamPassed(input.score)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The final exam needs a passing score. Retake it on the AHA eLearning site, then record the new result." });
      }
      const bytes = Buffer.from(input.certificate.dataBase64.replace(/^data:[^;]+;base64,/, ""), "base64");
      if (bytes.length === 0 || bytes.length > MAX_BYTES) throw new TRPCError({ code: "BAD_REQUEST", message: "The certificate must be between 1 byte and 10 MB." });
      const safe = input.certificate.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const stored = await storagePut(`final-exam/${ctx.user.id}/${input.programType}/${randomUUID()}-${safe}`, bytes, input.certificate.contentType);
      await db.execute(sql`
        INSERT INTO final_exam_records (user_id, program_type, score, passed, source, certificate_key, status)
        VALUES (${ctx.user.id}, ${input.programType}, ${input.score}, 1, 'uploaded', ${stored.key}, 'submitted')
        ON DUPLICATE KEY UPDATE score = VALUES(score), passed = 1, source = 'uploaded', certificate_key = VALUES(certificate_key),
          status = 'submitted', rejection_reason = NULL, reviewed_at = NULL, reviewed_by_user_id = NULL, entered_by_user_id = NULL`);
      return { success: true as const };
    }),

  /** Which courses have the final exam open for the signed-in learner (Phase 2 complete). */
  myEligibility: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const out: Record<string, boolean> = {};
    for (const c of FINAL_EXAM_COURSES) out[c] = await isPhase2CompleteForCourse(db, ctx.user.id, c);
    return out as Record<FinalExamCourse, boolean>;
  }),

  myRecords: protectedProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const [rows] = await db.execute(sql`SELECT program_type AS programType, score, passed, source, status, rejection_reason AS rejectionReason FROM final_exam_records WHERE user_id = ${ctx.user.id}`);
    return rows as Array<{ programType: string; score: number; passed: number; source: string; status: string; rejectionReason: string | null }>;
  }),

  /** Admin: everything awaiting review, plus verified/rejected history. */
  queue: adminProcedure
    .input(z.object({ programType: course.optional(), status: z.enum(["submitted", "verified", "rejected"]).optional() }).default({}))
    .query(async ({ input }) => {
      const db = await requireDb();
      const [rows] = await db.execute(sql`
        SELECT f.id, f.user_id AS userId, u.name AS userName, u.email AS userEmail, f.program_type AS programType, f.score, f.passed,
               f.source, f.status, f.certificate_key IS NOT NULL AS hasCertificate, f.rejection_reason AS rejectionReason, f.created_at AS createdAt
        FROM final_exam_records f JOIN users u ON u.id = f.user_id
        WHERE (${input.programType ?? null} IS NULL OR f.program_type = ${input.programType ?? null})
          AND (${input.status ?? null} IS NULL OR f.status = ${input.status ?? null})
        ORDER BY (f.status = 'submitted') DESC, f.created_at DESC LIMIT 300`);
      return rows as any[];
    }),

  downloadUrl: adminProcedure.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const db = await requireDb();
    const [rows] = await db.execute(sql`SELECT certificate_key AS k FROM final_exam_records WHERE id = ${input.id} LIMIT 1`);
    const key = (rows as any[])[0]?.k as string | undefined;
    if (!key) throw new TRPCError({ code: "NOT_FOUND", message: "No certificate was uploaded for this record." });
    if (/^https?:\/\//i.test(key)) return { key, url: key };
    return storageGet(key);
  }),

  review: adminProcedure
    .input(z.object({ id: z.number().int().positive(), decision: z.enum(["verified", "rejected"]), reason: z.string().trim().max(1000).default("") })
      .refine(v => v.decision === "verified" || v.reason.length > 0, { message: "A rejection reason is required.", path: ["reason"] }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      await db.execute(sql`UPDATE final_exam_records SET status = ${input.decision}, rejection_reason = ${input.decision === "rejected" ? input.reason : null}, reviewed_at = NOW(), reviewed_by_user_id = ${ctx.user.id} WHERE id = ${input.id}`);
      return { success: true as const };
    }),

  /** Admin: enter the score by hand (for example, certificate seen in person or by email). Verified immediately. */
  recordManual: adminProcedure
    .input(z.object({ userId: z.number().int().positive(), programType: course, score }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const passed = finalExamPassed(input.score) ? 1 : 0;
      await db.execute(sql`
        INSERT INTO final_exam_records (user_id, program_type, score, passed, source, status, entered_by_user_id, reviewed_by_user_id, reviewed_at)
        VALUES (${input.userId}, ${input.programType}, ${input.score}, ${passed}, 'manual', 'verified', ${ctx.user.id}, ${ctx.user.id}, NOW())
        ON DUPLICATE KEY UPDATE score = VALUES(score), passed = VALUES(passed), source = 'manual', status = 'verified',
          entered_by_user_id = VALUES(entered_by_user_id), reviewed_by_user_id = VALUES(reviewed_by_user_id), reviewed_at = NOW(), rejection_reason = NULL`);
      return { success: true as const, passed: !!passed };
    }),
});
