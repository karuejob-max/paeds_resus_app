import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0211: institution_duty_changes.is_locum. Idempotent; the schema-drift guard also adds it at startup. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  const [existing] = await connection.query("SHOW COLUMNS FROM institution_duty_changes LIKE 'is_locum'");
  if (Array.isArray(existing) && existing.length > 0) {
    console.log("[0211] is_locum already exists; nothing to do.");
  } else {
    await connection.query("ALTER TABLE institution_duty_changes ADD COLUMN is_locum TINYINT(1) NULL DEFAULT 0");
    console.log("[0211] Added institution_duty_changes.is_locum.");
  }
} finally {
  await connection.end();
}
