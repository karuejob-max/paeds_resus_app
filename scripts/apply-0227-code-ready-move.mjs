#!/usr/bin/env node
/**
 * Migration 0227 - Code Ready stage 3: what a learner moved from NERP or IERP keeps. Five columns on
 * codeReadyEnrollments (run 0226 first). Idempotent. No NERP or IERP table is touched.
 *
 * Run: pnpm run db:apply-0227
 */
import "dotenv/config";
import mysql from "mysql2/promise";
import { createMysqlConnection } from "./db-connection-config.mjs";

const COLUMNS = [
  ["openedStage", "INT NOT NULL DEFAULT 0"],
  ["movedFrom", "VARCHAR(8) NULL"],
  ["movedAt", "TIMESTAMP NULL"],
  ["keepsAclsCard", "TINYINT(1) NULL"],
  ["aclsCardBoughtAt", "TIMESTAMP NULL"],
];
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("[0227] DATABASE_URL is required.");
  process.exit(1);
}
const conn = await createMysqlConnection(databaseUrl, mysql);
try {
  for (const [name, type] of COLUMNS) {
    const [cols] = await conn.query("SHOW COLUMNS FROM codeReadyEnrollments LIKE ?", [name]);
    if (Array.isArray(cols) && cols.length) {
      console.log(`[0227] ${name} already present.`);
      continue;
    }
    await conn.query(`ALTER TABLE codeReadyEnrollments ADD COLUMN ${name} ${type}`);
    console.log(`[0227] added ${name}.`);
  }
} finally {
  await conn.end();
}
