import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { marketingConsents, users } from "../../drizzle/schema";
import { CODE_READY_NEWS_LIST } from "../lib/bls-done-elsewhere";
import { listHeadsUpRecipients, sendHeadsUp } from "../lib/complete-four-headsup";
import { listReceiptBackfill, runReceiptBackfill } from "../lib/payment-thanks";
import { listDueForKind } from "../lib/instalment-reminders";
import { claimReferral, referralCodeForUser } from "../lib/complete-four-referrals";
import { placeWithReferrer } from "../lib/code-ready-teams";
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
  /**
   * The Code Ready news list: only people who ticked "Send me Code Ready news" themselves, with the date they
   * consented (Kenya Data Protection Act 2019 needs opt-in). Anyone who withdrew is left out.
   */
  codeReadyNewsList: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    return db
      .select({ userId: users.id, name: users.name, email: users.email, consentedAt: marketingConsents.consentedAt, source: marketingConsents.source })
      .from(marketingConsents)
      .innerJoin(users, eq(users.id, marketingConsents.userId))
      .where(and(eq(marketingConsents.listKey, CODE_READY_NEWS_LIST), isNull(marketingConsents.withdrawnAt)))
      .orderBy(desc(marketingConsents.consentedAt));
  }),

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

  /** How many NERP and IERP learners have not yet had the colleague-bonus heads-up. */
  headsUpPreview: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { waiting: 0 };
    return { waiting: (await listHeadsUpRecipients(db)).length };
  }),

  /** Sends the heads-up (email plus in-app note) to everyone waiting. Each person receives it once. */
  sendHeadsUp: adminProcedure.mutation(async () => {
    const db = await getDb();
    if (!db) return { sent: 0, failed: 0, remaining: 0 };
    return sendHeadsUp(db, 200);
  }),

  /** Earlier payers who never received a receipt email (one per learner). */
  receiptBackfillPreview: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) return { waiting: 0 };
    return { waiting: (await listReceiptBackfill(db)).length };
  }),

  sendReceiptBackfill: adminProcedure.mutation(async () => runReceiptBackfill(40)),

  /** Learners who started paying but have paid nothing since the start of last month, for a personal call or WhatsApp. */
  overdueInstalments: adminProcedure.query(async () => {
    const db = await getDb();
    if (!db) return [];
    const list = await listDueForKind(db, "missed");
    const phones: any[] = list.length ? (await db.execute(sql`SELECT id, phone AS phoneNumber FROM users WHERE id IN (${sql.join(list.map(l => sql`${l.userId}`), sql`,`)})`) as any)[0] : [];
    const byId = new Map<number, string>(phones.map((p: any) => [Number(p.id), p.phoneNumber ?? ""]));
    return list.map(l => ({ userId: l.userId, name: l.name, email: l.email, phone: byId.get(l.userId) || null, program: l.program, balanceKes: l.balanceKes, paidKes: l.paidKes }));
  }),

  /** For colleagues invited before links existed: credit a referrer by email. The referred person must still have paid. */
  creditReferral: adminProcedure
    .input(z.object({ referrerEmail: z.string().email(), referredEmail: z.string().email() }))
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) return { result: "invalid" as const };
      const [referrer] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.referrerEmail.trim())).limit(1);
      const [referred] = await db.select({ id: users.id }).from(users).where(eq(users.email, input.referredEmail.trim())).limit(1);
      if (!referrer || !referred) return { result: "not_found" as const };
      const result = await claimReferral(db, Number(referred.id), referralCodeForUser(Number(referrer.id)), { allowAlreadyPaid: true });
      // Linked by hand: the two now train in the same team.
      if (result === "claimed") await placeWithReferrer(db, Number(referred.id)).catch(() => undefined);
      return { result };
    }),
});
