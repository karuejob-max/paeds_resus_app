import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0214: daily readiness brief snapshots (for "what changed since last week"). Idempotent. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS institution_brief_snapshots (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    scope_key VARCHAR(64) NOT NULL,
    snapshot_date DATE NOT NULL,
    metrics TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY institution_brief_snapshots_day_unique (institution_id, scope_key, snapshot_date)
  )`);
  console.log("[0214] institution_brief_snapshots is ready.");
} finally {
  await connection.end();
}
