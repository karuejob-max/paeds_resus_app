#!/usr/bin/env node
/**
 * Migration 0223 — one action list per facility.
 *
 * - iers_action_items becomes the single canonical action table: adds source_type 'qi_report'
 *   and legacy_qi_action_id so institutionalQiActions rows can be carried in.
 * - Adds escalation tracking (escalation_level, last_reminder_at, escalated_at).
 * - Backfills every institutionalQiActions row that is not yet linked (idempotent).
 * - Gives open actions without a due date the IERMS 3.3 default of 30 days from creation.
 *
 * institutionalQiActions is left in place, read-only, as history.
 *
 * Run: pnpm run db:apply-0223
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0223] DATABASE_URL is required.");
  process.exit(1);
}

async function addColumn(conn, sql, name) {
  try {
    await conn.query(sql);
    console.log(`[0223] Added ${name}.`);
  } catch (error) {
    if (!/duplicate column|already exists|ER_DUP_FIELDNAME|Duplicate key name/i.test(error?.message ?? "")) throw error;
    console.log(`[0223] ${name} already exists; continuing.`);
  }
}

async function main() {
  const conn = await createMysqlConnection(databaseUrl, mysql);
  try {
    const [cols] = await conn.query("SHOW COLUMNS FROM iers_action_items LIKE 'source_type'");
    const type = String(cols[0]?.Type ?? "");
    if (!type.includes("'qi_report'")) {
      await conn.query(
        "ALTER TABLE iers_action_items MODIFY COLUMN source_type ENUM('evidence','activation','equipment','care_signal','code_signal','incident','drill','manual','qi_report') NOT NULL DEFAULT 'manual'"
      );
      console.log("[0223] source_type now accepts 'qi_report'.");
    }

    await addColumn(conn, "ALTER TABLE iers_action_items ADD COLUMN legacy_qi_action_id INT NULL UNIQUE", "legacy_qi_action_id");
    await addColumn(conn, "ALTER TABLE iers_action_items ADD COLUMN escalation_level INT NOT NULL DEFAULT 0", "escalation_level");
    await addColumn(conn, "ALTER TABLE iers_action_items ADD COLUMN last_reminder_at TIMESTAMP NULL", "last_reminder_at");
    await addColumn(conn, "ALTER TABLE iers_action_items ADD COLUMN escalated_at TIMESTAMP NULL", "escalated_at");

    const [qiTables] = await conn.query("SHOW TABLES LIKE 'institutionalQiActions'");
    if (qiTables.length > 0) {
      const [result] = await conn.query(`
        INSERT INTO iers_action_items
          (institution_id, source_type, source_id, legacy_qi_action_id, title, gap_description, owner_user_id,
           priority, status, due_date, closure_note, closed_by_user_id, closed_at, created_by_user_id, created_at, updated_at)
        SELECT
          a.institutionalAccountId,
          'qi_report',
          a.reportId,
          a.id,
          LEFT(a.actionText, 255),
          a.actionText,
          a.ownerUserId,
          CASE WHEN a.priority = 'urgent' THEN 'critical' ELSE a.priority END,
          CASE WHEN a.status = 'completed' THEN 'closed' ELSE a.status END,
          DATE(COALESCE(a.dueAt, DATE_ADD(a.createdAt, INTERVAL 30 DAY))),
          CASE WHEN a.status = 'completed' THEN CONCAT('Completed in QI with evidence: ', COALESCE(a.evidenceUrl, 'not recorded')) ELSE NULL END,
          CASE WHEN a.status = 'completed' THEN a.ownerUserId ELSE NULL END,
          CASE WHEN a.status = 'completed' THEN COALESCE(a.completedAt, a.updatedAt) ELSE NULL END,
          COALESCE(r.reporterUserId, r.reviewerUserId, a.ownerUserId, (SELECT MIN(id) FROM users)),
          a.createdAt,
          a.updatedAt
        FROM institutionalQiActions a
        LEFT JOIN institutionalQiReports r ON r.id = a.reportId
        WHERE COALESCE(r.reporterUserId, r.reviewerUserId, a.ownerUserId, (SELECT MIN(id) FROM users)) IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM iers_action_items existing WHERE existing.legacy_qi_action_id = a.id);
      `);
      console.log(`[0223] Carried ${result.affectedRows ?? 0} QI action(s) into iers_action_items.`);
    } else {
      console.log("[0223] institutionalQiActions not present; nothing to carry over.");
    }

    const [dueResult] = await conn.query(`
      UPDATE iers_action_items
         SET due_date = DATE(DATE_ADD(created_at, INTERVAL 30 DAY))
       WHERE due_date IS NULL
         AND status IN ('open','in_progress','blocked','awaiting_verification');
    `);
    console.log(`[0223] Set the 30-day default due date on ${dueResult.affectedRows ?? 0} open action(s).`);

    const [rows] = await conn.query("SELECT COUNT(*) AS n FROM iers_action_items WHERE legacy_qi_action_id IS NOT NULL");
    console.log(`[0223] Ready. Canonical actions linked to QI actions: ${rows[0]?.n ?? 0}`);
  } finally {
    await conn.end();
  }
}

main().catch((error) => {
  console.error("[0223] Fatal error:", error);
  process.exit(1);
});
