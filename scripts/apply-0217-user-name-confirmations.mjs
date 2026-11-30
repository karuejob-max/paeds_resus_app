import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0217: record that a person has confirmed their full name. Idempotent. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  await connection.query(`CREATE TABLE IF NOT EXISTS user_name_confirmations (
    user_id INT NOT NULL PRIMARY KEY,
    confirmed_name VARCHAR(200) NOT NULL,
    only_two_names TINYINT(1) NOT NULL DEFAULT 0,
    confirmed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);
  console.log("[0217] user_name_confirmations is ready.");
} finally {
  await connection.end();
}
