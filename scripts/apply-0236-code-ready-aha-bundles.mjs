#!/usr/bin/env node
/**
 * Migration 0236 - AHA Direct folded into Code Ready (card bundles). Idempotent.
 *
 *  - codeReadyEnrollments: track, wantsBlsCard, wantsAclsCard, bundleChosenAt
 *  - codeReadyPaymentEntries: paidAt (the real payment date of money carried over from NERP or IERP)
 *  - codeReadyDayGuests: learners joining a scheduled hands-on day without being in that day's team
 *
 * Additive only: the code running before this migration ignores the new columns, so apply it BEFORE merging.
 * (The go-live moment that decides who counts as an enrolled NERP or IERP learner is stamped by the server the first
 * time it is needed after deploy, not here.)
 *
 * Run: pnpm run db:apply-0236
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0236] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);

async function hasColumn(table, column) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1",
    [table, column],
  );
  return rows.length > 0;
}
async function addColumn(table, column, ddl) {
  if (await hasColumn(table, column)) return console.log(`[0236] ${table}.${column} already there.`);
  await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${ddl}`);
  console.log(`[0236] added ${table}.${column}`);
}

try {
  await addColumn("codeReadyEnrollments", "track", "VARCHAR(12) NOT NULL DEFAULT 'code_ready'");
  await addColumn("codeReadyEnrollments", "wantsBlsCard", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("codeReadyEnrollments", "wantsAclsCard", "TINYINT(1) NOT NULL DEFAULT 0");
  await addColumn("codeReadyEnrollments", "bundleChosenAt", "TIMESTAMP NULL");
  await addColumn("codeReadyPaymentEntries", "paidAt", "TIMESTAMP NULL");
  await conn.query(`CREATE TABLE IF NOT EXISTS codeReadyDayGuests (
    id INT NOT NULL AUTO_INCREMENT, dayId INT NOT NULL, userId INT NOT NULL,
    createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY cr_day_guests_day_user_uq (dayId, userId), KEY cr_day_guests_user_idx (userId)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  console.log("[0236] codeReadyDayGuests ready.");
} finally {
  await conn.end();
}
