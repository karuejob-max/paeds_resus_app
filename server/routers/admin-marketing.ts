import { sql } from "drizzle-orm";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

async function count(db: any, query: ReturnType<typeof sql>): Promise<number> {
  try {
    const [rows] = await db.execute(query);
    return Number((rows as any[])[0]?.n ?? 0);
  } catch {
    return 0;
  }
}

async function windowCounts(db: any, from: Date, to: Date) {
  const [accounts, nerp, ierp, referrals] = await Promise.all([
    count(db, sql`SELECT COUNT(*) AS n FROM users WHERE createdAt >= ${from} AND createdAt < ${to}`),
    count(db, sql`SELECT COUNT(DISTINCT userId) AS n FROM payments WHERE nerpOfferEnrollmentId IS NOT NULL AND status = 'completed' AND createdAt >= ${from} AND createdAt < ${to}`),
    count(db, sql`SELECT COUNT(DISTINCT userId) AS n FROM ierpPayments WHERE status = 'completed' AND createdAt >= ${from} AND createdAt < ${to}`),
    count(db, sql`SELECT COUNT(*) AS n FROM completeFourReferrals WHERE createdAt >= ${from} AND createdAt < ${to}`),
  ]);
  return { newAccounts: accounts, nerpPaying: nerp, ierpPaying: ierp, referralLinksUsed: referrals };
}

export const adminMarketingRouter = router({
  /** Real counts for the last 7 days and the 7 before, for the Monday scoreboard and honest posts. */
  weekly: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) return null;
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 86_400_000);
    const [thisWeek, lastWeek] = await Promise.all([windowCounts(db, weekAgo, now), windowCounts(db, twoWeeksAgo, weekAgo)]);
    return { thisWeek, lastWeek, from: weekAgo.toISOString(), to: now.toISOString() };
  }),
});
