import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

// Read-only: confirms the legacy referrals table exists (the invite link records into it).
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  const [tables] = await connection.query("SHOW TABLES LIKE 'referrals'");
  if (tables.length === 0) { console.log("[referrals] MISSING: invite links will not be recorded."); process.exitCode = 1; }
  else {
    const [rows] = await connection.query("SELECT COUNT(*) AS n FROM referrals");
    console.log(`[referrals] OK: table exists with ${rows[0].n} row(s).`);
  }
} finally { await connection.end(); }
