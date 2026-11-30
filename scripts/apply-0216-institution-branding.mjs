import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0216: institution logo and accent colour for reports and the workspace. Idempotent. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS institution_branding (
    id INT AUTO_INCREMENT PRIMARY KEY,
    institution_id INT NOT NULL,
    logo_data_url MEDIUMTEXT NULL,
    accent_color VARCHAR(7) NULL,
    updated_by_user_id INT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY institution_branding_institution_unique (institution_id)
  )`);
  console.log("[0216] institution_branding is ready.");
} finally {
  await connection.end();
}
