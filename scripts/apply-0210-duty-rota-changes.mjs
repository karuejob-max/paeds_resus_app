import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0210: duty confirmations and the append-only rota change log. Idempotent; the server also creates them at startup. */
export const STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS institution_duty_confirmations (
    id INT NOT NULL AUTO_INCREMENT, entry_id INT NOT NULL, institution_id INT NOT NULL, user_id INT NOT NULL,
    duty_date DATE NOT NULL, confirmed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), UNIQUE KEY institution_duty_confirmations_entry_uq (entry_id),
    KEY institution_duty_confirmations_date_idx (institution_id, duty_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  `CREATE TABLE IF NOT EXISTS institution_duty_changes (
    id INT NOT NULL AUTO_INCREMENT, institution_id INT NOT NULL, department_id INT NOT NULL, duty_date DATE NOT NULL,
    shift_code VARCHAR(16) NOT NULL, from_staff_member_id INT NOT NULL, to_staff_member_id INT NOT NULL,
    from_name VARCHAR(255) NOT NULL, to_name VARCHAR(255) NOT NULL, reason VARCHAR(500) NOT NULL,
    changed_by_user_id INT NOT NULL, changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id), KEY institution_duty_changes_date_idx (institution_id, duty_date)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
];

if (process.argv[1]?.endsWith("apply-0210-duty-rota-changes.mjs")) {
  const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
  try {
    for (const statement of STATEMENTS) await connection.query(statement);
    console.log("[0210] Duty confirmation and change-log tables are present.");
  } finally {
    await connection.end();
  }
}
