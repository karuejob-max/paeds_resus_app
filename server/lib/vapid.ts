import webpush from "web-push";
import { sql } from "drizzle-orm";
import { ENV } from "../_core/env";

/** Startup repair: holds the Web Push signing keys when they are not supplied as environment settings. */
export const VAPID_DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS push_vapid_keys (
    id TINYINT NOT NULL, subject VARCHAR(255) NOT NULL, public_key VARCHAR(255) NOT NULL, private_key VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

const DEFAULT_SUBJECT = "mailto:paedsresus254@gmail.com";

/**
 * Make Web Push work without anyone touching the host's settings. If the three IERS_VAPID_* settings are present they win.
 * Otherwise one key pair is created once, kept in the database, and loaded on every start. Never throws.
 */
export async function ensureVapidKeys(db: any): Promise<"env" | "database" | "created" | "unavailable"> {
  try {
    if (ENV.iersVapidSubject && ENV.iersVapidPublicKey && ENV.iersVapidPrivateKey) return "env";
    if (!db) return "unavailable";
    const read = async () => ((await db.execute(sql`SELECT subject, public_key AS publicKey, private_key AS privateKey FROM push_vapid_keys WHERE id = 1 LIMIT 1`)) as any)[0][0];
    let row = await read();
    let outcome: "database" | "created" = "database";
    if (!row) {
      const keys = webpush.generateVAPIDKeys();
      await db.execute(sql`INSERT IGNORE INTO push_vapid_keys (id, subject, public_key, private_key) VALUES (1, ${ENV.iersVapidSubject || DEFAULT_SUBJECT}, ${keys.publicKey}, ${keys.privateKey})`);
      row = await read(); // another instance may have won the race; always use what is stored
      outcome = "created";
    }
    if (!row) return "unavailable";
    Object.assign(ENV, { iersVapidSubject: row.subject, iersVapidPublicKey: row.publicKey, iersVapidPrivateKey: row.privateKey });
    return outcome;
  } catch (error) {
    console.warn("[vapid] could not prepare push keys:", error instanceof Error ? error.message : error);
    return "unavailable";
  }
}
