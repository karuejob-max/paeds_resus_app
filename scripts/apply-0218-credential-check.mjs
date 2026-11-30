import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0218: nurses' licence / life-support check. Idempotent. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS institution_credential_requirements (
    institution_id INT NOT NULL PRIMARY KEY,
    required TINYINT(1) NOT NULL DEFAULT 1,
    updated_by_user_id INT NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`);
  await connection.query(`CREATE TABLE IF NOT EXISTS user_credential_declarations (
    user_id INT NOT NULL,
    kind ENUM('licence','life_support') NOT NULL,
    declared_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY user_credential_declarations_pk (user_id, kind)
  )`);
  console.log("[0218] credential check tables are ready.");
} finally {
  await connection.end();
}
