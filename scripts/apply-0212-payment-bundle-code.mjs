import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0212: payments.bundleCode (BLS + ACLS combo). Idempotent; the schema-drift guard also adds it at startup. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  const [existing] = await connection.query("SHOW COLUMNS FROM payments LIKE 'bundleCode'");
  if (Array.isArray(existing) && existing.length > 0) {
    console.log("[0212] payments.bundleCode already exists; nothing to do.");
  } else {
    await connection.query("ALTER TABLE payments ADD COLUMN bundleCode VARCHAR(32) NULL");
    console.log("[0212] Added payments.bundleCode.");
  }
} finally {
  await connection.end();
}
