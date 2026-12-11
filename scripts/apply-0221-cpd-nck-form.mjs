import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/**
 * Migration 0221: NCK CPD Secret Code Award Application Form fields on cpdEvents,
 * plus the NCK code lifecycle (requested, received, claim-by date, attendees notified).
 * Idempotent: each column is added only when missing. All columns are nullable, so
 * existing sessions are untouched.
 */
const COLUMNS = [
  ["venue", "VARCHAR(256) NULL"],
  ["mainOutcome", "TEXT NULL"],
  ["learningObjectives", "TEXT NULL"],
  ["targetParticipants", "VARCHAR(512) NULL"],
  ["expectedParticipants", "INT NULL"],
  ["teachingStrategy", "VARCHAR(256) NULL"],
  ["deliveryMode", "VARCHAR(256) NULL"],
  ["learnerActivities", "VARCHAR(256) NULL"],
  ["evaluationMethod", "VARCHAR(256) NULL"],
  ["nckRequestedAt", "TIMESTAMP NULL"],
  ["nckCodeReceivedAt", "TIMESTAMP NULL"],
  ["nckClaimByDate", "DATE NULL"],
  ["nckCodeNotifiedAt", "TIMESTAMP NULL"],
];

const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  const [rows] = await connection.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'cpdEvents'",
  );
  const existing = new Set(rows.map((row) => row.COLUMN_NAME));
  if (existing.size === 0) throw new Error("cpdEvents table not found");
  let added = 0;
  for (const [name, definition] of COLUMNS) {
    if (existing.has(name)) continue;
    await connection.query(`ALTER TABLE cpdEvents ADD COLUMN \`${name}\` ${definition}`);
    added += 1;
  }
  console.log(`[0221] cpdEvents NCK form columns ready (${added} added, ${COLUMNS.length - added} already present)`);
} finally {
  await connection.end();
}
