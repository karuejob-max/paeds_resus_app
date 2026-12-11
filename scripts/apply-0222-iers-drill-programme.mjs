import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/**
 * Migration 0222: IERS drill programme. Adds iers_drill_schedules (a standing
 * drill rhythm per unit and scenario) and links drills to their schedule and
 * unit. Idempotent: safe to re-run.
 */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));

async function addColumnIfMissing(table, column, definition) {
  const [rows] = await connection.query(`SHOW COLUMNS FROM \`${table}\` LIKE ?`, [column]);
  if (rows.length) {
    console.log(`[0222] ✓ ${table}.${column} exists`);
    return;
  }
  await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  console.log(`[0222] ✓ added ${table}.${column}`);
}

async function addIndexIfMissing(table, name, columns) {
  const [rows] = await connection.query(`SHOW INDEX FROM \`${table}\` WHERE Key_name = ?`, [name]);
  if (rows.length) {
    console.log(`[0222] ✓ ${table}.${name} exists`);
    return;
  }
  await connection.query(`CREATE INDEX \`${name}\` ON \`${table}\` ${columns}`);
  console.log(`[0222] ✓ created ${table}.${name}`);
}

try {
  const [drills] = await connection.query("SHOW TABLES LIKE ?", ["iers_drills"]);
  if (drills.length === 0) {
    throw new Error("[0222] iers_drills is missing; run pnpm run db:apply-iers first.");
  }
  await connection.query(`CREATE TABLE IF NOT EXISTS iers_drill_schedules (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    facility_department_id INT NOT NULL,
    scenario_type ENUM('code_blue','code_yellow','neonatal','sepsis','anaphylaxis','trauma','other') NOT NULL,
    cadence ENUM('weekly','fortnightly','monthly','quarterly') NOT NULL,
    target_response_seconds INT NOT NULL DEFAULT 180,
    owner_user_id INT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_user_id INT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX iersDrillSchedules_institution_active_idx (institution_id, is_active)
  )`);
  console.log("[0222] ✓ iers_drill_schedules ready");
  await addColumnIfMissing("iers_drills", "schedule_id", "INT NULL");
  await addColumnIfMissing("iers_drills", "facility_department_id", "INT NULL");
  await addIndexIfMissing("iers_drills", "iersDrills_schedule_status_idx", "(schedule_id, status)");
  console.log("[0222] IERS drill programme schema is ready.");
} finally {
  await connection.end();
}
