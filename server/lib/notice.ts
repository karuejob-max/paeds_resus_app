import webpush from "web-push";
import { sql } from "drizzle-orm";
import { ENV } from "../_core/env";
import { pushPolicy, shouldPush, type NoticeTier } from "../../shared/notice-tiers";

/** Startup repair: one row per push, used for the daily cap and for audit. Additive and idempotent. */
export const NOTICE_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS notice_push_log (
    id INT NOT NULL AUTO_INCREMENT, user_id INT NOT NULL, tier VARCHAR(12) NOT NULL, tag VARCHAR(64) NOT NULL,
    devices INT NOT NULL DEFAULT 0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY notice_push_user_day_idx (user_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

export type Notice = { tier: NoticeTier; title: string; body: string; url: string; tag: string };

export function isPushConfigured(): boolean {
  return Boolean(ENV.iersVapidSubject && ENV.iersVapidPublicKey && ENV.iersVapidPrivateKey);
}

/**
 * Push one notice to every device the person turned alerts on for. Free per message, works with the site closed.
 * Best effort and never throws: email and the in-app notice remain the fallbacks.
 */
export async function pushNotice(db: any, userId: number, notice: Notice, now = new Date()): Promise<{ sent: number; skipped: "not_configured" | "policy" | "no_device" | null }> {
  try {
    if (!isPushConfigured()) return { sent: 0, skipped: "not_configured" };
    const [[count]] = (await db.execute(sql`SELECT COUNT(*) AS n FROM notice_push_log WHERE user_id = ${userId} AND created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)`)) as any;
    if (!shouldPush({ tier: notice.tier, now, pushesToday: Number(count?.n ?? 0) })) return { sent: 0, skipped: "policy" };
    const [subs] = (await db.execute(sql`SELECT id, endpoint, p256dh, auth FROM iers_push_subscriptions WHERE user_id = ${userId} AND is_active = 1`)) as any;
    if (!(subs as any[]).length) return { sent: 0, skipped: "no_device" };
    webpush.setVapidDetails(ENV.iersVapidSubject, ENV.iersVapidPublicKey, ENV.iersVapidPrivateKey);
    const policy = pushPolicy(notice.tier);
    let sent = 0;
    for (const sub of subs as any[]) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({ type: "notice", tier: notice.tier, title: notice.title, body: notice.body, url: notice.url, tag: notice.tag, requireInteraction: policy.requireInteraction, vibrate: policy.vibrate, renotify: false }),
          { TTL: policy.ttlSeconds, urgency: policy.urgency, topic: notice.tag.slice(0, 32) },
        );
        sent++;
      } catch (error) {
        const status = Number((error as any)?.statusCode ?? 0);
        if (status === 404 || status === 410) await db.execute(sql`UPDATE iers_push_subscriptions SET is_active = 0 WHERE id = ${sub.id}`);
      }
    }
    if (sent > 0) await db.execute(sql`INSERT INTO notice_push_log (user_id, tier, tag, devices) VALUES (${userId}, ${notice.tier}, ${notice.tag.slice(0, 64)}, ${sent})`);
    return { sent, skipped: null };
  } catch (error) {
    console.warn("[notice] push failed:", error instanceof Error ? error.message : error);
    return { sent: 0, skipped: "policy" };
  }
}
