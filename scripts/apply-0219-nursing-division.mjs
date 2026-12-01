import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0219: Hospital Covers table, and the Nursing Administration department becomes the Nursing Division. Idempotent. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS institution_hospital_covers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    user_id INT NOT NULL,
    status ENUM('active','ended') NOT NULL DEFAULT 'active',
    assigned_by_user_id INT NOT NULL,
    assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP NULL,
    INDEX institution_hospital_covers_inst_idx (institution_id, status)
  )`);
  const [result] = await connection.query(
    "UPDATE facility_departments fd SET department_name = 'Nursing Division' WHERE LOWER(department_name) LIKE '%nursing%' AND (LOWER(department_name) LIKE '%administration%' OR LOWER(department_name) REGEXP '(^|[^a-z])admin([^a-z]|$)') AND NOT EXISTS (SELECT 1 FROM (SELECT institution_id FROM facility_departments WHERE department_name = 'Nursing Division') x WHERE x.institution_id = fd.institution_id)"
  );
  console.log("[0219] hospital covers ready; departments renamed:", result.affectedRows);
} finally {
  await connection.end();
}
