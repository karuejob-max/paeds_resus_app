import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0208: life-support course code and name on professionalCredentials. Idempotent; the schema-drift guard also repairs it at startup. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  for (const [column, ddl] of [["courseCode", "VARCHAR(32) NULL"], ["courseName", "VARCHAR(128) NULL"]]) {
    const [existing] = await connection.query("SHOW COLUMNS FROM professionalCredentials LIKE ?", [column]);
    if (Array.isArray(existing) && existing.length > 0) {
      console.log(`[0208] ${column} already exists; nothing to do.`);
    } else {
      await connection.query(`ALTER TABLE professionalCredentials ADD COLUMN ${column} ${ddl}`);
      console.log(`[0208] Added professionalCredentials.${column}.`);
    }
  }
} finally {
  await connection.end();
}
