import { z } from "zod";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { adminProcedure, router } from "../_core/trpc";
import { getDb } from "../db";
import { OWNER_ALERT_EVENTS, runOwnerAlertSweep, sendOwnerDigest } from "../lib/owner-alerts";

const eventKey = z.enum(OWNER_ALERT_EVENTS.map((e) => e.key) as [string, ...string[]]);

async function requireDb() {
  const db = await getDb();
  if (!db) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Database unavailable" });
  return db;
}

export const ownerAlertsRouter = router({
  getSettings: adminProcedure.query(async ({ ctx }) => {
    const db = await requireDb();
    const [rows] = await db.execute(sql`SELECT event_key, in_app_muted, email_muted FROM owner_alert_settings WHERE user_id = ${ctx.user.id}`);
    const byKey = new Map(((rows as unknown) as any[]).map((r) => [String(r.event_key), r]));
    return OWNER_ALERT_EVENTS.map((e) => ({ ...e, inAppMuted: !!byKey.get(e.key)?.in_app_muted, emailMuted: !!byKey.get(e.key)?.email_muted }));
  }),
  setMuted: adminProcedure
    .input(z.object({ eventKey, channel: z.enum(["inApp", "email"]), muted: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const inApp = input.channel === "inApp" ? (input.muted ? 1 : 0) : null;
      const email = input.channel === "email" ? (input.muted ? 1 : 0) : null;
      await db.execute(sql`INSERT INTO owner_alert_settings (user_id, event_key, in_app_muted, email_muted) VALUES (${ctx.user.id}, ${input.eventKey}, ${inApp ?? 0}, ${email ?? 0})
        ON DUPLICATE KEY UPDATE in_app_muted = COALESCE(${inApp}, in_app_muted), email_muted = COALESCE(${email}, email_muted)`);
      return { success: true as const };
    }),
  /** Send today's summary now (and run a sweep first), so the owner can see exactly what the 7:30 am one looks like. */
  sendDigestNow: adminProcedure.mutation(async () => {
    const db = await requireDb();
    await runOwnerAlertSweep(db);
    return sendOwnerDigest(db, { force: true });
  }),
});
