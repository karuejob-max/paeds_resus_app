#!/usr/bin/env node
/**
 * Migration 0225 — a Departmental Head can set the dates they are away, so the Deputy shows
 * as acting head. Adds five nullable columns to institutionDepartmentHeads. Idempotent.
 * The server's startup schema drift guard also adds missing nullable columns like these.
 *
 * Run: pnpm run db:apply-0225
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const COLUMNS = [
  ["headAwayFrom", "DATE NULL"],
  ["headAwayUntil", "DATE NULL"],
  ["headAwayNote", "VARCHAR(200) NULL"],
  ["headAwaySetByUserId", "INT NULL"],
  ["headAwaySetAt", "TIMESTAMP NULL"],
];
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0225] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  for (const [name, type] of COLUMNS) {
    const [cols] = await conn.query("SHOW COLUMNS FROM institutionDepartmentHeads LIKE ?", [name]);
    if (Array.isArray(cols) && cols.length) {
      console.log(`[0225] ${name} already present.`);
      continue;
    }
    await conn.query(`ALTER TABLE institutionDepartmentHeads ADD COLUMN ${name} ${type}`);
    console.log(`[0225] added ${name}.`);
  }
} finally {
  await conn.end();
}
