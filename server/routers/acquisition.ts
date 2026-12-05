import { z } from "zod";
import { sql } from "drizzle-orm";
import { protectedProcedure, router } from "../_core/trpc";
import { getDb } from "../db";

const text = (max: number) => z.string().max(max).regex(/^[a-z0-9._\-+ \/]*$/i);

export const acquisitionRouter = router({
  /** Stores the first marketing touch for this user once; later calls change nothing. */
  record: protectedProcedure
    .input(z.object({ source: text(64), medium: text(64), campaign: text(80), ref: text(32), landing: z.string().max(120), referrerHost: text(120), firstSeenAt: z.number().int().optional() }))
    .mutation(async ({ ctx, input }) => {
      const db = await getDb();
      if (!db) return { saved: false };
      // Only people who joined in the last 3 days: existing members logging in later would otherwise be counted as "direct" signups.
      const joined = ((await db.execute(sql`SELECT TIMESTAMPDIFF(HOUR, createdAt, NOW()) AS h FROM users WHERE id = ${ctx.user.id} LIMIT 1`)) as unknown as any[][])[0]?.[0]?.h;
      if (joined == null || Number(joined) > 72) return { saved: false };
      const seen = input.firstSeenAt && input.firstSeenAt > 0 ? new Date(Math.min(input.firstSeenAt, Date.now())) : null;
      await db.execute(sql`INSERT IGNORE INTO user_acquisition (user_id, source, medium, campaign, ref, landing, referrer_host, first_seen_at) VALUES (${ctx.user.id}, ${input.source || "direct"}, ${input.medium || "none"}, ${input.campaign}, ${input.ref}, ${input.landing}, ${input.referrerHost}, ${seen})`);
      return { saved: true };
    }),
});
