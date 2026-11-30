import "dotenv/config";
import mysql from "mysql2/promise";
import { getConnectionConfig } from "./db-connection-config.mjs";

/**
 * Migration 0215. Idempotent.
 * 1. Annual / long reports were larger than a TEXT column (64 KB) and could not be saved: widen to MEDIUMTEXT.
 * 2. Institution reports accept custom start/end dates: add "custom" to periodType and include periodEnd in the unique key.
 */
const connection = await mysql.createConnection(await getConnectionConfig(process.env.DATABASE_URL));
try {
  for (const col of ["snapshotJson", "sourceSummaryJson", "limitationsJson"]) {
    await connection.query(`ALTER TABLE institutionalPerformanceReports MODIFY COLUMN ${col} MEDIUMTEXT NOT NULL`);
  }
  await connection.query("ALTER TABLE professionalProgressReports MODIFY COLUMN snapshotJson MEDIUMTEXT NOT NULL");
  console.log("[0215] report snapshot columns are MEDIUMTEXT.");

  await connection.query("ALTER TABLE institutionalPerformanceReports MODIFY COLUMN periodType ENUM('monthly','quarterly','annual','custom') NOT NULL");
  console.log("[0215] periodType accepts custom.");

  const NAME = "institutional_performance_reports_scope_period_uq";
  const OLD = "institutional_performance_reports_period_uq";
  const indexColumns = async name => {
    const [rows] = await connection.query("SHOW INDEX FROM institutionalPerformanceReports WHERE Key_name = ?", [name]);
    return rows.map(r => r.Column_name);
  };
  if ((await indexColumns(OLD)).length) await connection.query(`ALTER TABLE institutionalPerformanceReports DROP INDEX ${OLD}`);
  const current = await indexColumns(NAME);
  if (!current.includes("periodEnd")) {
    if (current.length) await connection.query(`ALTER TABLE institutionalPerformanceReports DROP INDEX ${NAME}`);
    await connection.query(`ALTER TABLE institutionalPerformanceReports ADD UNIQUE KEY ${NAME} (institutionalAccountId, scopeKey, periodType, periodStart, periodEnd)`);
    console.log("[0215] unique key now includes periodEnd.");
  } else {
    console.log("[0215] unique key already includes periodEnd.");
  }
  console.log("[0215] Done.");
} finally {
  await connection.end();
}
