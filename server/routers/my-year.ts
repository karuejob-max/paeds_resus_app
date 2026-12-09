import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { router, protectedProcedure } from "../_core/trpc";
import { getDb } from "../db";
import { ahaPracticeLabAttempts, certificates } from "../../drizzle/schema";

/** Final credentials only. Cognitive and phase certificates are progress records and must not inflate the count. */
const FINAL_CERTIFICATE_TYPES = [
  "bls", "acls", "pals", "nrp", "heartsaver", "instructor", "fellowship", "fellowship_diploma", "paeds_resus_ils",
  "paeds_resus_bls_provider", "paeds_resus_acls_provider", "paeds_resus_pals_provider", "paeds_resus_nrp_provider",
] as const;

/** A learner's own year in numbers. Every figure is counted from their stored records; nothing is estimated or padded. */
export const myYearRouter = router({
  summary: protectedProcedure.query(async ({ ctx }) => {
    const year = new Date().getFullYear();
    const since = new Date(Date.UTC(year, 0, 1));
    const empty = { year, attempts: 0, passed: 0, scenarios: 0, bestScore: 0, certificates: 0, activeDays: 0 };
    const db = await getDb();
    if (!db) return empty;
    try {
      const [a] = await db.select({
        attempts: sql<number>`count(*)`,
        passed: sql<number>`coalesce(sum(case when ${ahaPracticeLabAttempts.passed} then 1 else 0 end),0)`,
        scenarios: sql<number>`count(distinct ${ahaPracticeLabAttempts.scenarioId})`,
        best: sql<number>`coalesce(max(${ahaPracticeLabAttempts.score}),0)`,
        days: sql<number>`count(distinct date(${ahaPracticeLabAttempts.createdAt}))`,
      }).from(ahaPracticeLabAttempts).where(and(eq(ahaPracticeLabAttempts.userId, ctx.user.id), gte(ahaPracticeLabAttempts.createdAt, since)));
      const [c] = await db.select({ n: sql<number>`count(*)` }).from(certificates).where(and(eq(certificates.userId, ctx.user.id), inArray(certificates.programType, [...FINAL_CERTIFICATE_TYPES]), gte(certificates.createdAt, since)));
      return { year, attempts: Number(a?.attempts ?? 0), passed: Number(a?.passed ?? 0), scenarios: Number(a?.scenarios ?? 0), bestScore: Number(a?.best ?? 0), certificates: Number(c?.n ?? 0), activeDays: Number(a?.days ?? 0) };
    } catch (error) {
      console.warn("[my-year] summary unavailable:", error instanceof Error ? error.message : error);
      return empty;
    }
  }),
});
