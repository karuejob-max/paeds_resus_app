import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/** Migration 0209: facility_departments.life_support_requirement. Idempotent; the schema-drift guard also adds it at startup. */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  const [existing] = await connection.query("SHOW COLUMNS FROM facility_departments LIKE 'life_support_requirement'");
  if (Array.isArray(existing) && existing.length > 0) {
    console.log("[0209] life_support_requirement already exists; nothing to do.");
  } else {
    await connection.query("ALTER TABLE facility_departments ADD COLUMN life_support_requirement VARCHAR(8) NULL");
    console.log("[0209] Added facility_departments.life_support_requirement.");
  }
} finally {
  await connection.end();
}
