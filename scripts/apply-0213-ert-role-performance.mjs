import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0213: performed ERT roles, skill follow-ups, a decline category, and crash-cart gap resupply. Idempotent. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS iers_role_performances (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    department_id INT NULL,
    provider_user_id INT NOT NULL,
    role_key VARCHAR(64) NOT NULL,
    team_id INT NULL,
    performed_on DATE NOT NULL,
    note VARCHAR(500) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX iers_role_performances_provider_idx (institution_id, provider_user_id)
  )`);
  await connection.query(`CREATE TABLE IF NOT EXISTS iers_role_skill_followups (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    department_id INT NULL,
    provider_user_id INT NOT NULL,
    role_key VARCHAR(64) NOT NULL,
    assignment_id INT NULL,
    status ENUM('open','closed') NOT NULL DEFAULT 'open',
    due_on DATE NOT NULL,
    closed_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX iers_role_skill_followups_provider_idx (institution_id, provider_user_id, status)
  )`);
  await connection.query(`CREATE TABLE IF NOT EXISTS iers_gap_resupply (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    department_id INT NOT NULL,
    team_id INT NOT NULL,
    check_item_id INT NOT NULL,
    status ENUM('bringing','received') NOT NULL DEFAULT 'bringing',
    bringing_user_id INT NOT NULL,
    bringing_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    received_by_user_id INT NULL,
    received_at TIMESTAMP NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY iers_gap_resupply_item_unique (check_item_id),
    INDEX iers_gap_resupply_team_idx (team_id)
  )`);
  const [col] = await connection.query("SHOW COLUMNS FROM iers_shift_role_assignments LIKE 'decline_category'");
  if (Array.isArray(col) && col.length > 0) console.log("[0213] decline_category already exists.");
  else {
    await connection.query("ALTER TABLE iers_shift_role_assignments ADD COLUMN decline_category VARCHAR(32) NULL");
    console.log("[0213] Added decline_category.");
  }
  console.log("[0213] Done.");
} finally {
  await connection.end();
}
